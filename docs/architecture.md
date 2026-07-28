# Arquitetura do Jartic

## Visão geral

```
┌───────────────────────────┐        HTTP (criar/entrar/listar)        ┌──────────────────────────┐
│  apps/web (React + Vite)  │ ───────────────────────────────────────▶ │  apps/server (Rust/Axum) │
│                           │ ◀────────── WebSocket (jogo) ──────────▶ │                          │
│  MVVM + TanStack Query    │                                          │  DashMap<RoomId, Room>   │
└───────────────────────────┘                                          └────────────┬─────────────┘
                                                                                    │ trait WordGenerator
                                                                                    ▼
                                                                       ┌──────────────────────────┐
                                                                       │ OpenAI / Anthropic / mock│
                                                                       └──────────────────────────┘
```

O servidor é **autoritativo**. O navegador nunca decide pontuação, palavra correta,
jogador da vez, fim de rodada, fim de partida nem estado da sala — ele apenas
desenha o que o servidor manda.

## Por que não existe banco de dados

Nada precisa sobreviver ao fim de uma sala: sem histórico, sem estatística, sem
ranking permanente, sem usuário persistente. Tudo vive em `DashMap<RoomId,
Arc<Mutex<Room>>>`. Se o processo reiniciar, todas as salas somem — e isso é
aceitável por definição do produto. SQLx ficou de fora porque não há dado
temporário que justifique a complexidade.

## O relógio: um ticker global

Em vez de uma task por sala (ou por prazo), há **um único ticker rodando a cada
250 ms** (`rooms/cleanup.rs`) que percorre todas as salas e aplica:

- fim dos 10 s para escolher uma palavra;
- fim do cronômetro da rodada;
- fim da tela de resultados;
- reposição do estoque quando restam menos de 8 palavras;
- janela de 60 s de decisão do líder;
- tolerância de reconexão de cada jogador;
- remoção de salas vazias e ociosas.

Isso mantém o relógio inteiramente no servidor, evita dezenas de tasks
concorrentes e torna cada transição testável de forma síncrona.

## Concorrência e locks

Cada sala é um `Arc<parking_lot::Mutex<Room>>`. A regra é simples e vale para
todo o código: **nunca `await` com o lock em mãos**. As funções da máquina de
estados são síncronas, emitem eventos por canais `mpsc::UnboundedSender` (envio
não bloqueante) e devolvem `SideEffect`s — `RemoveRoom` e `GenerateWords` — que
o chamador executa **depois** de soltar o lock.

## Máquina de estados da sala

```
        criar sala
            │
            ▼
        ┌────────┐   start_game    ┌─────────────────┐   palavras prontas   ┌─────────┐
        │Waiting │────────────────▶│ GeneratingWords │─────────────────────▶│ Playing │
        └────────┘                 └─────────────────┘                      └────┬────┘
            ▲                              │ falha da IA                         │ fim da rodada
            └──────────────────────────────┘                                     ▼
                                                                          ┌──────────────┐
                                            meta não atingida ◀──────────│ RoundResults │
                                                                          └──────┬───────┘
                                                                                 │ alguém atingiu a meta
                                                                                 ▼
                                                          continuar        ┌─────────────┐
                              GeneratingWords ◀───────────────────────────│ GameResults │
                                                                          └──────┬──────┘
                                                    finalizar ou 60 s sem resposta│
                                                                                 ▼
                                                                          ┌──────────┐
                                                                          │ Finished │──▶ removida da memória
                                                                          └──────────┘
```

`Playing` tem duas subfases internas: `Choosing` (10 s, duas opções privadas) e
`Drawing`. O cronômetro de desenho só começa depois da escolha. Se o desenhista
não responder, as duas opções permanecem consumidas e a rotação avança.

Saídas extras para `Finished`: sala vazia, sala ociosa (`ROOM_IDLE_TIMEOUT_MINUTES`)
e `finish_room` do líder.

## O sigilo da palavra

