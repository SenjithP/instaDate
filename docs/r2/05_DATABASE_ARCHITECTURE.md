# Release 2 — Database Architecture

**Database:** MongoDB (Mongoose ODM) + Redis (ephemeral state / rate limits / Socket.IO adapter)  
**Production Rule:** `autoCreate: false` / `autoIndex: false` in production; all indexes synchronized via `backend/src/scripts/syncIndexes.ts`.

---

## 1. Inherited Release 1 Collections (Read/Reuse Only)

- `users`, `matches`, `messages`, `dates`, `dateplans`, `discoverysessions`, `livelocations`, `interests`, `sosevents`, `sosdispatchreceipts`, `verificationrecords`, `reports`, `blocks`, `supporttickets`, `refreshtokens`, `pendingoperations`

R2 must **never** break or alter R1 unique/TTL indexes or safety/deletion atomicity.

---

## 2. Release 2 Collections & Models

| Collection | Model File | Key Fields | Indexes & TTL | Privacy / Retention |
|---|---|---|---|---|
| `games` | `backend/src/modules/games/game.model.ts` | `gameId` (`G63`–`G72`, `G22`, `G28`, `G43`), `title`, `category`, `minParticipants`, `maxParticipants`, `estimatedDurationMinutes`, `isActive`, `config` | `gameId` (unique), `isActive` | Static catalog; no PII |
| `gameinvitations` | `backend/src/modules/games/gameInvitation.model.ts` | `gameId`, `matchId`, `inviterId`, `inviteeId`, `status` (`PENDING\|ACCEPTED\|DECLINED\|CANCELLED\|EXPIRED`), `expiresAt` | `matchId + status`, `expiresAt` | Auto-expire pending invites (TTL/cleanup) |
| `gamesessions` | `backend/src/modules/games/gameSession.model.ts` | `gameId`, `matchId`, `hostId`, `status` (`WAITING\|ACTIVE\|PAUSED\|COMPLETED\|ABANDONED`), `currentRound`, `maxRounds`, `stateData`, `startedAt`, `endedAt`, `expiresAt` | `matchId + status`, `hostId + status`, `expiresAt` | Private answers stripped on public/summary views; TTL 24h after expiry |
| `gameparticipants` | `backend/src/modules/games/gameParticipant.model.ts` | `sessionId`, `userId`, `status`, `score`, `ready`, `lastSeenAt` | `sessionId + userId` (unique) | Deleted on account deletion |
| `aiinteractions` | `backend/src/modules/ai/ai.model.ts` | `userId`, `featureType` (`ICEBREAKER\|VIBE_CHECK\|DATING_COACH\|DEEP_DIVE`), `prompt`, `response`, `provider`, `tokensUsed`, `costUsd`, `status` | `userId + createdAt (-1)`; **30-day TTL** (`createdAt`, `expireAfterSeconds: 2592000`) | Opt-in consent (`2.005`); 30-day auto-expiry (`PD-R2-005`); instant delete (`2.008`); cascade purge on account deletion |
| `quests` | `backend/src/modules/quests/quests.model.ts` | `title`, `description`, `category`, `rewardType`, `rewardAmount`, `checkpoints[]`, `expiresAt`, `isActive` | `category + isActive` | Per-user progress stored separately in Phase 1+ |
| `billingtransactions` | `backend/src/modules/billing/billing.model.ts` | `userId`, `transactionType`, `amount`, `currency`, `status`, `externalId`, `metadata` | `userId + createdAt (-1)` | **Sandbox-only in R2**; no real charges/PII payment methods |

---

## 3. Required Phase 1 Schema & Migration Fixes

1. Remove in-memory `Map` fallbacks in production for `ai.repository.ts:6` and `billing.repository.ts:5` (fail closed when DB is required).
2. Add per-user `QuestProgress` and `AiTwinProfile` / `AiConsent` models with explicit user-delete and account-deletion cascade.
3. Add all R2 models to `backend/src/scripts/syncIndexes.ts` before R2 deployment.
4. Enforce `matchId` ownership and block/unmatch checks on every game/experience write.
