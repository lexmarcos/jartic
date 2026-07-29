<p align="center">
  <img src="apps/web/public/logo.png" alt="Jartic" width="360">
</p>

# Jartic

Multiplayer drawing and guessing game. What sets it apart from the classics of
the genre: **the room leader picks any theme and an AI turns that theme into the
list of words to be drawn**.

```
Theme: Dark Souls 2 bosses
  ↓
["Aldia", "Sir Alonne", "The Last Giant", "The Pursuer", "Fume Knight", ...]
```

The AI does not generate any images — you are the one drawing.

## How it works

1. A player creates the room and provides the theme.
2. The AI generates the words (the server validates everything and never
   repeats any).
3. Each round a player gets 10 seconds to choose between two secret words; if
   they don't choose, they lose their turn.
4. While drawing, they can give manual hints that reveal the length and letters,
   reducing the round's value by one point.
5. The others try to guess through the chat. Scoring drops by the order of
   correct guesses, following Gartic's rules.
6. Whoever reaches the point goal wins; the answer still stays on the board for
   8 seconds before the podium.

Rooms are **temporary by design**. Nothing is saved: no history, no statistics,
no permanent ranking, no user account. When the room ends, it disappears from
the server's memory.

## Running locally

Prerequisites: **stable Rust** and **Node 22+**.

### 0. Configuration (optional)

There is **a single `.env`, at the root of the repository**, and it serves both
sides:

```bash
cp .env.example .env
```

The backend finds this file even when running from `apps/server` (`dotenvy`
walks up the parent directories) and Vite points at the root via `envDir`. On
the frontend side only variables with the `VITE_` prefix are exposed —
`AI_API_KEY` at the root does **not** end up in the bundle.

This step is optional: with no `.env` at all, the defaults already bring up a
working game with the local word generator.

### 1. Backend

```bash
cd apps/server
cargo run
```

The server comes up at `http://localhost:8080`. Check it with:

```bash
curl http://localhost:8080/health
# {"status":"ok","activeRooms":0,"wordProvider":"mock"}
```

> **The game works without an AI key.** With `AI_PROVIDER=mock` (the default)
> the server uses a local generator of drawable words. That's enough to play
> and to develop.

### 2. Frontend

In another terminal:

```bash
cd apps/web
npm install
npm run dev
```

Open `http://localhost:5173`.

### 3. Play

Open the same room in two tabs (or send the invite link to someone). **At least
2 connected players** are required to start.

## Plugging in a real AI

In the root `.env`:

```env
# OpenAI (or any compatible API, via AI_BASE_URL)
AI_PROVIDER=openai
AI_API_KEY=sk-...
AI_MODEL=gpt-4o-mini

# Anthropic
AI_PROVIDER=anthropic
AI_API_KEY=sk-ant-...
AI_MODEL=claude-opus-5
```

The key stays **on the server only** — the frontend never sees it. If the
provider fails, the server retries a few times and, if it still doesn't work,
plays with a fallback list instead of locking up the room.

## Docker

```bash
docker compose up --build
# frontend: http://localhost:5173   backend: http://localhost:8080
```

## Tests and checks

```bash
# Backend — 93 tests (scoring, choices, hints, state machine, permissions...)
cd apps/server && cargo test && cargo clippy --all-targets

# Frontend — 56 tests (Zod schemas, reducer, views, model → view mapping)
cd apps/web && npm test && npx tsc -b && npm run lint
```

## Production

The `.github/workflows/production.yml` workflow validates backend and frontend
on pull requests and, after a push to `main` or a manual run, deploys the
application to `/opt/apps/jartic`. The production stack uses
`docker-compose.prod.yml`, joins the external Docker network `web` and publishes
the internal aliases expected by the proxy:

- `jartic-web:8080`
- `jartic-server:8080`

The public domain is `https://jartic.pro`. The shared Caddy forwards `/api/*`,
`/ws` and `/health` to the server; all other routes go to the frontend. No
application port is published directly by the VPS.

Configure the `production` GitHub Environment with these secrets:

- `VPS_HOST`
- `VPS_USER`
- `VPS_SSH_KEY`
- `VPS_SSH_KNOWN_HOSTS`
- `JARTIC_AI_API_KEY` (optional; without it the local generator keeps working)

Optional variables:

