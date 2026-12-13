# MeetNow Release 1 — Requirements Traceability Matrix (`08_REQUIREMENTS_TRACEABILITY_MATRIX.md`)

**Document ID:** `08_REQUIREMENTS_TRACEABILITY_MATRIX`  
**Machine-Readable Companion:** [08_REQUIREMENTS_TRACEABILITY_MATRIX.csv](./08_REQUIREMENTS_TRACEABILITY_MATRIX.csv)

---

## 1. Matrix Integrity Summary

- **Total Stories:** **95** (`1.001` through `1.095` — 0 missing, 0 duplicates)
- **Total Workflows:** **24** (Flowbook pp. 3–26; User Stories pp. 3–50)
- **Alignment Breakdown (Phase 0.2 Final):**
  - `ALIGNED`: **0** *(all 3 remaining stories downgraded with direct source evidence in Phase 0.2)*
  - `PARTIALLY_ALIGNED`: **39**
  - `DRIFTED`: **32**
  - `MISSING`: **24**
  - `UNVERIFIED`: **0**
- **CSV Schema:** 43 columns per row (original 35 columns + Phase 0.3C-1 columns `State Machine IDs`, `Transition IDs`, `State Mapping Notes` + Phase 0.3C-2 columns `Development Task IDs`, `Development Mapping Notes` + Phase 0.3C-3 columns `Boundary Test IDs`, `Supplementary Boundary Test IDs`, `Boundary Mapping Notes`).
- **State Machine Traceability (Phase 0.3C-1 + 0.3E-2):**
  - **Total State Machines Referenced:** **35** (`SM01`–`SM35`, adding `SM35` Password Recovery for `1.005`–`1.006`)
  - **Total Transitions Referenced:** **145** (100% of `19_STATE_TRANSITION_MATRIX.csv`)
  - **Total Direct Story-to-Transition Associations:** **267**
  - **Stories with Direct Mappings:** **79**
  - **Stories without Direct Mappings:** **16**
    - Classified `NOT_APPLICABLE` (genuinely stateless hubs, CRUD forms, preference toggles, or read-only views): **15**
    - Classified `MAPPING_GAP` (conditional): **1** (`1.070` Media Manager — conditional on pending `PD-018`; tracked by conditional checklist task `15.5`)
- **QA / Approval Status:** All 95 stories are `NOT_STARTED` for R1 QA/Approval and `UNVERIFIED` for runtime verification.
- **Development Task Traceability (Phase 0.3C-2 + 0.3E-2 — All `1.001`–`1.095` remediated):**
  - **Total Stories Reviewed:** **95**
  - **Total Unique Implementation Tasks Available (Phases 1–18):** **107** (`113` total pending tasks across Phases 1–20)
  - **Total Unique Implementation Tasks Referenced:** **104** (`1.18`, `1.19`, `1.20` are cross-cutting Phase 1 tasks; `19.1`–`20.3` are QA/deployment tasks)
  - **Total Story-to-Task Associations:** **242**
  - **Coverage Breakdown:**
    - `FULL_COVERAGE`: **95** *(includes conditional tasks for pending `PD-*` decisions; application implementation remains pending Phases 1–18)*
    - `PARTIAL_COVERAGE`: **0**
    - `MAPPING_GAP`: **0**
- **Boundary Test Traceability (Phase 0.3C-3 + 0.3E-1):**
  - **Total Primary Acceptance Test Cases:** **95** (`TC-1.001`–`TC-1.095`)
  - **Total Boundary Test Cases:** **53** (`TC-BND-001`–`TC-BND-053`)
  - **Direct Boundary Associations:** **73** across **53** directly mapped stories (**42** stories without direct boundary mappings)
  - **Supplementary Boundary Candidates (from Doc `18` `Related Boundary IDs`):** **72** (`46` accepted, `26` rejected)
  - **Combined Boundary Associations:** **119** across **77** mapped stories (**18** stories without boundary mappings)
  - **Boundary Mapping Classification Breakdown (95 stories):**
    - `DIRECT_AND_SUPPLEMENTARY`: **12**
    - `DIRECT_ONLY`: **41**
    - `SUPPLEMENTARY_ONLY`: **24**
    - `NO_BOUNDARY_MAPPING`: **18** (`1.001`, `1.008`, `1.013`, `1.019`, `1.040`, `1.047`, `1.048`, `1.054`, `1.064`, `1.065`, `1.066`, `1.068`, `1.071`, `1.076`, `1.080`, `1.085`, `1.086`, `1.095`)
  - **Current Unresolved Reverse Association Discrepancies:** **0** *(all 3 historical discrepancies `1.022 -> TC-BND-011`, `1.081 -> TC-BND-017`, `1.088 -> TC-BND-013` were resolved during Phase 0.3D-1; see Section 1C)*

