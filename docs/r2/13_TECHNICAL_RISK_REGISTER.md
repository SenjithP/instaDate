# Release 2 — Technical & Security Risk Register

| ID | Risk | Severity | Affected Area | Mitigation |
|---|---|---|---|---|
| R2-RISK-01 | Client-side score/move tampering in multiplayer games | 🔴 High | `games/` | Server-authoritative state validation, turn/sequence checks, server-computed scores (`Reaction Duel`, `Four in a Row`, etc.) |
| R2-RISK-02 | Private answers/cards leaked in `Liar's Dice`, `Secret` prompts, or `Escape the Room` | 🔴 High | `games.service.ts`, Socket.IO | Per-user projected payloads; never broadcast hidden opponent state to `match:` room |
| R2-RISK-03 | AI prompt injection or runaway token cost | 🔴 High | `ai.service.ts` | Input length limits, system-prompt isolation, per-user daily rate limits, response caching, cost cap |
| R2-RISK-04 | AI twin data retained after opt-out or account deletion | 🔴 High | `ai.model.ts`, `settings.service.ts` | Cascade delete in account deletion + instant purge endpoint (`2.008`) |
| R2-RISK-05 | Real money or production charge triggered via `billing/` | 🔴 High | `billing/` | Hard-block non-sandbox transactions in production (`403 SANDBOX_ONLY`) |
| R2-RISK-06 | Unmatched/blocked user continues playing or receives game events | 🔴 High | `games/`, `socket.ts` | Check active match & block status on every action; `evictUsersFromMatchRoom` on block/unmatch |
| R2-RISK-07 | In-memory `Map` fallback used in production (`ai.repository.ts:6`, `billing.repository.ts:5`) | 🟠 Medium | `ai/`, `billing/` | Throw startup/runtime error if `NODE_ENV=production` and DB is unavailable |
| R2-RISK-08 | Hardcoded `gameId: 'game-module'` corrupts analytics/sessions | 🟠 Medium | `games.service.ts:20` | Validate `gameId` against `G63–G72`, `G22`, `G28`, `G43` in Phase 1 |
