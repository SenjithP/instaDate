# Release 2 — Component and Module Inventory

**Goal:** Reuse all existing Release 1 modules (`auth`, `users`, `profile`, `matches`, `chat`, `dates`, `safety`, `sos`, `settings`, `realtime/socket`) and never duplicate authentication, blocking, safety, or messaging logic.

---

## 1. Inherited Release 1 Backend Modules (Reuse)

| Module | Path | R2 Reuse |
|---|---|---|
| Auth & Sessions | `backend/src/modules/auth/` | JWT access/refresh, `authGuard`, session revocation |
| Users & Eligibility | `backend/src/modules/users/` | `userRepository`, `isActive`, `isUnderageBlocked`, `isPhotoVerified` |
| Matches & Blocks | `backend/src/modules/matches/`, `safety/` | Verify active match & zero block before game/experience/AI-sync |
| Chat & Notifications | `backend/src/modules/chat/` | Fallback to normal chat (`2.003`, `2.031`), invite messages, push |
| Dates & Meetups | `backend/src/modules/dates/`, `meetups/` | Convert `G22 Dream Date Builder` / `G43 Second Spark` into R1 date plans |
| Safety & SOS | `backend/src/modules/safety/`, `sos/` | Report/block/SOS accessible from every R2 hub & game screen |
| Realtime Socket | `backend/src/realtime/socket.ts` | `emitToMatch`, `emitToUser`, Redis adapter, room auth |

## 2. Initial Release 2 Backend Modules (Audit Status)

| Module | Path | Files | Phase 0 Status |
|---|---|---:|---|
| Games | `backend/src/modules/games/` | 10 | Partial scaffold; fix hardcoded `gameId` (`games.service.ts:20`), add 10 game engines |
| AI | `backend/src/modules/ai/` | 7 | Partial scaffold; replace Anthropic default (`ai.controller.ts:9`), add consent & twin memory |
| Billing (Sandbox) | `backend/src/modules/billing/` | 6 | Partial scaffold; isolate sandbox-only, remove prod in-memory fallback (`billing.repository.ts:5`) |
| Quests | `backend/src/modules/quests/` | 6 | Partial scaffold; add per-user quest progress & R2 quest catalog |

## 3. Inherited Release 1 Frontend Components (Reuse)

- **Navigation & Guards:** `frontend/src/app/_layout.tsx`, `frontend/src/context/AuthContext.tsx`, `frontend/src/context/DiscoveryContext.tsx`
- **UI Primitives:** `PrimaryGradientButton`, `SurfaceCard`, `AnimatedPressable`, `MediaPromptsBackground`, `ProfileBackground`
- **Networking & Realtime:** `frontend/src/services/apiClient.ts`, `frontend/src/services/socketClient.ts` (or chat socket hook)
- **Safety:** `safety-center.tsx`, `report-block.tsx`, `help-center.tsx`

See `docs/r2/07_FILE_LEVEL_INVENTORY.csv` for all **400** source files (`187` backend + `213` frontend).