---

## 1A. Stories Without Direct State-Transition Mappings (18 Stories)

| Story ID | Screen Name | Workflow | Classification | Individual Requirement-Evidenced Explanation |
|---|---|---|---|---|
| `1.005` | Forgot password | Account recovery | `MAPPING_GAP` | Explicit R1 spec (`1.005`) requires password-reset request and failure retry; token issuance, expiration, validation, and rate limiting are recommended technical safeguards. Reset-request lifecycle is not yet modeled in `SM01`/`SM02`. |
| `1.006` | Reset password | Account recovery | `MAPPING_GAP` | Reset-password token validation/consumption and existing-session revocation required by `1.006` are not yet modeled in `SM01`/`SM02`. |
| `1.024` | Intentions | Intent and availability | `NOT_APPLICABLE` | Stateless dating-intention selection (`1.024`); persists profile preference fields without a dedicated state-machine lifecycle (availability starts at `1.027` / `SM10`). |
| `1.025` | More intentions | Intent and availability | `NOT_APPLICABLE` | Stateless extended dating-intention selection (`1.025`); persists profile preference fields without a dedicated state-machine lifecycle. |
| `1.026` | Relationship preferences | Intent and availability | `NOT_APPLICABLE` | Stateless relationship-structure and reciprocal-preference selection (`1.026`); persists profile/filter fields without a dedicated state-machine lifecycle. |
| `1.068` | Me | Profile | `NOT_APPLICABLE` | Stateless navigation hub (`Me` screen `1.068`) routing to profile, preview, safety center, and settings. |
| `1.069` | Edit essentials | Profile | `NOT_APPLICABLE` | Stateless post-onboarding CRUD edit of essential profile fields (`1.069`); does not introduce a separate state-machine lifecycle. |
| `1.070` | Media manager | Profile | `MAPPING_GAP` | Photo-slot CRUD (`1.070`) is stateless, but media changes may require photo reverification subject to pending product decision `PD-018`; conditional mapping gap pending `PD-018` (not yet modeled in `SM05`). |
| `1.071` | Profile preview | Profile | `NOT_APPLICABLE` | Stateless read-only public-facing profile preview (`1.071`) with `Edit` and `Done` navigation. |
| `1.072` | About Me | Optional profile | `NOT_APPLICABLE` | Stateless optional `About Me` prompt selection/skip (`1.072`); direct profile-field CRUD without state transitions. |
| `1.073` | Date Vibes | Optional profile | `NOT_APPLICABLE` | Stateless optional `Date Vibes` prompt selection/skip (`1.073`); direct profile-field CRUD without state transitions. |
| `1.074` | Lets Chat | Optional profile | `NOT_APPLICABLE` | Stateless optional `Lets Chat` prompt selection/skip (`1.074`); direct profile-field CRUD without state transitions. |
| `1.075` | Personal details | Optional profile | `NOT_APPLICABLE` | Stateless optional `Personal details` form/skip (`1.075`); direct profile-field CRUD without state transitions. |
| `1.076` | Settings | Settings | `NOT_APPLICABLE` | Stateless `Settings` navigation hub (`1.076`) routing to Privacy, Notifications, Accessibility, and Account controls. |
| `1.077` | Privacy | Settings | `NOT_APPLICABLE` | Stateless `Privacy` preference toggles (`1.077`); direct settings persistence without a multi-state lifecycle. |
| `1.078` | Notifications | Settings | `NOT_APPLICABLE` | Stateless `Notification` preference and quiet-hours toggles (`1.078`); direct settings persistence without a multi-state lifecycle. |
| `1.079` | Accessibility | Settings | `NOT_APPLICABLE` | Stateless `Accessibility` preference toggles (`1.079`: reduced motion, text size, contrast, haptics); direct client/user settings persistence. |
| `1.091` | Premium preview | Recovery and service | `NOT_APPLICABLE` | Stateless optional `Premium preview` / research feedback screen (`1.091`) with no purchase flow or state-machine lifecycle. |

---

## 1B. Development Task Coverage & Historical Pre-Remediation Findings

