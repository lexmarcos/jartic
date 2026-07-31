# Jartic architecture

## Overview

```
┌───────────────────────────┐          HTTP (create/join/list)         ┌──────────────────────────┐
│  apps/web (React + Vite)  │ ───────────────────────────────────────▶ │  apps/server (Rust/Axum) │
│                           │ ◀────────── WebSocket (game) ──────────▶ │                          │
│  MVVM + TanStack Query    │                                          │  DashMap<RoomId, Room>   │
└───────────────────────────┘                                          └────────────┬─────────────┘
                                                                                    │ WordGenerator trait
                                                                                    ▼
                                                                       ┌──────────────────────────┐
                                                                       │ OpenAI / Anthropic / mock│
                                                                       └──────────────────────────┘
```

The server is **authoritative**. The browser never decides scoring, the correct
word, whose turn it is, end of round, end of match or room state — it only draws
what the server tells it to.

## Why there is no database

Nothing needs to survive the end of a room: no history, no statistics, no
permanent ranking, no persistent user. Everything lives in `DashMap<RoomId,
Arc<Mutex<Room>>>`. If the process restarts, every room disappears — and that's
acceptable by definition of the product. SQLx was left out because there is no
temporary data that would justify the complexity.

## The clock: a global ticker

Instead of one task per room (or per deadline), there is **a single ticker
running every 250 ms** (`rooms/cleanup.rs`) that walks every room and applies:

- the end of the 10 s to choose a word or target color;
- the end of the round timer;
- the end of the results screen;
- restocking the word pool when fewer than 8 words are left;
- the leader's 60 s decision window;
- each player's reconnection grace period;
- removal of empty and idle rooms.

This keeps the clock entirely on the server, avoids dozens of concurrent tasks
and makes every transition testable synchronously.

## Concurrency and locks

Each room is an `Arc<parking_lot::Mutex<Room>>`. The rule is simple and holds
across the whole codebase: **never `await` while holding the lock**. The state
machine functions are synchronous, emit events through
`mpsc::UnboundedSender` channels (non-blocking send) and return `SideEffect`s —
`RemoveRoom` and `GenerateWords` — that the caller runs **after** releasing the
lock.

## Room state machine

```
        create room
            │
            ▼
        ┌────────┐   start_game    ┌─────────────────┐     words ready      ┌─────────┐
        │Waiting │────────────────▶│ GeneratingWords │─────────────────────▶│ Playing │
        └────────┘                 └─────────────────┘                      └────┬────┘
            ▲                              │ AI failure                          │ round over
            └──────────────────────────────┘                                     ▼
                                                                          ┌──────────────┐
                                           target not reached ◀──────────│ RoundResults │
                                                                          └──────┬───────┘
                                                                                 │ someone reached the target
                                                                                 ▼
                                                          continue         ┌─────────────┐
                              GeneratingWords ◀───────────────────────────│ GameResults │
                                                                          └──────┬──────┘
                                                     finish or 60 s with no answer│
                                                                                 ▼
                                                                          ┌──────────┐
                                                                          │ Finished │──▶ removed from memory
                                                                          └──────────┘
```

`Playing` has three internal sub-phases: `Choosing` (10 s, two private options
in Classic or Colors), `Starting` (10 s, private assigned-word preview in
Custom) and `Drawing`. The drawing timer starts only after the setup phase
ends. If the Classic drawer doesn't answer, both options stay consumed and the
rotation moves on. Colors instead selects one of its options automatically.

This is the **Classic** strategy. A room stores
`gameMode: classic | custom | colors`, and the mode boundary delegates only the
steps that really differ:

```
Custom:
Waiting ──start_game──▶ WordSubmission (60 s, server clock)
                              │ all connected ready or deadline
                              ▼
                           Playing / Starting (private own-word preview, 10 s)
                              │ server deadline
                              ▼
                           Playing / Drawing
                              │ drawing ends
                              ▼
                          TopicVote (8 s)
                         ╱                  ╲
              target reached          words remain
                    ▼                       ▼
               GameResults               Playing
```

```
Colors:
Waiting ──start_game──▶ Playing / Choosing (two private target colors, 10 s)
                                  │ manual choice or server auto-choice
                                  ▼
                            Playing / Drawing
                        (private target + five-shade palette)
                                  │ time, everyone guessed or score target
                                  ▼
                             RoundResults
                                  │
                         next drawer or GameResults
```

Custom words live only in the in-memory `CustomGameState`. Each player's list
is validated and shuffled once when preparation closes. Public snapshots expose
only preparation status/counts; the owner's draft is included only in that
owner's preparation snapshot. After preparation, the current word follows the
same private `round.secret_word` path as Classic.

The topic vote owns a per-round score transaction. If a majority reports the
drawing, the server removes only the drawer points from that round and then
applies the additional 10-point penalty. The target score is checked only after
this correction.

