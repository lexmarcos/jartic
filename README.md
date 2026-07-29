<p align="center">
  <img src="apps/web/public/logo.png" alt="Jartic" width="360">
</p>

# Jartic

Jogo multiplayer de desenho e adivinhação. A diferença para os clássicos do
gênero: **o líder da sala escolhe um tema qualquer e uma IA transforma esse tema
na lista de palavras que serão desenhadas**.

```
Tema: Bosses de Dark Souls 2
  ↓
["Aldia", "Sir Alonne", "The Last Giant", "The Pursuer", "Fume Knight", ...]
```

A IA não gera imagem nenhuma — quem desenha é você.

## Como funciona

1. Um jogador cria a sala e informa o tema.
2. A IA gera as palavras (o servidor valida tudo e nunca repete nenhuma).
3. A cada rodada um jogador tem 10 segundos para escolher entre duas palavras
   secretas; se não escolher, perde a vez.
4. Durante o desenho, ele pode dar dicas manuais que revelam tamanho e letras,
   reduzindo em um ponto o valor da rodada.
5. Os outros tentam adivinhar pelo chat. A pontuação cai pela ordem dos acertos,
   seguindo as regras do Gartic.
6. Quem alcançar a meta de pontos vence; a resposta ainda fica 8 segundos no
   quadro antes do pódio.

Salas são **temporárias por definição**. Nada é salvo: sem histórico, sem
estatística, sem ranking permanente, sem conta de usuário. Quando a sala acaba,
some da memória do servidor.

## Rodando localmente

Pré-requisitos: **Rust estável** e **Node 22+**.

### 0. Configuração (opcional)

Existe **um único `.env`, na raiz do repositório**, e ele serve os dois lados:

```bash
cp .env.example .env
```

O backend acha esse arquivo mesmo rodando de `apps/server` (o `dotenvy` sobe
pelos diretórios pais) e o Vite está apontado para a raiz via `envDir`. Do lado
do frontend só as variáveis com prefixo `VITE_` são expostas — `AI_API_KEY` na
raiz **não** entra no bundle.

Esse passo é opcional: sem `.env` nenhum, os padrões já sobem um jogo funcional
com o gerador local de palavras.

### 1. Backend

```bash
cd apps/server
cargo run
```

O servidor sobe em `http://localhost:8080`. Confira com:

```bash
curl http://localhost:8080/health
# {"status":"ok","activeRooms":0,"wordProvider":"mock"}
```

> **Sem chave de IA o jogo funciona.** Com `AI_PROVIDER=mock` (o padrão) o
> servidor usa um gerador local de palavras desenháveis. É o suficiente para
> jogar e desenvolver.

### 2. Frontend

Em outro terminal:

```bash
cd apps/web
npm install
npm run dev
```

Abra `http://localhost:5173`.

### 3. Jogar

Abra a mesma sala em duas abas (ou mande o link do convite para alguém). São
necessários **pelo menos 2 jogadores conectados** para começar.

## Ligando uma IA de verdade

No `.env` da raiz:

```env
# OpenAI (ou qualquer API compatível, via AI_BASE_URL)
AI_PROVIDER=openai
AI_API_KEY=sk-...
AI_MODEL=gpt-4o-mini

# Anthropic
AI_PROVIDER=anthropic
AI_API_KEY=sk-ant-...
AI_MODEL=claude-opus-5
```

A chave fica **só no servidor** — o frontend nunca a vê. Se o provedor falhar,
o servidor tenta de novo algumas vezes e, se ainda assim não der, joga com uma
lista de reserva em vez de travar a sala.

## Docker

```bash
docker compose up --build
# frontend: http://localhost:5173   backend: http://localhost:8080
```

## Testes e verificações

```bash
# Backend — 93 testes (pontuação, escolhas, dicas, máquina de estados, permissões...)
cd apps/server && cargo test && cargo clippy --all-targets

# Frontend — 56 testes (schemas Zod, reducer, views, mapeamento model → view)
cd apps/web && npm test && npx tsc -b && npm run lint
```

## Produção

O workflow `.github/workflows/production.yml` valida backend e frontend em pull
requests e, após um push na `main` ou execução manual, implanta a aplicação em
`/opt/apps/jartic`. A stack de produção usa `docker-compose.prod.yml`, entra na
rede Docker externa `web` e publica os aliases internos esperados pelo proxy:

- `jartic-web:8080`
- `jartic-server:8080`

O domínio público é `https://jartic.pro`. O Caddy compartilhado encaminha
`/api/*`, `/ws` e `/health` ao servidor; as demais rotas vão para o frontend.
Nenhuma porta da aplicação é publicada diretamente pela VPS.

Configure o GitHub Environment `production` com estes secrets:

- `VPS_HOST`
- `VPS_USER`
- `VPS_SSH_KEY`
- `VPS_SSH_KNOWN_HOSTS`
- `JARTIC_AI_API_KEY` (opcional; sem ele o gerador local continua funcionando)

Variáveis opcionais:

