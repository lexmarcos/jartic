# Google Analytics

The web app measures audience with Google Analytics 4 (property `G-3GXCWM2GE4`),
loaded by `gtag.js` in `apps/web/index.html`. Everything goes through the typed
helper in `src/shared/analytics/track.ts` — never call `window.gtag` directly.

## Consent (LGPD)

`analytics_storage` starts `denied` and only flips to `granted` when the player
accepts the consent banner (`src/shared/components/consentBanner/`). While
denied, gtag silently drops every event, so tracking calls can fire
unconditionally. `ad_storage`, `ad_user_data` and `ad_personalization` are
always denied — the site never serves ads.

When the player accepts, the banner re-fires the suppressed initial `page_view`
and sends `consent_accepted`. A `consent_rejected` event is deliberately not
tracked: it would never reach GA.

## Privacy

No PII leaves the browser: never guess text, secret words, nicknames or ids —
only counts, enums and `word_length`. Never track per-stroke, per-keystroke or
slider-drag activity.

## Event catalog

Names are `snake_case` (GA4 convention). Params are flat scalars.

### User events (fired in model handlers)

| Event | Params | Fired when |
|---|---|---|
| `create_flow_started` | — | "Create room" clicked on the home screen |
| `create_room` | `theme, game_mode, max_players, score_target, max_words_per_player, round_duration_seconds, is_public, allow_join_in_progress, language` | Room creation submitted (form is valid) |
| `join_room` | `room_id`, optional `room_code, theme, player_count, max_players, game_mode, allow_join_in_progress` (from the room list, may be stale) | "Join" clicked on a public room |
| `lobby_copy_link` | `room_code` | Invite link copied in the lobby |
| `start_game` | `room_code, game_mode, max_players, score_target, round_duration_seconds, max_words_per_player, player_count` | Leader clicks "Start game" |
| `leave_room` | `room_code, screen: 'lobby' \| 'game'` | Player leaves (confirmed) or exits mid-game |
| `finish_room` | `room_code, screen: 'lobby' \| 'podium'` | Leader finishes the room |
| `word_submission_ready` | `game_mode, word_count` | Custom-mode player clicks "I'm ready" |
| `choose_word` | `room_code, round_number, choice_index` | Drawer picks a word |
| `choose_target_color` | `room_code, round_number, choice_index` | Drawer picks a target color (colors mode) |
| `request_hint` | `room_code, round_number, hints_used, max_hints` | Drawer asks for a hint |
| `submit_guess` | `room_code, round_number, text_length` | Player submits a guess (chat messages are not tracked) |
| `continue_game` | `mode: 'same_theme' \| 'new_theme'`, optional `theme` | Podium "Continue room" confirmed |
| `consent_accepted` | — | Player accepts the consent banner |

### Server events (mapped by `toAnalyticsEvents`)

Discrete protocol events become analytics events at the WebSocket choke point
(`src/services/roomConnection/roomConnection.model.ts`). Replays after a
reconnect are deduplicated by `eventId`.

| Event | Protocol event | Params |
|---|---|---|
| `game_started` | `game.started` | `score_target` |
| `word_submission_started` | `word_submission.started` | `max_words_per_player, player_count` |
| `round_started` | `round.started` | `round_number, duration_seconds, player_count` |
| `round_ended` | `round.ended` | `reason, hits_count, drawer_points, word_length` |
| `guess_result` | `guess.result` | `outcome, points` (per player, private) |
| `game_ended` | `game.ended` | `winner_count, player_count` |
| `room_closed` | `room.closed` | `reason` |

`start_game` (user click) and `game_started` (server confirmation) are both
tracked on purpose: the drop-off between them is a funnel metric (e.g. the
leader clicks but word generation fails).

## Testing

`src/__tests__/track.test.ts` covers the helper: gtag call shape, compile-time
name safety, silent degradation, the protocol mapping and the replay dedup.
`window.gtag` is stubbed with `vi.fn()`; `clearSeenEventIds()` resets the dedup
state between tests.