### Current Development Task Coverage Summary (Post-Phase 0.3E-2)
- `FULL_COVERAGE`: **95** *(checklist planning coverage only; application implementation remains pending Phases 1–18)*
- `PARTIAL_COVERAGE`: **0**
- `MAPPING_GAP`: **0**
- **Total Story-to-Development-Task Associations:** **242** across **104** referenced implementation tasks (`107` total implementation tasks in Phases 1–18; `113` total pending tasks across Phases 1–20).
- **Resolution Tasks Added in Phase 0.3E-2:** `3.4`, `4.6`–`4.8`, `5.4`–`5.5`, `6.4`, `7.5`–`7.6`, `8.4`–`8.5`, `9.4`, `10.4`–`10.7`, `11.3`–`11.4`, `12.4`–`12.5`, `13.4`–`13.5`, `14.3`–`14.5`, `15.3`–`15.6`, `16.3`–`16.6`, `17.4`–`17.5`, `18.2`.

### Historical Pre-Remediation Findings — Resolved During Phase 0.3E-2 (51 Partial + 3 Missing)

*(Superseded historical snapshot from Phase 0.3C-2C prior to Phase 0.3E-2 checklist gap resolution; all 54 items below are now resolved in `09_MASTER_DEVELOPMENT_CHECKLIST.md` via tasks `3.4`–`18.2`.)*

