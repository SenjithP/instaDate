# MeetNow Release 1 — P1-R3 Date Planning, Canonical Consolidation & Migration Validation (`27_P1R3_DATE_PLANNING_DATABASE_VALIDATION.md`)

**Branch:** `codex/r1-backend-consolidation`
**Authorized Scope:** Phase 1 Remediation P1-R3 (`1.12`, `1.15`, `1.18`)
**Verdict:** `P1_R3_COMPLETE — 3/3 VERIFIED`

## 1. Requirement `1.12` — Date-Planning Safeguards
- **Authoritative Versioned Approval:**
  - `meetupsService.confirm()` (`backend/src/modules/meetups/meetups.service.ts`) requires `input.version` when an active proposal already exists (`VERSION_REQUIRED`), rejects stale/future versions (`STALE_APPROVAL`), and executes an atomic `findOneAndUpdate` on `{ _id, version, status }` in `meetupsRepository.upsertConfirmation()` (`meetups.repository.ts`).
  - Venue revisions increment `version` and reset stale approvals; mutual approval transitions strictly to `CONFIRMED` without auto-starting Date Mode.
- **Fabricated Venue Removal:**
  - Removed `buildFallbackVenues()` from `meetups.service.ts`; `GooglePlacesService` throws `VENUES_UNAVAILABLE` when `GOOGLE_PLACES_API_KEY` is missing or the provider fails, returns `[]` on empty provider responses, and filters out items missing valid coordinates.
  - `setPlacesServiceForTests()` / `resetPlacesServiceForTests()` are isolated for synthetic test fixtures only.
- **Frontend Integration (`frontend/src/app/meet-now/[matchId].tsx`, `proximityApi.ts`):**
  - Added `'CONFIRMED'` and `version` to `MeetupRecord`, added `GET /api/v1/meetup/match/:matchId`, replaced Bengaluru placeholder `midpoint` with `null`, added truthful unavailable/retry UI, replaced `"Confirmed"` on pending proposals with `"Proposal Pending"`, and wired an explicit `"Start Date Mode"` CTA (`proximityApi.startDateMode(meetup.id)`) for `CONFIRMED` plans.

## 2. Requirement `1.15` — Complete Canonical Database Consolidation
- **Six Canonical Models Audited & Verified:**
  1. `DatePlan` (`dateplans`): `datePlan.model.ts`, `datePlan.repository.ts`, `dates.service.ts`, `meetups.service.ts`
  2. `DateModeSession` (`datemodesessions`): `dateModeSession.model.ts`, `dateModeSession.repository.ts`, `meetups.service.ts`
  3. `TrustedContact` (`trustedcontacts`): `trustedContact.model.ts`, `trustedContact.repository.ts`, `safety.service.ts`
  4. `SafetyReport` (`safetyreports`): `safetyReport.model.ts`, `safetyReport.repository.ts`, `safety.service.ts`
  5. `Block` (`blocks`): `block.model.ts`, `block.repository.ts`, `safety.service.ts`
  6. `VerificationRecord` (`verificationrecords`): `verificationRecord.model.ts`, `verificationRecord.repository.ts`, `kyc.service.ts`
- **Fixes Applied:**
  - Synchronized `datesService.respondToInvite()` (`RESCHEDULE`, `ACCEPT`, `DECLINE`) using `datePlanRepository.findByLegacySource('dateinvites', dateId)` so `RESCHEDULE` updates the exact canonical `DatePlan` (`status: 'COUNTERED'`, `version + 1`, `scheduledFor`, reset stale approvals).
  - Removed inline `unique: true, sparse: true` duplication on `legacySourceId` in `verificationRecord.model.ts` and `datePlan.model.ts`, keeping explicit `schema.index({ legacySourceId: 1 }, { unique: true, sparse: true })` (0 Mongoose duplicate index warnings).

## 3. Requirement `1.18` — Migration Relationship Integrity & Recovery
- **Fix Applied (`backend/src/scripts/migrateR1Collections.ts`):**
  - Replaced `doc._id.toString()` placeholder `datePlanId` in `runR1Migration()` with deterministic canonical `DatePlan` resolution (`meetup.datePlanId` -> `dateInviteId`/`legacyInviteId` -> unique `(matchId, users)` candidate).
  - Ambiguous multi-plan matches are counted separately (`counts.dateModeSessions.ambiguous`) without fabricating links or orphan `DateModeSession`s.
  - Pre-existing broken `DateModeSession` records (`datePlanId` pointing to `meetup._id`) are deterministically repaired (`counts.dateModeSessions.repaired`).
- **Real `MongoMemoryServer` Results (`tests/p1r3MigrationRelationships.integration.test.ts`):**
  - Dry run: `datePlans.inserted = 1`, `dateModeSessions.inserted = 1`, `0` persisted documents.
  - First run: `Canonical DatePlans = 1`, `Canonical DateModeSessions = 1`, `Referenced DatePlan exists = true`.
  - Second run: `inserted = 0`, `repaired = 0`.
  - Repair run after simulating broken `datePlanId = meetupId`: `repaired = 1`, `DateModeSession.datePlanId` restored to canonical `DatePlan._id`.
  - Ambiguous 2-plan match: `ambiguous = 1`, `0` orphan sessions created.
