# MeetNow Release 1 — Master Development Checklist (`09_MASTER_DEVELOPMENT_CHECKLIST.md`)

**Document ID:** `09_MASTER_DEVELOPMENT_CHECKLIST`  
**Status:** Phase 0 Complete | Phase 1 Complete (`20/20` Safeguards Verified) | Phases 2–20 Pending Authorization
**Rule:** Never check off a task without verified implementation and test evidence.

---

## Phase 0 — Project Preparation and Architecture Planning
- **Objective:** Inspect baseline, review R1 PDFs, document architecture, create backup & Git branch/tag.
- **Checklist:**
  - [x] `0.1` Inspect repository and development baseline (`00_PROJECT_BASELINE.md`).
  - [x] `0.2` Review both finalized Release 1 documents (`01_RELEASE_1_REQUIREMENTS.md`).
  - [x] `0.3` Identify and document all discrepancies (`02_GAP_ANALYSIS.md`).
  - [x] `0.4` Create and verify safe local backup (`03_BACKUP_AND_RECOVERY.md`).
  - [x] `0.5` Create baseline tag `meetnow-r1-pre-development` and branch `codex/release-1-development` (`04_GIT_STRATEGY.md`).
  - [x] `0.6` Finalize proposed database architecture (`05_DATABASE_ARCHITECTURE.md`).
  - [x] `0.7` Define all 34 state transitions (`06_STATE_TRANSITIONS.md`).
  - [x] `0.8` Identify reusable and obsolete functionality (`07_COMPONENT_AND_MODULE_INVENTORY.md`).
  - [x] `0.9` Establish 95-story traceability matrix (`08_REQUIREMENTS_TRACEABILITY_MATRIX.md`, `.csv`).
  - [x] `0.10` Establish development roadmap (`09_MASTER_DEVELOPMENT_CHECKLIST.md`).
  - [x] `0.11` Establish QA and acceptance-testing standards (`10_QA_TEST_STRATEGY.md`, `11_ACCEPTANCE_TEST_CASES.md`).
  - [x] `0.12` Perform Phase 0 completion verification (`16_PHASE_0_COMPLETION_REPORT.md`).
- **Exit Criteria / Approval Checkpoint:** User reviews Phase 0 report & approves Phase 1 start.

