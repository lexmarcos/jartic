# Jartic WebSocket protocol

## Connection

```
GET /ws?roomId=<CODE>&sessionToken=<token>
```

The `sessionToken` comes from `POST /api/rooms` or
`POST /api/rooms/:roomId/join`. The server validates it before the upgrade and
answers:

| Situation | Response |
| --- | --- |
| Room does not exist | `404` |
| Room already closed | `410` |
| Unknown token | `401` |

After the upgrade the client sends `join_room` and receives `room.snapshot`.

**Heartbeat:** the server sends a ping every 20 s and drops connections with no
traffic for 60 s. Frames larger than 96 KB are discarded.

## Envelope

Every event **from the server** carries:

```jsonc
{
  "type": "round.started",       // discriminator
  "eventId": "uuid",             // used to deduplicate after reconnection
  "timestamp": 1730000000000,    // server clock, in ms
  "roomId": "ABC123"             // when applicable
  // ...event-specific fields
}
```

Events with a deadline also carry `serverTime`, so the client can measure its
own clock drift. **No deadline is computed in the browser**: the server sends
the absolute final instant (`choiceEndsAt`, `endsAt`, `phaseEndsAt`,
`decisionEndsAt`).

## Client → server events

| `type` | Fields | Who can | What it does |
| --- | --- | --- | --- |
| `join_room` | — | anyone | Asks for the full official state |
| `leave_room` | — | anyone | Leaves the room for good |
| `start_game` | — | **leader** | Starts the match (minimum 2 connected) |
| `submit_custom_words` | `words[]` | anyone in Custom preparation | Replaces that player's validated draft |
| `set_preparation_ready` | `words[]` | anyone in Custom preparation | Validates the latest draft and locks that player's words atomically |
| `submit_topic_vote` | `roundId`, `report` | anyone eligible | Reports the current drawing once; no submission means no report |
| `submit_guess` | `text` | anyone | Guess during the round |
| `choose_word` | `roundId`, `choiceIndex` | **drawer** | Picks one of the two private options |
| `choose_target_color` | `roundId`, `choiceIndex` | **drawer in Colors** | Locks one of the two private target colors |
| `request_hint` | `roundId` | **drawer** | Gives a manual hint before the first correct guess |
| `chat_message` | `text` | anyone | Chat message |
| `draw.stroke` | `strokeId`, `color`, `width`, `tool`, `points[]` | **drawer** | Batch of stroke points |
| `draw.clear` | — | **drawer** | Clears the board |
| `draw.undo` | `strokeId` | **drawer** | Removes a stroke |
| `kick_player` | `playerId` | **leader** | Removes someone from the room |
| `update_settings` | `settings` | **leader** | Only before the match |
| `continue_game` | `mode`, `theme?` | **leader** | `sameTheme` \| `newTheme`; Colors always keeps the server-defined `Cores` subject |
| `finish_room` | — | **leader** | Closes and deletes the room |
| `ping` | — | anyone | Answers `pong` |

The server **does not trust the client's classification**: `submit_guess` and
`chat_message` take the same path and it is the server that decides whether it
is a guess, a correct answer or just talk, according to the phase and the
player's situation.

### Limits and validation

| Resource | Limit |
| --- | --- |
| Chat and guesses | 5 messages per 3 s per player |
| Drawing events | 120 per second per player |
| Points per drawing event | 256 |
| Strokes per round | 4,000 |
| Points per round | 250,000 |
| Message length | `MAX_CHAT_MESSAGE_LENGTH` (200) |
| Color | `#rrggbb` only |
| Score target | integer from 30 to 500 |
| Custom words per player | 1 to 10 configured fields |
| Custom word length | 2 to 60 characters after trimming |
| Custom preparation | 60 s |
| Topic vote | 8 s |
| Word choice | 10 s |
| Colors target choice | 10 s; the server picks automatically at the deadline |
| Custom word preview | 10 s |
| Hints | `min(9, 1 + floor((letters - 1) / 2))` |
| Width | 1 to 72 |
| Coordinates | normalized, clamped to `0..=1` |

`tool` accepts `pen`, `eraser`, `fill`, `line`, `rectangle`,
`rectangleFilled`, `circle` and `triangle`. Shapes use the first and last point
as bounds; `fill` uses a single point as the fill origin.

Events with an unknown `type` or an invalid payload are dropped silently (with a
`debug`-level log).

## Server → client events

### Room

| `type` | Content |
| --- | --- |
| `room.snapshot` | Full official state (`snapshot`) — the only source of truth after reconnecting |
| `room.state_changed` | `status`, `statusLabel`, `phaseEndsAt`, `serverTime` |
| `room.settings_updated` | `settings` |
| `room.closed` | `reason` (`leaderFinished` \| `decisionTimeout` \| `empty` \| `idle`), `message` |

### Players

| `type` | Content |
| --- | --- |
| `player.joined` | `player`, `players` |
| `player.left` | `playerId`, `players` |
| `player.updated` | `player`, `players` (used on drop/reconnect) |
| `leader.changed` | `leaderId`, `players` |

### Match