- `JARTIC_DEPLOY_PATH` (default: `/opt/apps/jartic`)
- `JARTIC_AI_PROVIDER` (default: `mock`)
- `JARTIC_AI_MODEL`
- `JARTIC_AI_BASE_URL`

Before the first deploy, the VPS needs Docker, Docker Compose and `rsync`, and
the shared network must exist:

```bash
docker network create web
```

The `vps-infra` repository is responsible for serving `jartic.pro` over HTTPS.

## Structure

```
jartic/
  apps/
    server/                 Rust + Axum. Authoritative, everything in memory.
      src/
        api/                HTTP: health and rooms
        websocket/          Connection, events and dispatch
        rooms/              Manager, state machine and global ticker
        game/               Scoring, guesses, rounds and drawing
        ai/                 WordGenerator trait, providers and validation
        models/             Room, player and event contracts
    web/                    React + TypeScript + Vite (MVVM)
      public/logo.png       Single copy of the logo: header, favicon and README
      src/
        services/           HTTP, WebSocket protocol, session
        home/ createRoom/ room/ lobby/ game/ ...
  docs/
    architecture.md         Decisions, state machine and risks
    websocket-protocol.md   All events, limits and flows
```

## Decisions worth explaining

**The server is the single source of truth.** Scoring, the correct word, whose
turn it is, end of round, end of match and room state are decided exclusively in
the backend. The frontend draws what it receives.

**There is no database.** Since nothing needs to survive the end of the room,
everything lives in an in-memory `DashMap`. Restarting the server ends every
room — and that's acceptable by definition of the product.

**A global 250 ms ticker controls time.** Instead of spreading timers around, a
single loop walks the rooms and applies every deadline: word choice, round
timer, restocking the word pool, results, the leader's 60 s decision window,
reconnection grace and cleanup of idle rooms. The browser only receives absolute
instants and the `serverTime` to correct its own clock.

**The secret word is treated as a real secret.** The two options go out only in
`round.word_choices`, private to the drawer. After the choice, the word goes out
in `round.secret_word` (also private) and in `round.ended` (once the round is
over). None of it shows up in a snapshot, log, error or `sessionStorage`. If the
drawer tries to type the answer in the chat, the message is blocked before
becoming a public event.

**The AI is a replaceable dependency.** The whole game talks to the
`WordGenerator` trait; OpenAI, Anthropic and the local generator are just
implementations. Each request carries a `generation_id`, so a response that
arrives late — after the room has been continued or closed — is simply
discarded.

**MVVM with an automatic enforcer.** The model/view/viewModel separation does
not depend on discipline: an ESLint rule applied to `**/*.view.tsx` breaks the
build if anyone uses `useState`, `useEffect`, `useMemo`, `useCallback` or
`fetch` inside a view.

**The look is deliberate.** Thick borders, buttons that sink when clicked, hard
gradients, solid shadows and panels with title bars — the aesthetic of a 2005
gaming portal, built on top of the logo's own palette. All of it in CSS
variables (`apps/web/src/shared/styles/tokens.css`), responsive, keyboard
navigable and respecting `prefers-reduced-motion`.

## Environment variables

See `.env.example` at the root. The main ones:

| Variable | Default | What it does |
| --- | --- | --- |
| `SERVER_PORT` | `8080` | Backend port |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | Origins allowed by CORS (comma-separated list) |
| `AI_PROVIDER` | `mock` | `openai`, `anthropic` or `mock` |
| `AI_API_KEY` | — | Without it, falls back to the local generator |
| `AI_TIMEOUT_SECONDS` | `20` | Timeout for each AI call |
| `AI_MAX_RETRIES` | `2` | Extra attempts before the fallback |
| `AI_REQUESTS_PER_MINUTE` | `20` | Global limit of external AI calls per minute |
| `AI_MAX_CONCURRENT_REQUESTS` | `3` | Maximum simultaneous calls to the provider |
| `ROOM_IDLE_TIMEOUT_MINUTES` | `30` | Closes idle rooms |
| `PLAYER_RECONNECT_GRACE_SECONDS` | `20` | Grace period before removing a dropped player |
| `GAME_DECISION_TIMEOUT_SECONDS` | `60` | Leader's window at the end of the match |
| `MAX_PLAYERS_PER_ROOM` | `12` | Player cap per room |
| `VITE_API_URL` | `http://localhost:8080` | API address for the frontend (`VITE_` prefix = visible in the browser) |