| Story ID | Screen Name | Classification | Referenced Tasks | Uncovered Requirements / Gap Explanation |
|---|---|---|---|---|
| `1.009` | Basic details | `PARTIAL_COVERAGE` | `1.6;3.1` | `1.6` enforces backend basic-details eligibility guards and `3.1` routes `<18` users to `1.010` Age Restriction; no Phase 3 checklist task explicitly removes the unapproved mandatory `showGender` field and `MAX_AGE_YEARS=100` cap on `1.009`. |
| `1.013` | Camera permission | `PARTIAL_COVERAGE` | `4.1` | Task `4.1` sequences `1.013` Camera Permission directly before `1.014` Live Selfie; Task `4.1` does not explicitly cover permission rationale copy or OS-settings recovery. |
| `1.014` | Live selfie | `PARTIAL_COVERAGE` | `1.6;1.7;1.15;4.1` | `1.6`, `1.7`, `1.15`, and `4.1` enforce fail-closed MediaPipe model-load handling, eligibility guards, `VerificationRecord` consolidation, and pre-selfie camera permission sequencing; none of these tasks explicitly cover authoritative server-side liveness gesture validation. |
| `1.016` | Review status | `PARTIAL_COVERAGE` | `1.6;1.15;4.3` | `1.6`, `1.15`, and `4.3` implement `1.016` Review Status (`PENDING`/`APPROVED`/`REJECTED`), consolidate `VerificationRecord`, and prevent pending verification from granting discovery access; Task `4.3` does not explicitly cover asynchronous status polling or push updates. |
| `1.018` | Appeal verification | `PARTIAL_COVERAGE` | `1.15;4.4` | `1.15` and `4.4` consolidate `VerificationRecord` and implement `1.018` Appeal Verification; Task `4.4` does not explicitly cover evidence upload. |
| `1.021` | Location permission | `PARTIAL_COVERAGE` | `1.4;5.2` | Tasks `1.4` and `5.2` cover backend location validation and the pre-discovery `1.021` Location Permission screen; neither task explicitly covers the OS-settings link. |
| `1.023` | Explore | `PARTIAL_COVERAGE` | `1.3;1.4;1.6;1.9;5.3` | `1.3`, `1.4`, `1.6`, `1.9`, and `5.3` mount `1.023` Explore strictly `<=3 km` without live broadcast and enforce eligibility, location freshness, and pause guards; none of these tasks explicitly remove the daily like limit. |
| `1.024` | Intentions | `PARTIAL_COVERAGE` | `6.1` | Task `6.1` implements the `1.024` Intentions screen and `User` persistence fields; Task `6.1` does not explicitly cover replacing legacy `relationshipGoal` options with the six R1 intentions or removing the legacy onboarding `AboutMe` selection. |
| `1.029` | Nearby profile | `PARTIAL_COVERAGE` | `1.3;1.11;7.2` | `1.3`, `1.11`, and `7.2` display R1 intentions on `NearbyProfileModal.tsx` and enforce `<=3 km` and block guards on profile actions; Task `7.2` does not explicitly cover error recovery on swipe/interest failure. |
| `1.032` | Live session ended | `PARTIAL_COVERAGE` | `7.4` | Task `7.4` creates the `1.032` Live Session Ended screen; Task `7.4` does not explicitly cover implementing both `Restart Live` and `Remain Offline` actions. |
| `1.034` | Interest sent | `PARTIAL_COVERAGE` | `1.3;1.5;1.11;8.2` | Tasks `1.3`, `1.5`, `1.11`, and `8.2` enforce `<=3 km` interest sending, 15-minute pending interest TTL, block guards, `POST /api/v1/interest/:id/withdraw`, and the 15-min pending countdown UI; Task `8.2` does not explicitly cover the user-facing `Withdraw` button and its interaction. |
| `1.035` | Interest expired | `PARTIAL_COVERAGE` | `1.5;8.3` | Tasks `1.5` and `8.3` handle 15-minute interest expiration and implement the `1.035` Interest Expired recovery screen; Task `8.3` does not explicitly cover the `Explore` recovery action on `1.035`. |
| `1.037` | Chats list | `PARTIAL_COVERAGE` | `1.2;9.3` | Tasks `1.2` and `9.3` preserve persistent matches and add the planned-dates filter/view on `1.037` Chats List; neither task explicitly covers loading failure/Retry state or removing the remaining conversation countdown UI (`formatShortTimer`) in `ChatsListScreen.tsx`. |
| `1.041` | Venue options | `PARTIAL_COVERAGE` | `1.12;10.1` | Tasks `1.12` and `10.1` remove fabricated fallback venues and build `1.041` Venue Options; neither task explicitly covers real provider status, opening hours, accessibility details, or an honest unavailable state when the venue provider fails. |
| `1.042` | Date proposal | `PARTIAL_COVERAGE` | `1.12;1.15;10.2` | Tasks `1.12`, `1.15`, and `10.2` consolidate `DatePlan`, prevent pending invitations from appearing confirmed, and build `1.042` Date Proposal; none explicitly cover mandatory proposal review before sending (removing the `meetups` skip). |
| `1.043` | Incoming invite | `PARTIAL_COVERAGE` | `1.12;1.15;10.2` | Tasks `1.12`, `1.15`, and `10.2` prevent pending invitations from appearing confirmed, consolidate `DatePlan` schemas, and build the `1.043` Incoming Invite screen; Task `10.2` does not explicitly identify wiring the `Accept`, `Counter`, and `Decline` actions to the existing response mechanism. |
| `1.044` | Counterproposal | `PARTIAL_COVERAGE` | `1.12;1.15;10.2` | Tasks `1.12`, `1.15`, and `10.2` consolidate `DatePlan`, enforce latest-version mutual approval, and build `1.044` Counterproposal; Task `10.2` does not explicitly cover time, venue, and budget editing UI. |
| `1.045` | Plan declined or expired | `PARTIAL_COVERAGE` | `1.12;1.15;10.2` | Tasks `1.12`, `1.15`, and `10.2` consolidate `DatePlan` and build `1.045` Plan Declined or Expired recovery; none of these tasks explicitly cover the background proposal expiration job. |
| `1.046` | Confirmed date | `PARTIAL_COVERAGE` | `1.12;1.15;10.3;12.2` | Tasks `1.12`, `1.15`, `10.3`, and `12.2` consolidate `DatePlan`, stop auto-activating Date Mode, build `1.046` Confirmed Date with mutual approval, and wire Share Date Plan; none explicitly cover the `Cancel` action on `1.046`. |
| `1.047` | Upcoming dates | `PARTIAL_COVERAGE` | `1.15;10.3` | Tasks `1.15` and `10.3` consolidate `DatePlan` and build the `1.047` Upcoming Dates list screen; Task `10.3` does not explicitly cover the required backend GET endpoint. |
| `1.049` | Arrival status | `PARTIAL_COVERAGE` | `11.1` | Task `11.1` covers independent per-user `En route`, `arrived`, and `cancel` UI/backend behavior for `1.049` Arrival Status; Task `11.1` does not explicitly cover per-participant API endpoints and Socket.IO events. |
| `1.050` | Compass consent | `PARTIAL_COVERAGE` | `1.10;1.11;11.2` | Tasks `1.10`, `1.11`, and `11.2` stop silent 5s consent renewal, revoke on block/unmatch, and align `1.050` Compass Consent; none explicitly cover configurable consent or an accessible alternative. |
| `1.051` | Compass active | `PARTIAL_COVERAGE` | `1.10;1.11;11.2` | Tasks `1.10`, `1.11`, and `11.2` switch `1.051` Compass Active to read-only GET, remove `300 m`/`N` placeholders, and enforce revocation; none explicitly cover direction-only sharing, an accessible alternative, or an honest unavailable state. |
| `1.054` | Fake call | `PARTIAL_COVERAGE` | `1.13;13.2` | Tasks `1.13` and `13.2` remove the false fake-call alert in `QuickCheckInModal.tsx` and preserve `1.054` Fake Call; neither task explicitly covers actually launching the simulated incoming call from `QuickCheckInModal` `NEED_A_CALL`. |
| `1.055` | End date | `PARTIAL_COVERAGE` | `1.15;13.3` | Tasks `1.15` and `13.3` consolidate `DateModeSession` and update `1.055` End Date to allow ending without reaching home plus report link; Task `13.3` does not explicitly cover an explicit reached-home choice without a hardcoded positive response. |
| `1.057` | Trusted contacts | `PARTIAL_COVERAGE` | `1.8;1.15;12.1` | Tasks `1.8`, `1.15`, and `12.1` keep trusted contacts optional, consolidate `TrustedContact`, and support add/edit/remove with consent dispatch; Task `12.1` does not explicitly cover consent reconfirmation after contact edits. |
| `1.060` | SOS status | `PARTIAL_COVERAGE` | `1.13;12.3` | Tasks `1.13` and `12.3` prevent `DevLogAlertDispatcher` from faking `SENT` and add real SOS delivery status tracking; neither task explicitly covers provider submission acknowledgement timestamps, honest offline SMS cancellation handling, or preventing unverified delivery claims. |
| `1.062` | Report | `PARTIAL_COVERAGE` | `1.11;1.15;1.16;14.1` | Tasks `1.11`, `1.15`, `1.16`, and `14.1` split `BlockReport` into independent `SafetyReport` and `Block` and enable post-unmatch reporting; none of these tasks explicitly cover evidence upload on `1.062` Report. |
| `1.063` | Block confirmation | `PARTIAL_COVERAGE` | `1.11;1.15;1.16;14.1` | Tasks `1.11`, `1.15`, `1.16`, and `14.1` split `BlockReport` and enforce bidirectional blocking; none of these tasks explicitly cover the standalone `1.063` Block Confirmation UI with optional reporting. |
| `1.064` | Report status | `PARTIAL_COVERAGE` | `1.15;14.2` | Tasks `1.15` and `14.2` consolidate `SafetyReport` and implement `1.064` Report Status; Task `14.2` does not explicitly cover the required backend GET endpoint. |
| `1.065` | Appeal moderation | `PARTIAL_COVERAGE` | `14.2` | Task `14.2` implements `1.065` Appeal Moderation; Task `14.2` does not explicitly cover the moderation appeal submission API. |
| `1.066` | Private date feedback | `PARTIAL_COVERAGE` | `14.2` | Task `14.2` implements `1.066` Private Date Feedback; Task `14.2` does not explicitly cover End Date and Date History integration or the explicit `Skip` action. |
| `1.067` | Date history | `PARTIAL_COVERAGE` | `1.15;14.2` | Tasks `1.15` and `14.2` consolidate `DatePlan`/`DateModeSession` and implement `1.067` Date History; Task `14.2` does not explicitly cover the backend GET endpoint or post-date Report entry. |
| `1.068` | Me | `MAPPING_GAP` | `MAPPING_GAP` | No checklist task in Phase 15 explicitly updates the `1.068` Me hub to fix its broken Profile Preview link (which currently redirects completed users to `/home`). |
| `1.069` | Edit essentials | `PARTIAL_COVERAGE` | `15.1` | Task `15.1` covers frontend and backend implementation of Edit Essentials. However, the checklist does not explicitly specify the required `/profile/edit` endpoint field changes identified in the existing gap analysis. |
| `1.070` | Media manager | `PARTIAL_COVERAGE` | `15.1` | Task `15.1` implements post-onboarding `1.070` Media Manager (add/reorder/delete 1-4 photos, min 1); Task `15.1` does not explicitly cover removing the misleading existing subtitle or handling media-change reverification (pending `PD-018`). |
| `1.071` | Profile preview | `MAPPING_GAP` | `MAPPING_GAP` | No checklist task in Phase 15 explicitly fixes `1.071` Profile Preview post-onboarding accessibility, `Edit` action, and `Done` return navigation (currently redirects completed users to `/home` and routes `Looks good` to `/permissions`). |
| `1.075` | Personal details | `PARTIAL_COVERAGE` | `15.2` | Task `15.2` makes `1.075` Personal Details optional and skippable; Task `15.2` does not explicitly cover building a dedicated optional Personal Details screen separated from `AboutMeFlowModal`. |
| `1.076` | Settings | `MAPPING_GAP` | `MAPPING_GAP` | Phase 16 tasks `16.1`–`16.2` build destination settings screens, but no checklist task explicitly updates the `1.076` Settings hub navigation (Accessibility entry, dedicated Privacy/Notifications/Account routes, Export data, and Help links). |
| `1.077` | Privacy | `PARTIAL_COVERAGE` | `16.1` | Task `16.1` adds `visibility` and `lastActive` controls to `1.077` Privacy settings; Task `16.1` does not explicitly cover enforcing coarse distance. |
| `1.078` | Notifications | `PARTIAL_COVERAGE` | `16.1` | Task `16.1` adds `promotions` toggle and `quietHours` scheduling to `1.078` Notifications; Task `16.1` does not explicitly cover actual push delivery enforcement during quiet hours. |
| `1.079` | Accessibility | `PARTIAL_COVERAGE` | `16.1` | Task `16.1` implements `1.079` Accessibility settings UI and backend preferences; Task `16.1` does not explicitly cover actual theme, text-size, reduced-motion, contrast, and haptics integration. |
| `1.081` | Pause account | `PARTIAL_COVERAGE` | `1.9` | Task `1.9` enforces backend pause guards in `discovery.service.start()` and stops active `DiscoverySession` on pause; no Phase 16 checklist task covers the frontend pause-toggle error-recovery UI on `1.081`. |
| `1.082` | Export data | `PARTIAL_COVERAGE` | `16.2` | Task `16.2` and Phase 16 exit criteria cover `1.082` Export Data and fresh identity confirmation; neither explicitly covers the asynchronous export job (export format and expiry remain pending `PD-022`). |
| `1.083` | Delete account | `PARTIAL_COVERAGE` | `16.2` | Task `16.2` adds retention explanation and fresh identity confirmation on `1.083` Delete Account (preserving `PD-021` as pending); Task `16.2` does not explicitly cover persisting optional `exitReason`. |
| `1.084` | Unmatch | `PARTIAL_COVERAGE` | `1.11;14.1` | Tasks `1.11` and `14.1` preserve post-unmatch reporting on `1.084` Unmatch; neither task explicitly covers the optional unmatch reason UI. |
| `1.086` | Help center | `PARTIAL_COVERAGE` | `17.1` | Task `17.1` implements `1.086` Help Center; Task `17.1` does not explicitly cover FAQ and safety-help content or support navigation. |
| `1.087` | Support ticket | `PARTIAL_COVERAGE` | `17.1` | Task `17.1` implements `1.087` Support Ticket; Task `17.1` does not explicitly cover submission UI, backend API, and ticket status tracking (SLAs remain pending `PD-023`). |
| `1.089` | Service unavailable | `PARTIAL_COVERAGE` | `17.2` | Task `17.2` implements `1.089` Service Unavailable; Task `17.2` does not explicitly cover HTTP 503/outage routing or retry and support recovery actions. |
| `1.090` | Update required | `PARTIAL_COVERAGE` | `17.2` | Task `17.2` implements `1.090` Update Required; Task `17.2` does not explicitly cover the minimum-version check endpoint or the blocking update-required gate. |
| `1.092` | Loading / pending | `PARTIAL_COVERAGE` | `18.1` | Task `18.1` standardizes `1.092` Loading/Pending with idempotency and double-submit prevention; Task `18.1` does not explicitly cover safe cancellation behavior. |
| `1.093` | Error / offline | `PARTIAL_COVERAGE` | `18.1` | Task `18.1` standardizes `1.093` Error/Offline with draft retention; Task `18.1` does not explicitly cover plain-English error copy, retry behavior, or preserving safe input only. |
| `1.094` | Empty / denied | `PARTIAL_COVERAGE` | `18.1` | Task `18.1` builds the shared `1.094` Empty/Denied component; Task `18.1` does not explicitly cover explaining missing data/permissions or offering recovery actions across applicable screens. |
| `1.095` | Success / exit | `PARTIAL_COVERAGE` | `18.1` | Task `18.1` builds the shared `1.095` Success/Exit component; Task `18.1` does not explicitly cover confirmed-success-only gating, undo when safe, or return navigation. |