A palavra escolhida vive em `ActiveRound.word` e sai de lá em exatamente dois
lugares:

1. `round.secret_word`, enviado **só** para o desenhista;
2. `round.ended`, depois que a rodada já acabou.

Ela nunca aparece em `room.snapshot`, em log (`tracing` registra número da rodada,
nunca a palavra), em mensagem de erro ou no `sessionStorage` do navegador. O chat
do desenhista e de quem já acertou passa por `reveals_word`, que bloqueia a
mensagem antes de ela virar evento público.

As opções vivem em `ActiveRound.word_choices` e saem apenas por
`round.word_choices`, também privado. Ambas entram no histórico de palavras
usadas assim que são oferecidas. Uma revanche com o mesmo tema preserva esse
histórico; trocar o tema o reinicia.

## Abstração de IA

`ai/provider.rs` define `trait WordGenerator`. Existem três implementações
(`openai`, `anthropic`, `mock`) e nenhuma parte do jogo conhece qualquer uma
delas. Em volta, `WordService` cuida de timeout, retry limitado, tratamento de
rate limit e queda para uma lista de reserva.

Toda geração carrega um `generation_id`. Se a sala for reiniciada, continuada ou
encerrada enquanto a IA responde, o resultado antigo é descartado em vez de
corromper a partida.

A primeira geração traz 24 palavras. O ticker pede uma reposição em segundo
plano quando o estoque cai abaixo de 8, excluindo tudo que já foi oferecido ou
continua na fila.

A validação final é sempre do servidor: `ai/validation.rs` limpa numeração e
Markdown, corta itens longos demais e deduplica com `dedupe_key`, que ignora
maiúsculas, acentos, espaços e marca de plural por token — "As Muralhas" e
"as muralha" colidem.

## Frontend: MVVM

Cada página e componente relevante segue a mesma estrutura:

| Arquivo | Responsabilidade |
| --- | --- |
| `*.model.ts` | Regras, estado, efeitos, HTTP, WebSocket, dados derivados. Nunca renderiza JSX. |
| `*.view.tsx` | Só JSX a partir de props. Sem hooks, sem requisições, sem lógica. |
| `*.viewModel.tsx` | Instancia o model e mapeia para as props da view. Único ponto de montagem. |
| `*.types.ts` | Props, estados e modelos de exibição. |
| `*.schema.ts` | Schemas Zod de formulário e de entrada. |
| `index.tsx` | Exporta apenas o viewModel público. |

A regra "view sem hooks" não é só convenção: o ESLint tem uma regra
`no-restricted-syntax` aplicada a `**/*.view.tsx` que quebra o lint se alguém
chamar `useState`, `useEffect`, `useMemo`, `useCallback` ou `fetch` numa view.

### A conexão WebSocket

`services/roomConnection` é o dono do socket. O estado da sala vive num reducer
puro (`roomConnection.reducer.ts`, totalmente testável) alimentado por eventos
validados com Zod. Duas decisões importantes:

- **Eventos de desenho não passam pelo reducer.** Eles vão direto para os
  ouvintes do canvas, senão cada traço causaria um re-render da página inteira.
- **Deduplicação por `eventId`.** Depois de uma reconexão, reprocessar um evento
  já visto não muda nada.

## Riscos conhecidos

| Risco | Mitigação |
| --- | --- |
| Provedor de IA lento ou fora do ar | timeout + retry limitado + lista de reserva; a sala nunca trava |
| Flood de eventos de desenho | lotes no cliente, janela de taxa por jogador, limite de pontos por rodada |
| Desvio de relógio do navegador | prazos absolutos + `serverTime` em cada evento para corrigir o offset |
| Desenhista some no meio da rodada | período de tolerância; se não voltar, a rodada encerra e o jogo segue |
| Líder some | tolerância e depois sucessão para o jogador conectado há mais tempo |
| Muitas salas simultâneas | o ticker é O(salas) a cada 250 ms; acima de alguns milhares vale particionar |
