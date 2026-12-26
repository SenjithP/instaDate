# Release 2 — API and Socket.IO Contracts

All routes are mounted under `/api/v1` in `backend/src/routes/index.ts:57–60` and require `authGuard` (valid JWT + active, non-underage-blocked user).

---

## 1. Error Envelope & Standard Status Codes

All REST errors return `{ success: false, error: { code, message } }`:
- `400 VALIDATION_ERROR` / `INVALID_BID` / `INVALID_COLUMN`: Zod or rule validation failure.
- `403 FORBIDDEN` / `MATCH_REQUIRED` / `USER_BLOCKED` / `CONSENT_REQUIRED` / `SANDBOX_ONLY` / `ROLE_FORBIDDEN`: Permission, block, consent, role, or sandbox violation.
- `404 NOT_FOUND`: Unknown session/invitation/quest/interaction.
- `409 CONFLICT` / `STALE_STATE` / `INVITE_EXPIRED` / `SESSION_COMPLETED` / `POWER_EXHAUSTED` / `QUEST_EXPIRED`: Invalid state transition or duplicate/stale action.
- `429 RATE_LIMITED`: Exceeded AI daily cap (`20/day`) or request rate limit.

---

## 2. Games & Experiences REST Contracts (`/api/v1/games`)

| Method & Path | Request Schema | Response (`200`/`201`) | Idempotency & Visibility |
|---|---|---|---|
| `POST /` | `{ gameId: 'G63'..'G72'\|'G22'\|'G28'\|'G43', matchId, maxRounds? }` | `{ session }` | Verifies active match + no block; rejects `'game-module'` |
| `POST /invitations` | `{ gameId, matchId }` | `{ invitation }` | TTL: 120s (live) / 15m (async: `G67,G69,G22,G28,G43`) |
| `POST /invitations/:id/respond` | `{ action: 'ACCEPT'\|'DECLINE'\|'CANCEL' }` | `{ invitation, session? }` | Only invitee accepts/declines; inviter cancels |
| `POST /:sessionId/join` | `{}` | `{ session, participant }` | Idempotent; transitions to `ACTIVE` when both ready |
| `POST /:sessionId/leave` | `{}` | `{ session }` | Terminates live session (`ABANDONED`) or records withdrawal |
| `GET /:sessionId` | — | `{ session, publicState, privateState }` | `privateState` projected strictly for `req.auth.userId` |
| `POST /:sessionId/make-move` | `{ actionId: uuid, expectedSeq: int, moveData }` | `{ session, seq, state }` | Deduplicates `actionId`; rejects stale `expectedSeq` (`409`) |
| `POST /:sessionId/answer` | `{ actionId: uuid, expectedSeq: int, answer }` | `{ session, seq, accepted }` | Server validates answer without leaking key |
| `POST /:sessionId/rematch` | `{ accept: boolean }` | `{ rematchStatus, newSession? }` | Creates new `WAITING` session at score `0` only on mutual accept |

### Per-Game `moveData` / `answer` Schemas (`make-move` & `answer`)
- **`G63` Neon Air Hockey:** `{ type: 'PADDLE_UPDATE', yNorm: number(0..1), seqTs: number }` (client controls own paddle only; **server simulates puck physics, detects goal-line crossings, and scores first to 5**).
- **`G64` Co-op Tower Stack:** `{ type: 'DROP_BLOCK', dropX: number, clientTick: number }` (server computes overlap/overhang & turn handoff).
- **`G65` Reaction Duel:** `{ type: 'TAP', tappedAtMs: number }` (server compares against hidden-delay `GO` cue; early tap loses round, repeat taps ignored, indistinguishable tie replayed, missed signal voids round).
- **`G66` Speed Draw & Guess:** Artist `{ type: 'STROKE_BATCH', strokes: Stroke[] }` (<=32KB); Guesser `{ type: 'GUESS', text: string(1..60) }` (secret word never in guesser payload).
- **`G67` Pass-the-Canvas:** `{ type: 'SUBMIT_TOP' | 'SUBMIT_BOTTOM' | 'SAVE_DECISION', strokes?, neckMarks?: [Point, Point], saveToChat?: boolean }` (top hidden until reveal; save only on mutual `true`).
- **`G68` Four in a Row:** `{ type: 'DROP_PIECE', col: 0..6 } | { type: 'USE_POWER', power: 'REMOVE'|'BLOCK_COL', col: 0..6, row?: 0..5 }` (1 power/match, consumes turn).
- **`G69` Hidden Treasure Grid:** `{ type: 'LOCK_BOARD', cups: [Cell, Cell, Cell] } | { type: 'GUESS_CELL', row: int, col: int }` (rejects repeat guess without losing turn).
- **`G70` Liar's Dice:** `{ type: 'RAISE_BID', count: 1..6, face: 1..6 } | { type: 'CHALLENGE' }` (`RAISE_BID` keeps dice private; only `CHALLENGE` reveals cups).
- **`G71` Beat Battle:** `{ type: 'AUDIO_READY' } | { type: 'SELECT_TITLE', titleIndex: 0..3, playbackElapsedMs: number }` (replay tie/both-wrong; never post clip to chat).
- **`G72` Escape the Room:** Lock Operator only: `{ type: 'TRY_CODE', code: string(1..16) }` (Clue finder returns `403 ROLE_FORBIDDEN`).
- **`G22` Dream Date Builder:** `{ type: 'VOTE_OPTIONS', activity, budget, timeSlot } | { type: 'CONFIRM_PLAN' }`.
- **`G28` Treasure Hunt:** `{ type: 'SET_AREA', lat, lng, radiusM(<=3000) } | { type: 'CHECKPOINT_SCAN', checkpointToken }`.
- **`G43` Second Spark (`2.114–2.116`):** `{ type: 'SELECT_SPARK', choice: 'YES' | 'MAYBE' | 'NO' } | { type: 'WITHDRAW' }` (`SELECT_SPARK` stores private choice in `user:<id>` scope; `WITHDRAW` transitions to `WITHDRAWN` privately without notifying or exposing choice to peer; **only mutual `YES`** reveals `MUTUAL_YES` + `planAgain`, while non-mutual `Maybe`/`No` closes as `CLOSED_NO_REVEAL` with zero choice disclosure).

