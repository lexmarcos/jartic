# Protocolo WebSocket do Jartic

## Conexão

```
GET /ws?roomId=<CÓDIGO>&sessionToken=<token>
```

O `sessionToken` vem de `POST /api/rooms` ou `POST /api/rooms/:roomId/join`. O
servidor valida antes do upgrade e responde:

| Situação | Resposta |
| --- | --- |
| Sala inexistente | `404` |
| Sala já encerrada | `410` |
| Token desconhecido | `401` |

Depois do upgrade o cliente envia `join_room` e recebe `room.snapshot`.

**Heartbeat:** o servidor manda um ping a cada 20 s e derruba conexões sem
tráfego por 60 s. Frames acima de 96 KB são descartados.

## Envelope

Todo evento **do servidor** carrega:

```jsonc
{
  "type": "round.started",       // discriminador
  "eventId": "uuid",             // usado para deduplicar após reconexão
  "timestamp": 1730000000000,    // relógio do servidor, em ms
  "roomId": "ABC123"             // quando aplicável
  // ...campos específicos do evento
}
```

Eventos com prazo trazem também `serverTime`, para o cliente medir seu próprio
desvio de relógio. **Nenhum prazo é calculado no navegador**: o servidor envia o
instante final absoluto (`choiceEndsAt`, `endsAt`, `phaseEndsAt`,
`decisionEndsAt`).

## Eventos do cliente → servidor

| `type` | Campos | Quem pode | O que faz |
| --- | --- | --- | --- |
| `join_room` | — | qualquer | Pede o estado oficial completo |
| `leave_room` | — | qualquer | Sai da sala definitivamente |
| `start_game` | — | **líder** | Inicia a partida (mínimo 2 conectados) |
| `submit_guess` | `text` | qualquer | Palpite durante a rodada |
| `choose_word` | `roundId`, `choiceIndex` | **desenhista** | Escolhe uma das duas opções privadas |
| `request_hint` | `roundId` | **desenhista** | Dá uma dica manual antes do primeiro acerto |
| `chat_message` | `text` | qualquer | Mensagem de chat |
| `draw.stroke` | `strokeId`, `color`, `width`, `tool`, `points[]` | **desenhista** | Lote de pontos do traço |
| `draw.clear` | — | **desenhista** | Limpa o quadro |
| `draw.undo` | `strokeId` | **desenhista** | Remove um traço |
| `kick_player` | `playerId` | **líder** | Remove alguém da sala |
| `update_settings` | `settings` | **líder** | Só antes da partida |
| `continue_game` | `mode`, `theme?` | **líder** | `sameTheme` \| `newTheme` |
| `finish_room` | — | **líder** | Encerra e apaga a sala |
| `ping` | — | qualquer | Responde `pong` |

O servidor **não confia na classificação do cliente**: `submit_guess` e
`chat_message` caem no mesmo caminho e é o servidor que decide se aquilo é
palpite, acerto ou conversa, conforme a fase e a situação do jogador.

### Limites e validação

| Recurso | Limite |
| --- | --- |
| Chat e palpites | 5 mensagens por 3 s por jogador |
| Eventos de desenho | 120 por segundo por jogador |
| Pontos por evento de desenho | 256 |
| Traços por rodada | 4 000 |
| Pontos por rodada | 250 000 |
| Tamanho da mensagem | `MAX_CHAT_MESSAGE_LENGTH` (200) |
| Cor | apenas `#rrggbb` |
| Meta de pontos | inteiro de 30 a 500 |
| Escolha da palavra | 10 s |
| Dicas | `min(9, 1 + floor((letras - 1) / 2))` |
| Espessura | 1 a 72 |
| Coordenadas | normalizadas, limitadas a `0..=1` |

`tool` aceita `pen`, `eraser`, `fill`, `line`, `rectangle`,
`rectangleFilled`, `circle` e `triangle`. Formas usam o primeiro e o último
ponto como limites; `fill` usa um único ponto como origem do preenchimento.

Eventos com `type` desconhecido ou payload inválido são descartados
silenciosamente (com log em nível `debug`).

## Eventos do servidor → cliente

### Sala

| `type` | Conteúdo |
| --- | --- |
| `room.snapshot` | Estado oficial completo (`snapshot`) — a única fonte de verdade após reconectar |
| `room.state_changed` | `status`, `statusLabel`, `phaseEndsAt`, `serverTime` |
| `room.settings_updated` | `settings` |
| `room.closed` | `reason` (`leaderFinished` \| `decisionTimeout` \| `empty` \| `idle`), `message` |

### Jogadores

| `type` | Conteúdo |
| --- | --- |
| `player.joined` | `player`, `players` |
| `player.left` | `playerId`, `players` |
| `player.updated` | `player`, `players` (usado em queda/reconexão) |
| `leader.changed` | `leaderId`, `players` |

### Partida