### Phase 0.1 — Final Documentation Corrections, Validation & Sign-Off
- [x] `0.1.1` Verify existing baseline, Git state, backup, and tracked sensitive files.
- [x] `0.1.2` Correct user-story alignment classifications (`3` aligned, `36` partial, `32` drifted, `24` missing) and `1.004` change-contact note.
- [x] `0.1.3` Repair and expand `08_REQUIREMENTS_TRACEABILITY_MATRIX.csv` (95 unique rows, 35 cols, zero CSV errors).
- [x] `0.1.4` Expand `05_DATABASE_ARCHITECTURE.md` (unapproved assumptions, entity perms, detailed migration/rollback).
- [x] `0.1.5` Expand all 34 state machines under `docs/r1/state-machines/` indexed by `06_STATE_TRANSITIONS.md`.
- [x] `0.1.6` Generate complete file-level inventory (`07_FILE_LEVEL_INVENTORY.csv`, 226 source & test files).
- [x] `0.1.7` Generate 95 individual primary acceptance test cases (`acceptance-tests/01..24_*.md`) + 48 boundary cases = 143 cases.
- [x] `0.1.8` Reconcile product decisions (`PD-001`–`PD-026`) & phase dependencies (unblock Phase 1).
- [x] `0.1.9` Expand Phase 1 P0 safeguards and Phase 0–20 exit criteria.
- [x] `0.1.10` Standardize `D:\user_stories\` paths, checksums, and tracked-secrets notice.
- [x] `0.1.11` Run programmatic cross-document consistency validation (`17_PHASE_0_1_VALIDATION_REPORT.md`).
- [x] `0.1.12` Update `README.md`, `15_DEVELOPMENT_PROGRESS.md`, and `16_PHASE_0_COMPLETION_REPORT.md`.
- [x] `0.1.13` Create documentation-only Git checkpoint commit (`docs(r1): finalize phase 0 architecture, traceability and QA baseline`).

### Phase 0.2 — Final Quality Enforcement & Sign-Off
- [x] `0.2.1` Verify original baseline (`97a83be`), tag (`meetnow-r1-pre-development`), and clean source integrity.
- [x] `0.2.2` Re-evaluate remaining 3 `ALIGNED` stories (`1.009`, `1.014`, `1.054` -> `PARTIALLY_ALIGNED`); final totals `0 / 39 / 32 / 24 / 0 = 95`.
- [x] `0.2.3` Rewrite all 95 primary acceptance test cases with concrete story-specific step tables (`acceptance-tests/01..24_*.md`).
- [x] `0.2.4` Validate all 48 boundary cases and build `18_TEST_COVERAGE_MATRIX.csv` (143 unique rows).
- [x] `0.2.5` Complete all 226 file-level inventory records with real exports, imports, consumers & test refs (`07_FILE_LEVEL_INVENTORY.csv`).
- [x] `0.2.6` Complete all 34 state machines (`SM25`, `SM28`, `SM29`, `SM31`–`SM34` expanded) and generate `19_STATE_TRANSITION_MATRIX.csv` (135 transitions).
- [x] `0.2.7` Validate DB & state-machine consistency mapping in `05_DATABASE_ARCHITECTURE.md`.
- [x] `0.2.8` Expand Phase 1 P0 critical safeguards checklist (`1.1`–`1.20`).
- [x] `0.2.9` Verify Phases 2–20 dependencies, exclusions, and story ownership.
- [x] `0.2.10` Complete end-to-end traceability in `08_REQUIREMENTS_TRACEABILITY_MATRIX.csv`.
- [x] `0.2.11` Run semantic validation (`20_PHASE_0_2_SEMANTIC_VALIDATION.md`) — 0 generic placeholders remaining.
- [x] `0.2.12` Perform final consistency & quality review.
- [x] `0.2.13` Generate final sign-off report (`21_PHASE_0_FINAL_SIGNOFF.md`).
- [x] `0.2.14` Create final documentation-only Git checkpoint commit (`docs(r1): complete phase 0 acceptance cases, state machines and final traceability`).

---

## Phase 1 — Backend Architecture, Consolidation & Critical Safeguards
- **Objective:** Eliminate P0 safety/eligibility/geo/consent defects, consolidate duplicate backend domains, enforce 3 km unrounded cap, persistent matches, and baseline lint cleanup.
- **Stories:** Cross-cutting (`1.009`–`1.023`, `1.028`–`1.038`, `1.041`–`1.046`, `1.050`–`1.063`, `1.081`, `1.084`, `1.091`).
- **Hard Dependencies:** Phase 0.2 sign-off & explicit user approval.
- **Soft Dependencies (Do NOT block Phase 1):** `PD-005` (final GPS accuracy threshold), `PD-010` (final venue provider), `PD-017` (final unanswered check-in escalation policy), `PD-011` (final compass duration).
- **Checklist:**
  - [x] `1.1` **Safety / Check-ins (`TR-001`):** Remove `ALL_GOOD` auto-recording in `backend/src/jobs/proximityJobs.ts:81-85`; record `UNANSWERED` per participant.
  - [x] `1.2` **Matching / Persistence (`TR-006`):** Remove `runMatchFirstMessageExpirySweep` and `firstMessageExpiresAt` so existing matches persist remotely.
  - [x] `1.3` **Discovery / 3 km Cap (`TR-005`):** Enforce strict server-side `<= 3,000 m` unrounded comparison across Radar, Explore, incoming Likes, interest send, interest accept, and reciprocal matching; remove `MIN_RADAR_METERS=0` hardcode.
  - [x] `1.4` **Discovery / Location Guards:** Reject unavailable, invalid, or stale locations on discovery endpoints while keeping existing chats functional.
  - [x] `1.5` **Interests (`TR-011`):** Set pending interest TTL to **15 minutes** (`15 * 60 * 1000`) and add `WITHDRAWN` status.
  - [x] `1.6` **Eligibility Guards:** Enforce backend onboarding prerequisites separately (`basicDetails`, `communityRules`, `photoVerification`, `ageAssurance`); prevent incomplete/underage/deleted/paused accounts from entering discovery.
  - [x] `1.7` **Verification / Age Assurance (`TR-004`):** Prevent `DevMockKycProvider` from granting production eligibility; fail closed on MediaPipe CDN load error (`useWebMediaPipeVerifier.web.ts:127-138`).
  - [x] `1.8` **Discovery / Contact Optionality:** Remove mandatory `emergencyContact` check from `discovery.service.ts:33-43`.
  - [x] `1.9` **Account Pause (`TR-016`):** Reject paused users in `discovery.service.start()` and stop active `DiscoverySession` on pause.
  - [x] `1.10` **Compass Consent (`TR-015`):** Stop 5s `POST updateLocationConsent(true)` silent renewal in `location-share/[matchId].tsx:184-202`; use read-only `GET`; remove `300 m`/`N` placeholders.
  - [x] `1.11` **Blocking Safeguards:** Apply consistent bidirectional block enforcement across REST & Socket.IO; terminate sharing & pending interactions on block; preserve post-unmatch reporting.
  - [x] `1.12` **Date-Planning Safeguards (`TR-008`):** Prevent pending invitations from appearing confirmed, require latest-version approval, remove fabricated venues, stop auto-activating Date Mode.
  - [x] `1.13` **SOS & Fake Call Safeguards (`TR-002`, `TR-003`):** Remove Bengaluru fallback coords, prevent `DevLogAlertDispatcher` fake `SENT`, fix `QuickCheckInModal.tsx:69-77` false fake-call alert.
  - [x] `1.14` **Safety-Link Safeguards:** Enforce immediate revocation and `expiresAt` (`410 Gone`) before returning sensitive coordinates on `/sos/live/:token` and share-date links.
  - [x] `1.15` **DB Consolidation (`TR-007`):** Introduce consolidated `DatePlan`, `DateModeSession`, `TrustedContact`, `SafetyReport`, `Block`, `VerificationRecord` schemas preserving existing data.
  - [x] `1.16` **Safety Split (`TR-009`):** Split `BlockReport` into independent `Block` and `SafetyReport`.
  - [x] `1.17` **Monetization Isolation (`TR-013`):** Remove `isPremium` blur gate from Likes (`1.033`) and isolate out-of-scope paid endpoints (`1.091`).
  - [x] `1.18` **Migration & Compatibility Plan:** Document API aliases, dual-read checks, idempotent backfill validation, and rollback criteria.
  - [x] `1.19` **Frontend ESLint Baseline (`TR-010`):** Resolve pre-existing 22 ESLint errors in `frontend/src/`.
  - [x] `1.20` **Phase 1 Regression Suite:** Verify `tsc --noEmit` (FE/BE), `eslint --no-cache .`, and Phase 1 safeguard tests.
- **Tests:** Backend unit/integration tests for 3 km cap, 15m interest expiry, persistent matches, unanswered check-in, decoupled block/report.
- **Exit Criteria:** `tsc --noEmit` (FE/BE), `eslint --no-cache .`, and Phase 1 backend tests pass.

---

## Phase 2 — Authentication and Account Recovery
- **Objective:** Align Account Access (`1.001`–`1.004`) and Account Recovery (`1.005`–`1.008`).
- **Stories:** `1.001`–`1.008` | **Dependencies:** Phase 1, `PD-001`.
- **Checklist:**
  - [x] `2.1` **Frontend:** Add independent Phone SMS option to `WelcomeScreen.tsx` & `AuthSheetModal.tsx` (`1.001`, `1.003`).
  - [x] `2.2` **Frontend:** Expose Email+Password sign-in/register + `forgot password` link in `AuthSheetModal.tsx` (`1.002`).
  - [x] `2.3` **Backend & Frontend:** Implement Phone SMS OTP channel + `change contact` (`1.003`, `1.004`).
  - [x] `2.4` **Backend & Frontend:** Implement `POST /auth/password/forgot` and `/auth/password/reset` + screens (`1.005`, `1.006`).
  - [x] `2.5` **Frontend:** Implement `Session expired` screen preserving safe drafts (`1.007`).
  - [x] `2.6` **Backend & Frontend:** Implement `GET/DELETE /auth/sessions` + `Device sessions` screen (`1.008`).
- **Exit Criteria:** All 8 auth/recovery stories pass unit, integration, and E2E checks.

---

## Phase 3 — Onboarding and Eligibility
- **Objective:** Align Basic Details, Age Restriction, Community Rules, and 1-Photo Minimum (`1.009`–`1.012`).
- **Stories:** `1.009`–`1.012` | **Dependencies:** Phase 2.
- **Checklist:**
  - [x] `3.1` **Backend & Frontend:** Implement `1.010` Age Restriction block screen + persisted underage lock (`<18`) + support link.
  - [x] `3.2` **Backend & Frontend:** Implement `1.011` Community Rules screen & `communityRulesAcceptedAt` server gate.
  - [x] `3.3` **Backend & Frontend:** Update `mediaPromptsSchema.ts`, `profile.schemas.ts`, and `user.repository.ts` to allow **1 photo minimum** (up to 4) and make prompts optional (`1.012`).
  - [x] `3.4` **Frontend (`1.009`):** Remove unapproved mandatory `showGender` Yes/No field and `MAX_AGE_YEARS=100` cap from `ProfileSetupScreen.tsx` and `profileSetupSchema.ts`, preserving `>=18` validation and `<18` routing to `1.010` (`TC-1.009`, `TC-BND-001`, `TC-BND-002`).
- **Exit Criteria:** `<18` blocked, `18` today allowed, community rules enforced, 1-photo upload completes onboarding step.

---

## Phase 4 — Identity and Age Verification
- **Objective:** Align Camera Permission, Live Selfie, Real Age Assurance, Review Status, and Appeals (`1.013`–`1.019`).
- **Stories:** `1.013`–`1.019` | **Dependencies:** Phase 3, `PD-002`, `PD-003`, `PD-004`.
- **Checklist:**
  - [x] `4.1` **Frontend:** Sequence `1.013` Camera Permission directly before `1.014` Live Selfie.
  - [x] `4.2` **Backend & Frontend:** Replace `DevMockKycProvider` with approved Age Assurance provider (Didit) + privacy notice (`1.015`). *(Live Didit session/webhook round-trip pending user credentials)*
  - [x] `4.3` **Backend & Frontend:** Implement `1.016` Review Status (`PENDING`/`APPROVED`/`REJECTED`/`APPEALED`) ensuring pending != approved.
  - [x] `4.4` **Backend & Frontend:** Implement `1.017` Verification Failed (retry + alternate method) and `1.018` Appeal Verification.
  - [x] `4.5` **Frontend:** Add explicit `"no safety guarantee"` notice on `1.019` Verified screen.
  - [x] `4.6` **Frontend (`1.013`):** Add explicit camera-rationale copy and OS-settings recovery/auto-refresh on `1.013` Camera Permission (`TC-1.013`).
  - [x] `4.7` **Backend (`1.014`, `PD-004`):** Implement authoritative server-side liveness gesture validation and challenge expiry/replay protection on live-selfie verification (`TC-1.014`).
  - [x] `4.8` **Backend & Frontend (`1.016`, `1.018`, `PD-002`, `PD-003`):** Add asynchronous verification status polling/push updates on `1.016` Review Status and appeal evidence-upload handling on `1.018` (`TC-1.016`, `TC-1.018`, `TC-BND-007`–`TC-BND-009`).
- **Exit Criteria:** Pending/failed verification never grants discovery access; appeal flow works end-to-end.

---

## Phase 5 — Home and Location
- **Objective:** Align Live Home, Location Permission, Location Unavailable, and <=3 km Explore (`1.020`–`1.023`).
- **Stories:** `1.020`–`1.023` | **Dependencies:** Phase 4, `PD-005`.
- **Checklist:**
  - [x] `5.1` **Frontend:** Remove mandatory emergency contact gate from `HomeControlCentreScreen.tsx` (`1.020`).
  - [x] `5.2` **Frontend:** Add pre-discovery `1.021` Location Permission & `1.022` Location Unavailable screens (keeping existing chats).
  - [x] `5.3` **Backend & Frontend:** Mount `1.023` Explore (non-broadcasting browse strictly `<= 3 km`), retiring >3 km `DiscoverScreen` behavior.
  - [x] `5.4` **Frontend (`1.021`):** Add explicit OS-settings recovery link on `1.021` Location Permission (`TC-1.021`, `TC-BND-011`).
  - [x] `5.5` **Backend & Frontend (`1.023`):** Remove unapproved daily like limit from `1.023` Explore while preserving strict `<=3 km` non-broadcasting discovery (`TC-1.023`).
- **Exit Criteria:** Discovery works without trusted contact; denied/stale GPS blocks discovery while keeping chats.

---

## Phase 6 — Intentions and Availability
- **Objective:** Implement R1 Intentions, More Intentions, Relationship Preferences, and Availability (`1.024`–`1.027`).
- **Stories:** `1.024`–`1.027` | **Dependencies:** Phase 5, `PD-006`, `PD-007`.
- **Checklist:**
  - [x] `6.1` **Backend & Frontend:** Implement `1.024` Intentions & `1.025` More Intentions screens + `User` fields.
  - [x] `6.2` **Backend & Frontend:** Implement `1.026` Relationship Preferences (`structure`, `reciprocal preferences`).
  - [x] `6.3` **Backend & Frontend:** Add `Now` / `15` / `30` / `60 minutes` availability + activity selector to `1.027`.
  - [x] `6.4` **Frontend & Backend (`1.024`, `PD-006`):** Replace legacy `relationshipGoal` options with the six R1 intentions pre-Live and remove legacy intention selection from onboarding `AboutMeFlowModal` (`TC-1.024`).
- **Exit Criteria:** All 4 intent/availability screens persist and feed into `Go Live`.

---

## Phase 7 — Discovery and Radar
- **Objective:** Align Live Radar (`<= 3 km`), Nearby Profile, Filters (`max 3 km`), Empty State, and Session Ended (`1.028`–`1.032`).
- **Stories:** `1.028`–`1.032` | **Dependencies:** Phase 6, `PD-024`.
- **Checklist:**
  - [x] `7.1` **Frontend & Backend:** Update `ProximityRadarScreen.tsx` and `radar.service.ts` for `<= 3 km` coarse distance (`1.028`).
  - [x] `7.2` **Frontend:** Display R1 intentions on `NearbyProfileModal.tsx` (`1.029`).
  - [x] `7.3` **Frontend & Backend:** Wire `1.030` Filters (`max 3 km`) to Radar & Explore.
  - [x] `7.4` **Frontend:** Add `Adjust filters`, `local future plans`, `existing chats` to `1.031` No Nearby People; add `1.032` Live Session Ended screen.
  - [x] `7.5` **Frontend (`1.029`):** Add swipe/interest failure recovery (plain-English error and Retry without false match/like state) on `NearbyProfileModal.tsx` (`TC-1.029`).
  - [x] `7.6` **Frontend (`1.032`, `PD-025`):** Implement both `Restart Live` and `Remain Offline` actions on `1.032` Live Session Ended (`TC-1.032`, `TC-BND-022`).
- **Exit Criteria:** Boundary tests at 2,999 m / 3,000 m / 3,001 m pass; paused/blocked users excluded.

---

## Phase 8 — Likes, Interests and Matching
- **Objective:** Unhide free Likes, enforce 15-min Interest Sent with Withdraw, and Interest Expired (`1.033`–`1.035`).
- **Stories:** `1.033`–`1.035` | **Dependencies:** Phase 7.
- **Checklist:**
  - [x] `8.1` **Frontend & Backend:** Unhide `Likes` tab, remove `isPremium` blur gate, enforce mutual eligibility & `<= 3 km` (`1.033`).
  - [x] `8.2` **Backend & Frontend:** Add `POST /api/v1/interest/:id/withdraw` + 15-min pending countdown UI (`1.034`).
  - [x] `8.3` **Frontend:** Implement `1.035` Interest Expired recovery screen.
  - [x] `8.4` **Frontend (`1.034`):** Add user-facing `Withdraw` button and atomic withdrawal confirmation/retry interaction on `1.034` Interest Sent (`TC-1.034`, `TC-BND-020`).
  - [x] `8.5` **Frontend (`1.035`):** Add `Explore` recovery action on `1.035` Interest Expired (`TC-1.035`, `TC-BND-021`).
- **Exit Criteria:** Free Likes work; pending interest expires at 15 min; withdraw cancels cleanly.

---

## Phase 9 — Chat and Communication
- **Objective:** Align Mutual Match, Chats List, persistent Conversation, and Chat Options (`1.036`–`1.039`).
- **Stories:** `1.036`–`1.039` | **Dependencies:** Phase 8.
- **Checklist:**
  - [x] `9.1` **Frontend:** Remove 15m/30m match countdowns from `ProximityMatchModal.tsx` & `MatchModal.tsx` (`1.036`).
  - [x] `9.2` **Frontend & Backend:** Remove `FIRST_MESSAGE_TIMEOUT` alerts in `chat/[matchId].tsx`; verify remote chat `> 3 km` (`1.038`).
  - [x] `9.3` **Backend & Frontend:** Add `Mute` conversation option and planned-dates filter (`1.037`, `1.039`).
  - [x] `9.4` **Frontend (`1.037`):** Add loading failure/Retry state and remove remaining `formatShortTimer(conv.remainingSeconds)` countdown UI from `ChatsListScreen.tsx` (`TC-1.037`).
- **Exit Criteria:** Matches never auto-expire; remote messaging works; mute persists.

---

## Phase 10 — Date Planning
- **Objective:** Consolidate `dates` and `meetups` into unified Planning & Branches (`1.040`–`1.047`).
- **Stories:** `1.040`–`1.047` | **Dependencies:** Phase 9, `PD-008`, `PD-009`, `PD-010`.
- **Checklist:**
  - [ ] `10.1` **Frontend & Backend:** Build `1.040` Meet Now or Later (time, activity, budget) & `1.041` real Venue Options (no fabricated venues).
  - [ ] `10.2` **Frontend & Backend:** Build `1.042` Date Proposal, `1.043` Incoming Invite, `1.044` Counterproposal, `1.045` Declined/Expired.
  - [ ] `10.3` **Frontend & Backend:** Build `1.046` Confirmed Date (mutual approval required) & `1.047` Upcoming Dates list.
  - [ ] `10.4` **Backend & Frontend (`1.041`, `PD-010`):** Expose real venue provider status, opening hours, accessibility details, and fail-closed unavailable error/Retry state on `1.041` Venue Options (`TC-1.041`, `TC-BND-029`).
  - [ ] `10.5` **Frontend (`1.042`, `1.043`):** Enforce mandatory proposal review before sending on `1.042` (removing `meetups` skip) and wire `Accept`, `Counter`, and `Decline` actions on `1.043` Incoming Invite (`TC-1.042`, `TC-1.043`, `TC-BND-024`, `TC-BND-028`).
  - [ ] `10.6` **Backend & Frontend (`1.044`, `1.045`, `PD-008`, `PD-009`):** Add time, venue, and budget editing UI on `1.044` Counterproposal and background proposal expiration job feeding `1.045` (`TC-1.044`, `TC-1.045`, `TC-BND-026`, `TC-BND-027`).
  - [ ] `10.7` **Backend & Frontend (`1.046`, `1.047`):** Add `Cancel` plan action on `1.046` Confirmed Date and `GET` upcoming-dates endpoint on `1.047` (`TC-1.046`, `TC-1.047`, `TC-BND-030`).
- **Exit Criteria:** Sending invite does not confirm date; revisions require mutual approval; real venue failure handled cleanly.

---

## Phase 11 — Arrival and Compass
- **Objective:** Implement Directions, independent Arrival Status, and Compass Consent/Active (`1.048`–`1.051`).
- **Stories:** `1.048`–`1.051` | **Dependencies:** Phase 10, `PD-011`.
- **Checklist:**
  - [ ] `11.1` **Frontend & Backend:** Add leave-time/route summary (`1.048`) and independent per-user `En route`/`arrived`/`cancel` (`1.049`).
  - [ ] `11.2` **Frontend & Backend:** Align `1.050` Compass Consent (no silent renewal on GPS refresh, immediate revocation) & `1.051` Compass Active.
  - [ ] `11.3` **Backend (`1.049`):** Implement per-participant arrival status `PATCH` API and Socket.IO room event (`TC-1.049`, `TC-BND-050`).
  - [ ] `11.4` **Frontend & Backend (`1.050`, `1.051`, `PD-011`):** Implement configurable consent, direction-only sharing, accessible alternative, and honest unavailable state on `1.050`/`1.051` (`TC-1.050`, `TC-1.051`, `TC-BND-031`, `TC-BND-032`).
- **Exit Criteria:** One-sided consent never shares direction; revocation stops immediately.

---

## Phase 12 — Safety Infrastructure
- **Objective:** Unify Safety Center, Trusted Contacts, Share Date Plan, SOS, SOS Status, and Live Safety Link (`1.056`–`1.061`).
- **Stories:** `1.056`–`1.061` | **Dependencies:** Phase 1, `PD-012`–`PD-016`.
- **Checklist:**
  - [ ] `12.1` **Backend & Frontend:** Unify `SafetyCenterScreen` & `TrustedContacts` with add/edit/remove & real contact consent (`1.056`, `1.057`).
  - [ ] `12.2` **Backend & Frontend:** Upgrade `1.058` Share Date Plan with contact picker, selectable expiry, and immediate revocation.
  - [ ] `12.3` **Backend & Frontend:** Remove Bengaluru fallback coords, integrate regional emergency numbers, real SOS delivery status (`Sent`/`failed`), and revocable `1.061` Live Safety Link (`1.059`–`1.061`).
  - [ ] `12.4` **Backend & Frontend (`1.057`, `PD-012`):** Require fresh consent reconfirmation (`PENDING`, clearing prior `confirmedAt`) whenever a trusted contact's phone number is edited (`SM22-T04`); do not impose reconfirmation for unrelated metadata edits (`TC-1.057`; provider/consent policy remains pending `PD-012`).
  - [ ] `12.5` **Backend & Frontend (`1.060`, `PD-013`):** Record provider submission acknowledgement timestamps (`ackAt`), handle cancelled offline SMS drafts honestly as `FAILED`, and prevent unverified delivery claims (`TC-1.060`, `TC-BND-037`, `TC-BND-038`).
- **Exit Criteria:** Failed SOS never shows success; cancelled SMS/revoked link stops access; no hardcoded fallback coords.

---

## Phase 13 — Date Mode
- **Objective:** Implement explicit Date Mode start, honest 20-min Check-In, Fake Call, and End Date (`1.052`–`1.055`).
- **Stories:** `1.052`–`1.055` | **Dependencies:** Phase 11, Phase 12, `PD-017`.
- **Checklist:**
  - [ ] `13.1` **Backend & Frontend:** Require explicit `Start date` action (`1.052`); stop auto-activating on venue confirm.
  - [ ] `13.2` **Backend & Frontend:** Fix 20-min check-in (`1.053`) so unanswered never becomes `ALL_GOOD`; preserve `1.054` Fake Call.
  - [ ] `13.3` **Frontend & Backend:** Update `1.055` End Date to allow ending without reaching home + report link.
  - [ ] `13.4` **Frontend (`1.054`):** Wire `QuickCheckInModal` `NEED_A_CALL` action to actually launch `1.054` Fake Call and return safely to the originating screen (`TC-1.054`).
  - [ ] `13.5` **Frontend & Backend (`1.055`):** Replace hardcoded `reachedHomeSafely: true` with an explicit user choice on `1.055` End Date (`TC-1.055`, `TC-BND-041`).
- **Exit Criteria:** Explicit start/end; 20m check-in & unanswered escalation verified.

---

## Phase 14 — Moderation and Date History
- **Objective:** Decouple Report/Block, add post-unmatch Report, Report Status, Appeal, Feedback, Date History, Unmatch (`1.062`–`1.067`, `1.084`).
- **Stories:** `1.062`–`1.067`, `1.084` | **Dependencies:** Phase 13, `PD-020`.
- **Checklist:**
  - [ ] `14.1` **Frontend & Backend:** Decouple `1.062` Report & `1.063` Block Confirmation; enable reporting after `1.084` Unmatch.
  - [ ] `14.2` **Frontend & Backend:** Implement `1.064` Report Status, `1.065` Appeal Moderation, `1.066` Private Date Feedback, `1.067` Date History.
  - [ ] `14.3` **Frontend & Backend (`1.062`, `1.063`, `1.084`):** Add report evidence upload (`1.062`), standalone `1.063` Block Confirmation UI with optional report, and optional unmatch reason UI (`1.084`) (`TC-1.062`, `TC-1.063`, `TC-1.084`).
  - [ ] `14.4` **Backend (`1.064`, `1.065`, `PD-020`):** Implement `GET /api/v1/safety/reports` (`1.064`) and `POST /api/v1/safety/appeals` (`1.065`) conditional on pending `PD-020` (`TC-1.064`, `TC-1.065`).
  - [ ] `14.5` **Frontend & Backend (`1.066`, `1.067`):** Wire `1.066` Private Date Feedback (with unselected defaults & explicit `Skip`) into End Date & Date History, and add `GET` date-history endpoint + post-date report entry on `1.067` (`TC-1.066`, `TC-1.067`).
- **Exit Criteria:** Report without block works; post-unmatch report works; feedback is private & skippable.

---

## Phase 15 — Profile Management
- **Objective:** Implement Edit Essentials, Media Manager (1–4), and Optional Profile sections (`1.068`–`1.075`).
- **Stories:** `1.068`–`1.075` | **Dependencies:** Phase 3, `PD-018`, `PD-019`.
- **Checklist:**
  - [ ] `15.1` **Frontend & Backend:** Implement `1.069` Edit Essentials and `1.070` Media Manager (add/reorder/delete 1–4 photos).
  - [ ] `15.2` **Frontend & Backend:** Make `1.072` About Me, `1.073` Date Vibes, `1.074` Lets Chat, `1.075` Personal Details optional & skippable.
  - [ ] `15.3` **Frontend (`1.068`, `1.071`):** Fix `1.068` Me hub Profile Preview link and `1.071` Profile Preview completed-user access, `Edit` action, and `Done` -> `1.068` return navigation (removing `/home` and `/permissions` redirects) (`TC-1.068`, `TC-1.071`).
  - [ ] `15.4` **Backend (`1.069`):** Implement required `/profile/edit` endpoint field updates for `1.069` Edit Essentials (`TC-1.069`).
  - [ ] `15.5` **Frontend & Backend (`1.070`, `PD-018`):** Remove misleading `"Photos and prompts"` subtitle on `1.070` Media Manager and implement conditional photo-change reverification behavior once `PD-018` is approved (`TC-1.070`, `TC-BND-004`, `TC-BND-005`).
  - [ ] `15.6` **Frontend (`1.075`):** Build dedicated optional `1.075` Personal Details screen separated from `AboutMeFlowModal` (`TC-1.075`).
- **Exit Criteria:** Post-onboarding photo reorder/delete (min 1) and optional prompt skip verified.

---

## Phase 16 — Settings and Account Controls
- **Objective:** Implement Privacy, Notifications (quiet hours), Accessibility, Blocked List confirm, Pause, Export, Delete, Logout (`1.076`–`1.083`, `1.085`).
- **Stories:** `1.076`–`1.083`, `1.085` | **Dependencies:** Phase 14, `PD-021`, `PD-022`.
- **Checklist:**
  - [ ] `16.1` **Frontend & Backend:** Add `visibility`/`lastActive` (`1.077`), `promotions`/`quietHours` (`1.078`), `1.079` Accessibility settings.
  - [ ] `16.2` **Frontend & Backend:** Add unblock confirmation (`1.080`), `1.082` Export Data, retention/identity confirmation on `1.083` Delete Account, and `1.085` Logout confirm.
  - [ ] `16.3` **Frontend (`1.076`):** Update `1.076` Settings hub navigation (`Privacy`, `Notifications`, `Accessibility`, `Account`, `Export data`, `Help`) (`TC-1.076`).
  - [ ] `16.4` **Backend & Frontend (`1.077`, `1.078`, `1.079`):** Enforce coarse-distance privacy (`1.077`), quiet-hours push delivery filtering (`1.078`), and app-wide reduced-motion/text-size/contrast/haptics integration (`1.079`) (`TC-1.077`–`TC-1.079`, `TC-BND-051`).
  - [ ] `16.5` **Frontend (`1.081`):** Add pause-toggle failure rollback and error recovery UI (`1.093`) on `1.081` Pause Account (`TC-1.081`, `TC-BND-043`).
  - [ ] `16.6` **Backend (`1.082`, `1.083`, `PD-021`, `PD-022`):** Implement asynchronous data export job conditional on `PD-022` (`1.082`) and persist optional `exitReason` on `1.083` Delete Account preserving `PD-021` (`TC-1.082`, `TC-1.083`, `TC-BND-044`, `TC-BND-045`).
- **Exit Criteria:** All settings persist; export & delete require identity confirmation.

---

## Phase 17 — Help and Service Recovery
- **Objective:** Implement Help Center, Support Ticket, Offline, Service Unavailable, Update Required, Premium Preview (`1.086`–`1.091`).
- **Stories:** `1.086`–`1.091` | **Dependencies:** Phase 16, `PD-023`.
- **Checklist:**
  - [ ] `17.1` **Frontend & Backend:** Implement `1.086` Help Center & `1.087` Support Ticket.
  - [ ] `17.2` **Frontend & Backend:** Implement `1.088` Offline (no stale location), `1.089` Service Unavailable, `1.090` Update Required.
  - [ ] `17.3` **Frontend & Backend:** Replace `app/premium.tsx` & `modules/premium/` with no-purchase `1.091` Premium Preview.
  - [ ] `17.4` **Frontend & Backend (`1.086`, `1.087`, `PD-023`):** Populate FAQ and safety-help content + support navigation on `1.086`, and implement `1.087` Support Ticket submission UI, backend API, and ticket status tracking conditional on `PD-023` (`TC-1.086`, `TC-1.087`).
  - [ ] `17.5` **Frontend & Backend (`1.089`, `1.090`):** Implement HTTP `503` outage routing (`SM34-T04`) with `Retry`/`status`/`support` (`1.089`) and minimum-version check endpoint + blocking gate (`1.090`) (`TC-1.089`, `TC-1.090`, `TC-BND-052`, `TC-BND-053`).
- **Exit Criteria:** Offline blocks stale discovery; no purchase path exists in R1.

---

## Phase 18 — Shared UI and Recovery States
- **Objective:** Standardize Loading/Pending, Error/Offline, Empty/Denied, and Success/Exit across all 95 screens (`1.092`–`1.095`).
- **Stories:** `1.092`–`1.095` | **Dependencies:** Phase 17.
- **Checklist:**
  - [ ] `18.1` **Frontend:** Build shared `1.092`–`1.095` recovery components and audit all screens for idempotency & draft retention.
  - [ ] `18.2` **Frontend (`1.092`–`1.095`):** Implement safe cancellation (`1.092`), plain-English error copy/retry preserving safe input only (`1.093`), empty/denied explanations & recovery actions (`1.094`), and confirmed-success-only gating with safe `Undo` & return navigation (`1.095`) (`TC-1.092`–`TC-1.095`).
- **Exit Criteria:** Zero duplicate submissions; drafts retained on network errors across all forms.

---

## Phase 19 — Complete QA and Regression Testing
- **Objective:** Execute full unit, API integration, MongoDB integrity, E2E, two-user, accessibility, privacy, security, and physical iOS/Android device testing.
- **Stories:** All `1.001`–`1.095`.
- **Checklist:**
  - [ ] `19.1` Run all 95 primary acceptance cases and all 53 mandatory boundary/regression scenarios (148 total acceptance cases) in `11_ACCEPTANCE_TEST_CASES.md` and record execution evidence.
  - [ ] `19.2` Execute physical Android and iOS device test passes (GPS, camera, notifications, SMS, background tasks).
  - [ ] `19.3` Update `08_REQUIREMENTS_TRACEABILITY_MATRIX.csv` to `QA_PASSED` with evidence.
- **Exit Criteria:** 0 open P0/P1 defects; 100% R1 acceptance cases passing.

---

## Phase 20 — Production Deployment
- **Objective:** Production environment readiness, index sync, monitoring, and release sign-off.
- **Checklist:**
  - [ ] `20.1` Verify `NODE_ENV=production`, `AUTH_MOCK_MODE=false`, real MongoDB, Redis, Cloudinary, SMS, Places, and Age Assurance credentials.
  - [ ] `20.2` Run `npm run sync-indexes` on production MongoDB.
  - [ ] `20.3` Obtain final product sign-off and tag `meetnow-r1-release`.