### Unreferenced Checklist Tasks

- **Implementation Tasks (Phases 1–18, 3 tasks):**
  - `1.18` (Migration & Compatibility Plan): Cross-cutting schema/API compatibility, dual-read, backfill, and rollback planning rather than a single user story.
  - `1.19` (Frontend ESLint Baseline): Repository-wide pre-existing ESLint cleanup in `frontend/src/`.
  - `1.20` (Phase 1 Regression Suite): Phase-level static-check and safeguard test verification gate.
- **QA & Deployment Tasks (Phases 19–20, 6 tasks):**
  - `19.1`, `19.2`, `19.3`, `20.1`, `20.2`, `20.3`: Release-wide QA regression, physical device passes, RTM QA sign-off, production env/index verification, and release tagging (intentionally excluded from per-story implementation mapping).

---

## 1C. Boundary Test Traceability (Phase 0.3C-3 / 0.3E-1)

- **Current Unresolved Reverse Association Discrepancies:** **0** *(verified across Documents `08`, `11`, `18`, and `acceptance-tests/*.md`: `73` direct + `46` supplementary = `119` combined associations across `77` mapped stories and `18` unmapped stories).*

### Rejected Supplementary Boundary Candidates (26 of 72)

| Story ID | Rejected Boundary ID | Reason for Exclusion |
|---|---|---|
| `1.001` | `TC-BND-046` | `Welcome` is a method-picker hub with no form submission. |
| `1.006` | `TC-BND-047` | `TC-BND-047` explicitly tests restart during verification or planning, not `Reset password` (`1.006`). |
| `1.008` | `TC-BND-047` | `TC-BND-047` explicitly tests restart during verification or planning, not `Device sessions` (`1.008`). |
| `1.013` | `TC-BND-011` | `TC-BND-011` tests Location permission denied (`1.021`/`1.022`), not Camera permission (`1.013`). |
| `1.019` | `TC-BND-007` | `TC-BND-007` tests Pending verification blocking discovery (`1.016`); `1.019` is post-approval. |
| `1.040` | `TC-BND-024` | `TC-BND-024` tests pending submitted invitation (`1.042`/`1.043`), not earlier time/activity/budget selection (`1.040`). |
| `1.047` | `TC-BND-030` | `TC-BND-030` verifies mutual plan confirmation (`1.046`), not listing/rescheduling on `Upcoming dates` (`1.047`). |
| `1.048` | `TC-BND-030` | `TC-BND-030` verifies mutual plan confirmation, not `Directions` (`1.048`). |
| `1.049` | `TC-BND-030` | `TC-BND-030` verifies mutual plan confirmation, not `Arrival status` (`1.049`). |
| `1.054` | `TC-BND-046` | `Fake Call` is a local client-side simulation with no network submission. |
| `1.060` | `TC-BND-039` | `TC-BND-039` tests public safety-link expiry (`1.061`), not SOS delivery status (`1.060`). |
| `1.060` | `TC-BND-040` | `TC-BND-040` tests public safety-link revocation (`1.061`), not SOS delivery status (`1.060`). |
| `1.063` | `TC-BND-042` | `TC-BND-042` tests reporting after unmatch (`1.062`/`1.084`), not standalone Block Confirmation (`1.063`). |
| `1.064` | `TC-BND-042` | `TC-BND-042` verifies post-unmatch reporting, not `Report status` retrieval (`1.064`). |
| `1.065` | `TC-BND-042` | `1.065` is appealing a moderation decision, not post-unmatch reporting. |
| `1.066` | `TC-BND-041` | `TC-BND-041` verifies ending date without reaching home (`1.055`), not `Private date feedback` (`1.066`). |
| `1.068` | `TC-BND-046` | `Me` (`1.068`) is a stateless navigation hub with no form submission. |
| `1.071` | `TC-BND-006` | `TC-BND-006` verifies skipping optional profile sections (`1.072`–`1.075`), not `Profile preview` rendering (`1.071`). |
| `1.076` | `TC-BND-046` | `Settings` (`1.076`) is a stateless navigation hub with no form submission. |
| `1.077` | `TC-BND-043` | `TC-BND-043` tests Account Pause (`1.081`), not Privacy settings toggles (`1.077`). |
| `1.080` | `TC-BND-018` | `TC-BND-018` verifies bidirectional block exclusion in discovery/likes/chat, not viewing/unblocking on `Blocked list` (`1.080`). |
| `1.085` | `TC-BND-047` | `TC-BND-047` tests pending-workflow recovery on restart, not Log out confirmation (`1.085`). |
| `1.086` | `TC-BND-046` | `Help Center` (`1.086`) is a read-only FAQ/help hub with no form submission. |
| `1.089` | `TC-BND-046` | `TC-BND-046` tests client network-failure submission recovery (`1.088`/`1.093`), not HTTP `503` server outage (`1.089`). |
| `1.090` | `TC-BND-046` | `1.090` is a blocking minimum-version gate, not an in-form network submission failure. |
| `1.095` | `TC-BND-046` | `1.095` is confirmed success/exit, which must not render on network failure (`TC-BND-046`). |