| `type` | Conteúdo |
| --- | --- |
| `game.started` | `scoreTarget`, `serverTime` |
| `round.started` | `round`, `players`, `serverTime` |
| `round.word_choices` | `roundId`, `choices[2]`, `choiceEndsAt` — **só para o desenhista** |
| `round.secret_word` | `roundId`, `word`, `maxHints` — **só para o desenhista** |
| `round.hint` | `roundId`, `hintNumber`, `revealed`, `wordLength?`, `wordPattern?`, `roundValue` |
| `round.skipped` | `roundId`, `drawerId`, `drawerName`, `serverTime` |
| `round.ended` | `word`, `drawerId`, `drawerName`, `drawerPoints`, `hits[]`, `scoreboard`, `nextPhaseEndsAt` |
| `game.ended` | `winnerId`, `podium`, `scoreboard`, `decisionEndsAt`, `serverTime` |
| `score.updated` | `scoreboard`, `players` |

> `round.started` é emitido **duas vezes** quando há escolha: primeiro na fase
> `choosing`, sem `endsAt` nem qualquer informação sobre a palavra, e novamente
> ao entrar em `drawing`. Os dois eventos carregam o mesmo `round.id`.

`PublicRound` omite `wordLength` e `wordPattern` até que uma dica os revele.
Durante `choosing`, expõe apenas `choiceEndsAt`; durante `drawing`, expõe
`endsAt`. As duas opções nunca entram em snapshot ou evento público.

### Pontuação e fim da partida

A rodada vale `V = max(1, 10 - dicas)`. O primeiro acerto recebe `V`, o segundo
`V - 1` e os demais continuam decrescendo até o mínimo de 1. No primeiro acerto,
o desenhista recebe `V + 1`; em cada acerto adicional, recebe mais 2.

Os dois créditos são aplicados na mesma transição. Quando alguém alcança
`scoreTarget`, o desenho termina imediatamente, `round.ended` mantém a resposta
no quadro por 8 s e só então `game.ended` abre o pódio. Se desenhista e
palpiteiro cruzarem a meta juntos, vence quem ficou com mais pontos; no empate
exato, vence o palpiteiro.

### Desenho

| `type` | Conteúdo |
| --- | --- |
| `draw.stroke` | `roundId`, `strokeId`, `color`, `width`, `tool`, `points[]` |
| `draw.clear` | `roundId` |
| `draw.undo` | `roundId`, `strokeId` |

Retransmitidos para todos **menos** o autor (que já desenhou localmente). Quem
reconecta no meio da rodada recebe todos os traços em `room.snapshot.strokes`; o
snapshot é descartado ao fim da rodada.

### Chat e palpites

| `type` | Conteúdo |
| --- | --- |
| `chat.message` | `message` com `kind`: `system` \| `player` \| `correct` \| `close` \| `join` \| `leave` |
| `guess.result` | **privado**: `outcome` (`correct` \| `close` \| `wrong` \| `blocked`), `points`, `text` |
| `error` | `code`, `message` — sempre em linguagem de usuário |
| `pong` | `serverTime` |

Quando alguém acerta, o texto do palpite **não** vai para o chat público — só
sai `Fulano acertou!` (`kind: "correct"`), e o autor recebe um `guess.result`
privado com os pontos.

## Fluxo típico de uma rodada

```
servidor                                          desenhista                 palpiteiros
   │  round.started (phase: choosing) ──────────────────▶ ─────────────────────────▶
   │  round.word_choices ───────────────────────────────▶
   │  ◀──────────────────────────── choose_word ────────
   │  round.started (phase: drawing) ───────────────────▶ ─────────────────────────▶
   │  round.secret_word ────────────────────────────────▶
   │  ◀──────────────────────────── request_hint ───────
   │  round.hint ───────────────────────────────────────▶ ─────────────────────────▶
   │  ◀──────────────────────────────── draw.stroke ────
   │  draw.stroke ──────────────────────────────────────────────────────────────────▶
   │  ◀───────────────────────────────────────────────────────── submit_guess ──────
   │  guess.result (privado) ───────────────────────────────────────────────────────▶
   │  chat.message "Fulano acertou!" ───────────────────▶ ─────────────────────────▶
   │  score.updated ────────────────────────────────────▶ ─────────────────────────▶
   │             (tempo esgota ou todos acertam)
   │  round.ended ──────────────────────────────────────▶ ─────────────────────────▶
```

## Contratos entre Rust e TypeScript

Não há geração automática de tipos: os contratos são mantidos em paralelo e
documentados aqui.

| Rust | TypeScript |
| --- | --- |
| `apps/server/src/models/events.rs` | `apps/web/src/services/protocol/events.ts` |

O lado Rust serializa tudo em `camelCase` (`#[serde(rename_all_fields = "camelCase")]`);
o lado TypeScript **valida em tempo de execução com Zod** antes de deixar
qualquer evento entrar no estado. Se os contratos divergirem, o evento é
descartado em vez de corromper a tela — e o teste
`apps/web/src/__tests__/schemas.test.ts` cobre esse caminho.