Colors owns only the parts that differ from a word round:

- a fixed room subject, `Cores`, canonicalized by the server regardless of
  client input;
- a closed server-side catalog of color ids, Portuguese labels, accepted
  guesses, five deterministic shades and forbidden visual pairings;
- a private `ActiveColorsRound` attached to the shared `ActiveRound`;
- a per-match in-memory history of selected target/palette combinations;
- exact server validation of every stroke color before it is stored or
  rebroadcast.

Rotation, drawing deadlines, guess ordering, scoring, disconnections, round
results and the podium still use the same state-machine functions as Classic.

Extra exits to `Finished`: empty room, idle room (`ROOM_IDLE_TIMEOUT_MINUTES`)
and the leader's `finish_room`.

## Keeping the word secret

The chosen word lives in `ActiveRound.word` and leaves it in exactly two places:

1. `round.secret_word`, sent **only** to the drawer;
2. `round.ended`, after the round is already over.

It never shows up in `room.snapshot`, in a log (`tracing` records the round
number, never the word), in an error message or in the browser's
`sessionStorage`. Chat from the drawer and from anyone who already guessed goes
through `reveals_word`, which blocks the message before it becomes a public
event.

The options live in `ActiveRound.word_choices` and only go out through
`round.word_choices`, which is also private. Both enter the history of used
words as soon as they are offered. A rematch with the same theme preserves that
history; changing the theme resets it.

In Colors, the two target options and the allowed drawing color live only in
`ActiveColorsRound`. The options leave the server through
`round.color_choices`, sent only to the drawer. Once the choice is locked, the
target and five-shade palette leave through `round.color_palette`, also private.
Public snapshots contain neither structure. The selected target and used
palette are revealed only by `round.ended`. Colors rooms do not request a
user-defined theme, and a rematch keeps the canonical `Cores` subject even if a
modified client submits `newTheme`.

## AI abstraction

`ai/provider.rs` defines the `WordGenerator` trait. There are three
implementations (`openai`, `anthropic`, `mock`) and no part of the game knows
about any of them. Around it, `WordService` handles timeout, limited retry,
rate-limit handling and falling back to a reserve list.

Every generation carries a `generation_id`. If the room is restarted, continued
or closed while the AI is answering, the stale result is discarded instead of
corrupting the match.

The first generation brings 24 words. The ticker requests a background restock
when the pool drops below 8, excluding everything that has already been offered
or is still queued.

Final validation is always the server's job: `ai/validation.rs` strips numbering
and Markdown, cuts items that are too long and deduplicates with `dedupe_key`,
which ignores case, accents, spaces and the plural marker per token — "The
Walls" and "the wall" collide.

## Frontend: MVVM

Every page and relevant component follows the same structure:

| File | Responsibility |
| --- | --- |
| `*.model.ts` | Rules, state, effects, HTTP, WebSocket, derived data. Never renders JSX. |
| `*.view.tsx` | Only JSX from props. No hooks, no requests, no logic. |
| `*.viewModel.tsx` | Instantiates the model and maps it to the view's props. The only mounting point. |
| `*.types.ts` | Props, states and display models. |
| `*.schema.ts` | Zod schemas for forms and input. |
| `index.tsx` | Exports only the public viewModel. |

The "views without hooks" rule is not just a convention: ESLint has a
`no-restricted-syntax` rule applied to `**/*.view.tsx` that breaks the lint if
anyone calls `useState`, `useEffect`, `useMemo`, `useCallback` or `fetch` inside
a view.

### The WebSocket connection

`services/roomConnection` owns the socket. The room state lives in a pure
reducer (`roomConnection.reducer.ts`, fully testable) fed by events validated
with Zod. Two important decisions:

- **Drawing events don't go through the reducer.** They go straight to the
  canvas listeners, otherwise every stroke would re-render the whole page.
- **Deduplication by `eventId`.** After a reconnection, reprocessing an event
  that was already seen changes nothing.

## Known risks

| Risk | Mitigation |
| --- | --- |
| Slow or unavailable AI provider | timeout + limited retry + reserve list; the room never locks up |
| Flood of drawing events | client-side batching, per-player rate window, point cap per round |
| Browser clock drift | absolute deadlines + `serverTime` in every event to correct the offset |
| Drawer disappears mid-round | grace period; if they don't come back, the round ends and the game moves on |
| Leader disappears | grace period and then succession to the longest-connected player |
| Custom word leak | personalized preparation snapshot + private current-word event; future queues are never serialized |
| Colors answer leak | private color events, no color state in snapshots, and public reveal only after `round.ended` |
| Modified client draws with another color | exact membership check against the server palette before storing or broadcasting a stroke |
| Winner decided before a report | Custom defers the definitive target check until the topic vote is finalized |
| Many simultaneous rooms | the ticker is O(rooms) every 250 ms; past a few thousand it's worth partitioning |