### Historical Reverse Association Discrepancies (Resolved in Phase 0.3D-1)

- `1.022` -> `TC-BND-011` *(resolved: `TC-1.022` in Doc `18` and `06_HOME_AND_LOCATION.md` now includes `TC-BND-011`)*.
- `1.081` -> `TC-BND-017` *(resolved: `TC-1.081` in Doc `18` and `21_ACCOUNT_CONTROLS.md` now includes `TC-BND-017`)*.
- `1.088` -> `TC-BND-013` *(resolved: `TC-1.088` in Doc `18` and `23_RECOVERY_AND_SERVICE.md` now includes `TC-BND-013`)*.

### Current Stories Without Boundary Mappings (`NO_BOUNDARY_MAPPING` — 18 Stories)

- **Stateless navigation/selection hubs (primary acceptance test sufficient):** `1.001` (Welcome), `1.068` (Me), `1.076` (Settings), `1.086` (Help center).
- **Other stories without boundary mappings (primary tests verified/enhanced in Phase 0.3E-1; `1.064` pending `PD-020`):** `1.008` (Device sessions), `1.013` (Camera permission), `1.019` (Verified), `1.040` (Meet now or later), `1.047` (Upcoming dates), `1.048` (Directions), `1.054` (Fake call), `1.064` (Report status), `1.065` (Appeal moderation), `1.066` (Private date feedback), `1.071` (Profile preview), `1.080` (Blocked list), `1.085` (Log out), `1.095` (Success / exit).

