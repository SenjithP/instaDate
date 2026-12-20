# MeetNow Release 1 — P1-R1 Validation Report (`25_P1R1_ELIGIBILITY_LOCATION_INTEREST_VALIDATION.md`)

**Branch:** `codex/r1-backend-consolidation`
**Authorized Scope:** Requirements `1.4`, `1.5`, and `1.6` (including Targeted Final Closure `3/3`)
**Verdict:** `P1_R1_TARGETED_CLOSURE_COMPLETE — 3/3 VERIFIED`

## 1. Requirements & User Stories Covered
- **1.4 (`1.020`–`1.023`, `1.028`–`1.038`, `PD-005`):** Authoritative location freshness, permission revocation enforcement, and coordinate validation.
- **1.5 (`1.034`–`1.036`):** Pending interest 15-minute TTL, multi-interest withdrawal (including while discovery is off), simultaneous reciprocal concurrency, active-match retry prevention, and swapped/cyclic historical `pairKey` index compatibility.
- **1.6 (`1.009`–`1.019`, `1.023`, `1.033`–`1.036`):** Independent eligibility enforcement, explicit frontend community-rules onboarding flow, and completed-account recovery preserving existing chat, safety, and account access.

## 2. Targeted Final Closure — 3 Residual Edge Cases Resolved
1. **Fix 1 — Swapped & Cyclic Historical `pairKey` Migration (`1.5`):**
   - *Root Cause:* Direct canonical `$set` on surviving `PENDING` keepers failed with `E11000` when two or more surviving records held swapped (`"k:l"` <-> `"m:n"`) or cyclic existing `pairKey` values.
   - *Fix:* Added Phase 1.5 (`$unset: { pairKey: 1 }`) in `migrateHistoricalInterests()` (`backend/src/scripts/migrateR1Collections.ts`) to vacate invalid existing `pairKey` values from `pairKey_1` before Phase 2 assigns canonical keys.
2. **Fix 2 — Preserve Existing Authorized Chat & Account Access (`1.6`):**
   - *Root Cause:* `TabsLayout` (`frontend/src/app/(tabs)/_layout.tsx`) redirected all users missing `communityRulesAcceptedAt` to `/community-rules`, blocking `Chats` and `Profile`.
   - *Fix:* Removed the blanket tab redirect; scoped enforcement to `resolveDiscoveryActionGate` / `canAccessExistingAccountTab` (`communityRulesFlow.ts`), `HomeControlCentreScreen.tsx`, and `ProximityRadarScreen.tsx` while keeping `Chats`, `Profile`, and `Safety Center` accessible.
3. **Fix 3 — Withdraw Pending Interests While Discovery Is Off (`1.5`):**
   - *Root Cause:* `ProximityRadarScreen.tsx` only fetched and rendered pending interests when `isDiscoveryOn` was true.
   - *Fix:* Decoupled `refreshPendingInterests()` and `renderPendingSection()` from `isDiscoveryOn`, added `activeUserIdRef` stale-response protection, and ensured withdrawal when discovery is off never calls `getNearby()`, GPS updates, or discovery activation.

## 3. Verification Commands & Results
- `npm.cmd run typecheck` (backend): **0 errors**.
- `.\node_modules\.bin\tsx.cmd --test tests/p1r1*.test.ts` (focused P1-R1, natural exit): **22/22 passed across 7 suites** (`12.56s`).
- `npm.cmd test` (`AUTH_MOCK_MODE=true`, full backend suite, natural exit): **111/111 passed across 33 suites** (`13.94s`, 0 skipped).
- `.\node_modules\.bin\tsc.cmd --noEmit` (frontend): **0 errors**.
