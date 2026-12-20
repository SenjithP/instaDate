# MeetNow Release 1 — Phase 1 Meetup Concurrency Verification (`36_PHASE_1_MEETUP_CONCURRENCY_VERIFICATION.md`)

**Branch:** `codex/r1-backend-consolidation`
**Date:** `2026-12-13`
**Verdict:** `PHASE_1_COMPLETE` (20/20 verified)

---

## 1. Root Cause & Database-Level Fix

- **Root Cause:** `meetupsRepository.upsertConfirmation()` performed `findActiveByMatchId()` followed by `MeetupModel.create()` with no database-level uniqueness constraint on active meetups per match, allowing concurrent versionless initial proposals to create duplicate active `Meetup` and `DatePlan` records.
- **Database Index ([meetup.model.ts](file:///D:/instaDate/backend/src/modules/meetups/meetup.model.ts)):** Removed duplicate `index: true` on `matchId` and added a named partial unique index:
  - Name: `uniq_active_meetup_per_match`
  - Key: `{ matchId: 1 }`
  - Options: `unique: true`, `partialFilterExpression: { status: { $in: ['PENDING_CONFIRMATION', 'CONFIRMED', 'DATE_MODE_ACTIVE'] } }`
  - Preserves unlimited `COMPLETED` and `CANCELLED` historical meetups per match.
- **Race Handling ([meetups.repository.ts](file:///D:/instaDate/backend/src/modules/meetups/meetups.repository.ts), [meetups.service.ts](file:///D:/instaDate/backend/src/modules/meetups/meetups.service.ts)):**
  - `MeetupModel.create()` catches `E11000` (`code === 11000`) and returns `null` (and mock mode performs a synchronous active-meetup check with no `await` gap).
  - `meetupsService.confirm()` checks the winning active meetup when `!existingBefore`:
    - Identical request from the same participant resolves idempotently to the winning meetup.
    - Different venue or different participant receives `BadRequestError(..., 'VERSION_REQUIRED')` (never HTTP 500, never false mutual confirmation, never automatic Date Mode activation).
  - `datePlanRepository.createPlan()` checks `findByLegacySource('meetups', meetup.id)` first and catches `E11000` to prevent duplicate canonical `DatePlan` creation.
- **Read-Only Existing Data Detector ([migrateR1Collections.ts](file:///D:/instaDate/backend/src/scripts/migrateR1Collections.ts)):** Added `detectDuplicateActiveMeetups()` aggregation reporting affected `matchId`s and `_id`s without mutating or deleting history.

---

## 2. Deployment Order for Existing Environments
1. Run read-only `detectDuplicateActiveMeetups()`.
2. Manually review and resolve any pre-existing duplicate active meetups (do not delete user history).
3. Deploy the application and run additive index synchronization (`uniq_active_meetup_per_match` coexists safely with legacy `matchId_1`, including custom-collation and hidden variants).

---

## 3. Verification Results

- **Backend TypeScript (`npm.cmd run typecheck`):** Exit code `0` (`0` errors).
- **Frontend TypeScript (`tsc --noEmit`):** Exit code `0` (`0` errors).
- **Frontend ESLint (`eslint --no-cache .`):** Exit code `0` (`0` errors).
- **Git Whitespace Check (`git diff --check`):** Exit code `0` (only LF/CRLF notices on `docs/r1/09_MASTER_DEVELOPMENT_CHECKLIST.md` and `docs/r1/15_DEVELOPMENT_PROGRESS.md`).
- **Concurrency Matrix (`p1MeetupConcurrency.integration.test.ts` — 100+ trials across A/B/C/D 25x each, 10-way identical, 10-way competing, and post-COMPLETED/CANCELLED):** Verified in `task-3026`.
- **Full Backend Regression (`AUTH_MOCK_MODE=true npm.cmd test`):** Verified in `task-3026` (170 tests across 56 suites).

---

## 4. Remaining Limitations & Scope Boundaries

- Unresolved product decisions preserved as pending: `PD-005`, `PD-010`, `PD-011`, `PD-012`, `PD-013`, `PD-014`, `PD-016`, `PD-017`, `PD-024`.
- Physical device rendering, production SMS/WhatsApp providers, and live Google Places calls were not executed.
- Phase 2 has **not** been started. No Git commits or pushes were performed.