*(Superseded historical Phase 0.3C-3A snapshot: `23` stories were unmapped prior to Phase 0.3E-1; the `5` stories `1.006 -> TC-BND-049`, `1.049 -> TC-BND-050`, `1.077 -> TC-BND-051`, `1.089 -> TC-BND-052`, and `1.090 -> TC-BND-053` are now `DIRECT_ONLY`.)*

---

## 2. Workflow-to-Phase Coverage Map

| Workflow | Screen IDs | Flowbook Page | User Stories Pages | Target Phase(s) |
|---|---|---|---|---|
| Account access | `1.001`–`1.004` | 3 | 3–4 | Phase 2 |
| Account recovery | `1.005`–`1.008` | 4 | 5–6 | Phase 2 |
| Eligibility | `1.009`–`1.012` | 5 | 7–8 | Phase 3 |
| Verification | `1.013`–`1.016` | 6 | 9–10 | Phase 4 |
| Verification recovery | `1.017`–`1.019` | 7 | 11–12 | Phase 4 |
| Home and location | `1.020`–`1.023` | 8 | 13–14 | Phase 5 |
| Intent and availability | `1.024`–`1.027` | 9 | 15–16 | Phase 6 |
| Discovery | `1.028`–`1.031` | 10 | 17–18 | Phase 7 |
| Discovery controls | `1.032`–`1.035` | 11 | 19–20 | Phase 7, Phase 8 |
| Chat | `1.036`–`1.039` | 12 | 21–22 | Phase 9 |
| Planning | `1.040`–`1.043` | 13 | 23–24 | Phase 10 |
| Planning branches | `1.044`–`1.047` | 14 | 25–26 | Phase 10 |
| Arrival | `1.048`–`1.051` | 15 | 27–28 | Phase 11 |
| Date Mode | `1.052`–`1.055` | 16 | 29–30 | Phase 13 |
| Safety | `1.056`–`1.059` | 17 | 31–32 | Phase 12 |
| Safety recovery | `1.060`–`1.063` | 18 | 33–34 | Phase 12, Phase 14 |
| Moderation and feedback | `1.064`–`1.067` | 19 | 35–36 | Phase 14 |
| Profile | `1.068`–`1.071` | 20 | 37–38 | Phase 15 |
| Optional profile | `1.072`–`1.075` | 21 | 39–40 | Phase 15 |
| Settings | `1.076`–`1.079` | 22 | 41–42 | Phase 16 |
| Account controls | `1.080`–`1.083` | 23 | 43–44 | Phase 16 |
| Exit and support | `1.084`–`1.087` | 24 | 45–46 | Phase 14, Phase 16, Phase 17 |
| Recovery and service | `1.088`–`1.091` | 25 | 47–48 | Phase 17 |
| Shared recovery states | `1.092`–`1.095` | 26 | 49–50 | Phase 18 |

For full per-story column details (endpoints, files, entities, state machines, test status, and notes), see [08_REQUIREMENTS_TRACEABILITY_MATRIX.csv](./08_REQUIREMENTS_TRACEABILITY_MATRIX.csv).