| `type` | Content |
| --- | --- |
| `game.started` | `scoreTarget`, `serverTime` |
| `word_submission.started` | Personalized preparation snapshot and official deadline |
| `word_submission.updated` | Public player statuses/counts, never the words |
| `round.started` | `round`, `players`, `serverTime` |
| `round.word_choices` | `roundId`, `choices[2]`, `choiceEndsAt` — **drawer only** |
| `round.color_choices` | `roundId`, `choices[2]`, `selectionEndsAt` — **drawer only** |
| `round.color_palette` | Selected target, allowed color and exactly five shades — **drawer only, after selection** |
| `round.secret_word` | `roundId`, `word`, `maxHints` — **drawer only** |
| `round.hint` | `roundId`, `hintNumber`, `revealed`, `wordLength?`, `wordPattern?`, `roundValue` |
| `round.skipped` | `roundId`, `drawerId`, `drawerName`, `serverTime` |
| `round.ended` | Answer, drawer points, hits, scoreboard and deadline; Colors also reveals `targetColor` and `allowedDrawingColor` |
| `topic_vote.started` | Current round, counts, majority and deadline |
| `topic_vote.updated` | Authoritative response/report counts |
| `topic_vote.finished` | Approved/rejected result |
| `score.corrected` | Drawer round points removed, penalty and corrected scoreboard |
| `game.ended` | `winnerId`, `winnerIds`, `podium`, `scoreboard`, `decisionEndsAt`, `serverTime` |
| `score.updated` | `scoreboard`, `players` |

> `round.started` is emitted **twice** when there is a choice: first in the
> `choosing` phase, with no `endsAt` and no information at all about the word,
> and again when entering `drawing`. Both events carry the same `round.id`.
> In Custom it is also emitted twice: first in `starting`, while only the
> drawer receives `round.secret_word`, and again when the 10-second preview
> ends and the board enters `drawing`. In Colors, the first event exposes no
> color metadata; the second is followed by a private `round.color_palette`
> event sent only to the drawer.

`PublicRound` omits `wordLength` and `wordPattern` until a hint reveals them.
During `choosing` and `starting` it exposes only `choiceEndsAt`; during
`drawing` it exposes `endsAt`. Choices and the Custom preview word never enter
a snapshot or a public event.

### Scoring and end of match

The round is worth `V = max(1, 10 - hints)`. The first correct guess gets `V`,
the second `V - 1` and the rest keep decreasing down to a minimum of 1. On the
first correct guess the drawer gets `V + 1`; on each additional correct guess,
2 more.

Both credits are applied in the same transition. When someone reaches
`scoreTarget`, drawing ends immediately, `round.ended` keeps the answer on the
board for 8 s and only then `game.ended` opens the podium. If the drawer and a
guesser cross the target together, whoever has more points wins; on an exact
tie, the guesser wins.

Custom uses exactly the same credits. Its 8-second result interval is also the
topic-vote window. A provisional target winner is never confirmed before the
vote closes; an approved report first removes the drawer's points from that
round and applies `-10`. If no one then reaches the target, the queue continues.
When every submitted word is exhausted, every player tied for the highest score
appears in `winnerIds`.

Colors also uses exactly the same credits and target-score winner flow as
Classic. Its normalized answer is checked against the explicit synonyms in the
server catalog; no AI or semantic similarity participates in guesses.

### Drawing

| `type` | Content |
| --- | --- |
| `draw.stroke` | `roundId`, `strokeId`, `color`, `width`, `tool`, `points[]` |
| `draw.clear` | `roundId` |
| `draw.undo` | `roundId`, `strokeId` |

Rebroadcast to everyone **except** the author (who already drew locally). Anyone
who reconnects mid-round receives every stroke in `room.snapshot.strokes`; the
snapshot is discarded at the end of the round.

In Colors, `draw.stroke.color` must match one of the five server-defined shades
exactly. Alpha variants, custom hex values and colors from any other palette are
rejected before the stroke is stored or rebroadcast. The same drawer, phase and
rate/budget checks used by Classic still apply.

### Chat and guesses

| `type` | Content |
| --- | --- |
| `chat.message` | `message` with `kind`: `system` \| `player` \| `correct` \| `close` \| `join` \| `leave` |
| `guess.result` | **private**: `outcome` (`correct` \| `close` \| `wrong` \| `blocked`), `points`, `text` |
| `error` | `code`, `message` — always in user-facing language |
| `pong` | `serverTime` |

When someone guesses right, the text of the guess does **not** go to the public
chat — only `Alice guessed it!` (`kind: "correct"`) goes out, and the author
receives a private `guess.result` with the points.

## Typical flow of a round

```
server                                            drawer                     guessers
   │  round.started (phase: choosing) ──────────────────▶ ─────────────────────────▶
   │  round.word_choices ───────────────────────────────▶
   │  ◀──────────────────────────── choose_word ────────
   │  round.started (phase: drawing) ───────────────────▶ ─────────────────────────▶
   │  round.secret_word ────────────────────────────────▶
   │  ◀──────────────────────────── request_hint ───────
   │  round.hint ───────────────────────────────────────▶ ─────────────────────────▶
   │  ◀───────────────────────────────── draw.stroke ───
   │  draw.stroke ──────────────────────────────────────────────────────────────────▶
   │  ◀───────────────────────────────────────────────────────── submit_guess ──────
   │  guess.result (private) ───────────────────────────────────────────────────────▶
   │  chat.message "Alice guessed it!" ─────────────────▶ ─────────────────────────▶
   │  score.updated ────────────────────────────────────▶ ─────────────────────────▶
   │           (time runs out or everyone guesses)
   │  round.ended ──────────────────────────────────────▶ ─────────────────────────▶
```

## Contracts between Rust and TypeScript

There is no automatic type generation: the contracts are kept in parallel and
documented here.

| Rust | TypeScript |
| --- | --- |
| `apps/server/src/models/events.rs` | `apps/web/src/services/protocol/events.ts` |

The Rust side serializes everything in `camelCase`
(`#[serde(rename_all_fields = "camelCase")]`); the TypeScript side **validates
at runtime with Zod** before letting any event into the state. If the contracts
diverge, the event is dropped instead of corrupting the screen — and the
`apps/web/src/__tests__/schemas.test.ts` test covers that path.
