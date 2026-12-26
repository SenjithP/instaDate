# Release 2 — API and Socket.IO Contracts

All routes are mounted under `/api/v1` in `backend/src/routes/index.ts:57–60` and require `authGuard` (valid JWT + active, non-underage-blocked user).

---

## 1. Error Envelope & Standard Status Codes

All REST errors return `{ success: false, error: { code, message } }`:
- `400 VALIDATION_ERROR`: Zod schema validation failure.
- `403 FORBIDDEN` / `MATCH_REQUIRED` / `USER_BLOCKED` / `CONSENT_REQUIRED` / `SANDBOX_ONLY`: Permission, block, consent, or sandbox violation.
- `404 NOT_FOUND`: Unknown session/invitation/quest/interaction.
- `409 CONFLICT` / `STALE_STATE` / `INVITE_EXPIRED` / `SESSION_COMPLETED`: Invalid state transition or duplicate/stale action.
- `429 RATE_LIMITED`: Exceeded AI daily cap or request rate limit.

---

## 2. REST Contracts

### A. Games & Experiences (`/api/v1/games`)
| Method & Path | Request Schema | Response (`200`/`201`) | Idempotency & Visibility |
|---|---|---|---|
| `POST /` | `{ gameId: 'G63'..'G72'\|'G22'\|'G28'\|'G43', matchId, maxRounds? }` | `{ session }` | Verifies active match + no block; rejects hardcoded `'game-module'` |
| `POST /invitations` | `{ gameId, matchId }` | `{ invitation }` | TTL: 120s (live) / 15m (async); emits `game:invite` to `user:<inviteeId>` |
| `POST /invitations/:id/respond` | `{ action: 'ACCEPT'\|'DECLINE'\|'CANCEL' }` | `{ invitation, session? }` | Only invitee accepts/declines; inviter cancels |
| `POST /:sessionId/join` | `{}` | `{ session, participant }` | Idempotent if already joined; transitions to `ACTIVE` when both ready |
| `POST /:sessionId/leave` | `{}` | `{ session }` | Transitions live session to `ABANDONED` (or records withdrawal) |
| `GET /:sessionId` | — | `{ session, publicState, privateState }` | `privateState` projected strictly for `req.auth.userId` |
| `POST /:sessionId/make-move` | `{ actionId: uuid, expectedSeq: int, moveData: object }` | `{ session, seq, state }` | Deduplicates `actionId`; rejects stale `expectedSeq` with `409` |
| `POST /:sessionId/answer` | `{ actionId: uuid, expectedSeq: int, answer: string\|object }` | `{ session, seq, accepted }` | Server validates answer without leaking key |

### B. AI (`/api/v1/ai`)
| Method & Path | Request Schema | Response | Privacy & Rate Limit |
|---|---|---|---|
| `POST /consent` | `{ optedIn: boolean, syncPreferences?: string[] }` | `{ consent }` | Required (`OPTED_IN`) before `/generate` |
| `POST /generate` | `{ featureType: 'ICEBREAKER'\|'VIBE_CHECK'\|'DATING_COACH'\|'DEEP_DIVE', prompt: string(<=500) }` | `{ interaction }` | Enforces 20 req/day/user, PII redaction, Redis cache |
| `GET /interactions` | — | `{ interactions[] }` | Scoped to `req.auth.userId` |
| `DELETE /memory` | — | `{ deletedCount }` | Immediately purges AI twin memory & interactions (`2.008`) |

### C. Sandbox Billing (`/api/v1/billing`) — R2 Sandbox Only
- `POST /transactions`: `{ transactionType: 'CREDIT'|'DEBIT'|'REFUND', amount, currency, sandboxToken }` → Hard-blocked (`403 SANDBOX_ONLY`) if `NODE_ENV === 'production'` without explicit sandbox flag; zero real payment gateways.

### D. Quests (`/api/v1/quests`)
- `GET /` (`?category=DAILY|WEEKLY|MONTHLY|ACHIEVEMENT`), `GET /:id`, `POST /`, `POST /:id/checkpoint/:checkpointIndex` (idempotent per user + checkpoint).

---

## 3. Socket.IO Contracts & Acknowledgements

- **Client → Server** (all support Socket.IO `ack(err, data)` callback for retry safety):
  - `game:join` `{ sessionId }` → ack `{ ok, snapshot }`
  - `game:ready` `{ sessionId, ready: true }` → ack `{ ok, status }`
  - `game:move` `{ sessionId, actionId, expectedSeq, moveData }` → ack `{ ok, seq }` or `{ error: 'STALE_STATE', snapshot }`
  - `game:sync` `{ sessionId }` → ack `{ ok, snapshot }` (used on reconnect)
- **Server → Client**:
  - `game:invite` / `game:invite_updated` → `user:<id>`
  - `game:state_sync` → `user:<id>` (never broadcasts private opponent dice/cups/word/clues to `match:` room)
  - `game:paused` `{ sessionId, disconnectedUserId, graceEndsAt }` → `game:<sessionId>`
  - `game:ended` `{ sessionId, reason, winnerId?, finalSummary }` → `game:<sessionId>`
