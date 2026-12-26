# Release 2 — Multiplayer Architecture

Aligned with `PD-R2-001`..`PD-R2-007` and `22_GAME_RULES_AND_EDGE_CASES.md`.

## 1. Authoritative Server & Session Modes
- **Live Real-Time Mode** (`G63`, `G64`, `G65`, `G66`, `G68`, `G70`, `G71`, `G72`): Socket.IO (`backend/src/realtime/socket.ts`) with Redis adapter + REST fallback. Invite TTL = **120 seconds** (`PD-R2-002`). Disconnect triggers `ACTIVE` → `PAUSED` with **30-second grace window** (`PD-R2-003`).
- **Asynchronous / Hybrid Mode** (`G67`, `G69`, `G22`, `G28`, `G43`): Invite TTL = **15 minutes** (`PD-R2-002`). Disconnect does **not** auto-abandon (`PD-R2-003`); session remains `ACTIVE` across app restarts/chat returns until completed, explicitly exited, or **24-hour** inactivity expiry.

## 2. Room Topology & Private-State Projection
- `user:<userId>`: Receives private per-player state ONLY (secret word in `G66`, private dice in `G70`, private cups in `G69`, clue-finder scene vs. lock-operator keypad in `G72`, private `Yes/Maybe/No` in `G43`, half-canvas draft in `G67`).
- `game:<sessionId>` / `match:<matchId>`: Receives public shared board, round, timer, and confirmed scores only.
- **Unmatch / Block Guard:** Every REST/socket action verifies active match & zero block; `evictUsersFromMatchRoom` immediately terminates active sessions on block/unmatch.

## 3. Synchronization, Idempotency & Rematch
- Every client move/action sends `{ sessionId, actionId, expectedSeq, payload }`.
- Server deduplicates `actionId` in Redis/DB and rejects stale `expectedSeq` with `409 STALE_STATE` + current `game:state_sync` snapshot.
- Rematch (`2.132`, `2.135`, `2.150`, `2.153`) creates a **fresh** `GameSession` at round 1 / score 0 **only after both players accept**.

## 3. Fairness & Anti-Cheat
- `G65 Reaction Duel`: Server issues green cue + `GO` text at a randomized hidden delay and compares elapsed time from the actual cue; early tap before `GO` loses the round, repeat taps are ignored, indistinguishable ties are replayed, and missed/uncomparable signals void the round (0 points).
- `G63 Neon Air Hockey` / `G64 Co-op Tower Stack`: Server is authoritative for puck physics, goal detection (first to 5), paddle bounds, and tower block overlap/collapse.