- `JARTIC_DEPLOY_PATH` (padrão: `/opt/apps/jartic`)
- `JARTIC_AI_PROVIDER` (padrão: `mock`)
- `JARTIC_AI_MODEL`
- `JARTIC_AI_BASE_URL`

Antes do primeiro deploy, a VPS precisa ter Docker, Docker Compose e `rsync`, e
a rede compartilhada deve existir:

```bash
docker network create web
```

O repositório `vps-infra` é responsável por servir `jartic.pro` com HTTPS.

## Estrutura

```
jartic/
  apps/
    server/                 Rust + Axum. Autoritativo, tudo em memória.
      src/
        api/                HTTP: health e salas
        websocket/          Conexão, eventos e despacho
        rooms/              Manager, máquina de estados e ticker global
        game/               Pontuação, palpites, rodadas e desenho
        ai/                 trait WordGenerator, provedores e validação
        models/             Sala, jogador e contratos de eventos
    web/                    React + TypeScript + Vite (MVVM)
      public/logo.png       Única cópia da logo: header, favicon e README
      src/
        services/           HTTP, protocolo WebSocket, sessão
        home/ createRoom/ room/ lobby/ game/ ...
  docs/
    architecture.md         Decisões, máquina de estados e riscos
    websocket-protocol.md   Todos os eventos, limites e fluxos
```

## Decisões que valem explicar

**O servidor é a única fonte de verdade.** Pontuação, palavra correta, jogador da
vez, fim de rodada, fim de partida e estado da sala são decididos exclusivamente
no backend. O frontend desenha o que recebe.

**Não existe banco de dados.** Como nada precisa sobreviver ao fim da sala, tudo
vive num `DashMap` em memória. Reiniciar o servidor encerra todas as salas — e
isso é aceitável por definição do produto.

**Um ticker global de 250 ms controla o tempo.** Em vez de espalhar timers, um
único loop percorre as salas e aplica todos os prazos: escolha da palavra,
cronômetro da rodada, reposição do estoque, resultados, os 60 s de decisão do
líder, tolerância de reconexão e limpeza de salas ociosas. O navegador só recebe
instantes absolutos e o `serverTime` para corrigir o próprio relógio.

**A palavra secreta é tratada como segredo de verdade.** As duas opções saem
somente em `round.word_choices`, privado ao desenhista. Depois da escolha, a
palavra sai em `round.secret_word` (também privado) e em `round.ended` (quando a
rodada acabou). Nada disso aparece em snapshot, log, erro ou `sessionStorage`.
Se o desenhista tentar escrever a resposta no chat, a mensagem é bloqueada antes
de virar evento público.

**A IA é uma dependência substituível.** Todo o jogo conversa com o
`trait WordGenerator`; OpenAI, Anthropic e o gerador local são apenas
implementações. Cada pedido carrega um `generation_id`, então uma resposta que
chega atrasada — depois de a sala ser continuada ou encerrada — é simplesmente
descartada.

**MVVM com fiscal automático.** A separação model/view/viewModel não depende de
disciplina: uma regra de ESLint aplicada a `**/*.view.tsx` quebra o build se
alguém usar `useState`, `useEffect`, `useMemo`, `useCallback` ou `fetch` dentro
de uma view.

**O visual é proposital.** Bordas grossas, botões que afundam ao clicar,
gradientes duros, sombras sólidas e painéis com barra de título — a estética de
portal de jogos de 2005, construída em cima da paleta da própria logo. Tudo em
variáveis CSS (`apps/web/src/shared/styles/tokens.css`), responsivo, navegável
por teclado e com `prefers-reduced-motion` respeitado.

## Variáveis de ambiente

Veja `.env.example` na raiz. As principais:

| Variável | Padrão | O que faz |
| --- | --- | --- |
| `SERVER_PORT` | `8080` | Porta do backend |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | Origens liberadas no CORS (lista separada por vírgula) |
| `AI_PROVIDER` | `mock` | `openai`, `anthropic` ou `mock` |
| `AI_API_KEY` | — | Sem ela, cai no gerador local |
| `AI_TIMEOUT_SECONDS` | `20` | Timeout de cada chamada à IA |
| `AI_MAX_RETRIES` | `2` | Tentativas extras antes do fallback |
| `AI_REQUESTS_PER_MINUTE` | `20` | Limite global de chamadas externas à IA por minuto |
| `AI_MAX_CONCURRENT_REQUESTS` | `3` | Máximo de chamadas simultâneas ao provedor |
| `ROOM_IDLE_TIMEOUT_MINUTES` | `30` | Encerra salas paradas |
| `PLAYER_RECONNECT_GRACE_SECONDS` | `20` | Tolerância antes de remover quem caiu |
| `GAME_DECISION_TIMEOUT_SECONDS` | `60` | Janela do líder no fim da partida |
| `MAX_PLAYERS_PER_ROOM` | `12` | Teto de jogadores por sala |
| `VITE_API_URL` | `http://localhost:8080` | Endereço da API para o frontend (prefixo `VITE_` = visível no navegador) |