---

## 3. Quests & Moderation REST Contracts (`/api/v1/quests`)
- `GET /` (`?category=DAILY|WEEKLY|MONTHLY|ACHIEVEMENT`), `GET /:id`, `POST /` (create quest).
- `POST /:id/approve`: `{ section: 'AREA' | 'CLUES', approved: boolean }` — enforces **mutual approval** from both match participants (`2.022` Area agreement & `2.024` Clue review) before quest becomes `ACTIVE`.
- `POST /:id/review` (`{ decision: 'APPROVED' | 'REJECTED', reason? }`): Moderates user-created clues (`2.024` / `2.031` unsafe clue check).
- `POST /:id/checkpoint/:checkpointIndex`: `{ verificationMethod: 'QR' | 'GEO' | 'ACCESSIBLE_CONFIRM', qrToken?: string, lat?: number, lng?: number }` — validates signed QR token, 3 km public-area bounds, or accessible alternative confirmation (`2.026`); idempotent per `(userId, questId, checkpointIndex)`.
- `POST /:id/meeting-point` (`2.027` Final meeting point): `{ placeName: string, lat: number, lng: number, meetingTime?: string, approved: boolean }` — enforces active match, no block, public venue within `3 km`, and **mutual approval from both participants** before locking final meeting point; declining/withdrawing returns cleanly to chat without exposing private coordinates.

---

## 4. AI REST Contracts (`/api/v1/ai`)
- `POST /consent`: `{ optedIn: boolean, syncPreferences?: string[] }` → Sets `OPTED_IN` / `OPTED_OUT`.
- `POST /generate`: `{ featureType, prompt(<=500) }` → Requires `OPTED_IN`, 20 req/day/user limit, PII redaction, Redis cache.
- `GET /interactions` & `GET /interactions/:interactionId` → User-scoped history (30-day TTL).
- `DELETE /memory` → Immediately purges AI twin memory & interactions (`2.008`).

---

## 5. Sandbox Billing REST Contracts (`/api/v1/billing`) — R2 Sandbox Only
- `POST /transactions`: `{ transactionType: 'CREDIT'|'DEBIT'|'REFUND', amount, currency, sandboxToken, sandboxExpiresAt? }` → `403 SANDBOX_ONLY` in prod.
- `POST /transactions/:id/cancel` → Transitions `PENDING` → `CANCELLED`.
- `POST /transactions/:id/refund` → Transitions `COMPLETED` → `REFUNDED` and revokes sandbox entitlement.
- `GET /entitlement` (`2.035`) → Returns `{ active: boolean, status: 'ACTIVE'|'EXPIRED'|'REFUNDED'|'NONE', sandboxExpiresAt? }`; if `now >= sandboxExpiresAt`, transitions entitlement to `EXPIRED` and returns `active: false`.
- `POST /restore` (`2.035`) → Re-syncs active sandbox entitlement; returns `409 ENTITLEMENT_EXPIRED` if `now >= sandboxExpiresAt`, or `403 SANDBOX_ONLY` in production.

---

## 6. Socket.IO Contracts & Acknowledgements

- **Client → Server** (all support `ack({ ok, ... } | { ok: false, error, snapshot? })` for retry safety):
  - `game:join` `{ sessionId }` | `game:ready` `{ sessionId, ready: true }` | `game:move` `{ sessionId, actionId, expectedSeq, moveData }` | `game:sync` `{ sessionId }`
- **Server → Client**:
  - `game:invite` / `game:invite_updated` → `user:<id>`
  - `game:state_sync` → `user:<id>` (per-user masked `privateState` only)
  - `game:paused` `{ sessionId, disconnectedUserId, graceEndsAt }` → `game:<sessionId>` (live games only)
  - `game:ended` `{ sessionId, reason, winnerId?, finalSummary }` → `game:<sessionId>`
