# Acceptance Tests — Workflow 16: Safety recovery

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-060"></a>
## TC-1.060 — SOS status (`1.060`)

- **Test Case ID:** `TC-1.060`
- **Related User Story:** `1.060` — SOS status
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 18; `MeetNow_R1_User_Stories.pdf` p. 33
- **Workflow:** Safety recovery
- **Test Case Name:** Verify SOS status behavior, validations, and recovery
- **Specific Test Objective:** Show real Sent/failed status + offline SMS/call fallback
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E, Device | **Implementation Phase:** Phase 12
- **Preconditions:** User completed 2.5s SOS hold (`1.059`); **isolated test providers only** (NO real SMS/calls).
- **Concrete Test Data:** Mock provider outcomes: `SENT`, `FAILED` (`503`), offline airplane mode, SMS composer cancelled.
- **Exact Entry Point:** SOS status (`1.060`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Observe UI while provider response is in flight. | Shows `Pending` / submitting — never claims `"Sent"` before confirmation. |
| 2 | Simulate mock provider ACK. | Status displays `Sent` with timestamp and link to `1.061`. |
| 3 | Simulate mock provider failure (`503`). | Status displays **`Failed`** (never `Sent`) with `Retry`, `offline SMS if supported`, and regional emergency call button. |
| 4 | Simulate offline SMS composer opened then **cancelled** by user. | Status does **NOT** report SOS as sent; retains `Retry` and `Call` options. |
| 5 | Test with 0 trusted contacts and no GPS fix. | Honest status shown; regional emergency call option remains immediately usable. |

- **Expected Final UI State:** Honest delivery status shown; user can retry, use offline SMS, call local emergency, or cancel safely.
- **Expected Frontend Navigation:** Origin: `1.059` SOS after 2.5s hold. View live link: opens `1.061`. `I am safe / Cancel`: cancels SOS and returns to origin. Retry/Offline SMS/Call: stays on `1.060` with honest status.
- **Expected Backend Behavior:** Tracks real `deliveryStatus` (`PENDING`/`SENT`/`FAILED`/`OFFLINE_SMS`) and `deliveryAttempts[]` (`PD-013`).
- **Expected Database Changes:** Updates `SosEvent.deliveryStatus` accurately; distinguishes attempted submission from confirmed delivery.
- **Expected Real-Time Behavior:** Stop/cancel immediately transitions `SosEvent.status=CANCELLED` and revokes live link.
- **Specific Validation Rules:** Show `SENT` only upon confirmed provider submission ACK with timestamp (`PD-013` pending); keep cancelled offline SMS as `FAILED` and never falsely claim delivery.
- **Privacy & Consent Expectations:** Never promises help has been dispatched; no real emergency calls placed in test.
- **Story-Specific Negative Scenarios:** Provider timeout; cancelled SMS draft; false-alarm cancel.
- **Story-Specific Cancellation Behavior:** `I'm safe / Cancel` revokes live tracking link immediately.
- **Story-Specific Failure & Recovery:** Retry re-attempts delivery without duplicating `SosEvent`.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (mock alert dispatcher)
- **Missing Automated Coverage:** Real delivery status tracking; never show false success
- **Related Boundary Test IDs:** [TC-BND-037](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-037); [TC-BND-038](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-038)
- **Related Product Decisions:** `PD-013;PD-014` | **Related Technical Risks:** `TR-002;TR-003`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-061"></a>
## TC-1.061 — Live safety link (`1.061`)

- **Test Case ID:** `TC-1.061`
- **Related User Story:** `1.061` — Live safety link
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 18; `MeetNow_R1_User_Stories.pdf` p. 33
- **Workflow:** Safety recovery
- **Test Case Name:** Verify Live safety link behavior, validations, and recovery
- **Specific Test Objective:** Show link expiry/delivery status and revoke sharing
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 12
- **Preconditions:** Active `SosEvent` or `DatePlanShare` link created (`1.058`/`1.060`).
- **Concrete Test Data:** Active token; revoked token; expired token; invalid token `bad-token`.
- **Exact Entry Point:** Live safety link (`1.061`) and public token endpoint.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Fetch active token. | Displays delivery status, expiry time, and location/plan data. |
| 2 | Tap `Stop sharing` (revoke). | Immediately marks link `REVOKED`. |
| 3 | Fetch revoked, expired, or invalid token. | Returns `410`/`404` and renders **zero** coordinates or plan details. |

- **Expected Final UI State:** Active link controlled cleanly; terminated link inaccessible.
- **Expected Frontend Navigation:** Origin: `1.058` Share date plan, `1.060` SOS status, or public share URL. Stop sharing: revokes link immediately (`410`). Back: returns to `1.058`/`1.060`.
- **Expected Backend Behavior:** Checks `status === ACTIVE && now < expiresAt` **before** reading/returning sensitive coordinates.
- **Expected Database Changes:** Updates `status=REVOKED` and `revokedAt`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Enforce `status === ACTIVE && now < expiresAt` (`PD-015`/`PD-016` pending) BEFORE reading or returning coordinates/plan details; return `410 Gone` if revoked or expired.
- **Privacy & Consent Expectations:** Terminated links never leak cached coordinates.
- **Story-Specific Negative Scenarios:** Missing/malformed token returns safe generic 404.
- **Story-Specific Cancellation Behavior:** `Stop sharing` takes effect immediately.
- **Story-Specific Failure & Recovery:** Offline revoke disables local sharing state and retries server revoke.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/sos/live/:token HTML)
- **Missing Automated Coverage:** Revoke share-date links + link expiry + dynamic emergency number
- **Related Boundary Test IDs:** [TC-BND-039](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-039); [TC-BND-040](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-040)
- **Related Product Decisions:** `PD-015` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-062"></a>
## TC-1.062 — Report (`1.062`)

- **Test Case ID:** `TC-1.062`
- **Related User Story:** `1.062` — Report
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 18; `MeetNow_R1_User_Stories.pdf` p. 34
- **Workflow:** Safety recovery
- **Test Case Name:** Verify Report behavior, validations, and recovery
- **Specific Test Objective:** Submit report with reason/evidence including post-unmatch
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 14
- **Preconditions:** User opens Report (`1.062`) from Profile, Chat, Date Mode, Date History, or **after unmatching (`1.084`)**.
- **Concrete Test Data:** Reason `Unsafe`, details `"Refused to leave table"`, optional evidence screenshot.
- **Exact Entry Point:** Report (`1.062`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Submit report **without** checking Block. | Creates `SafetyReport(status=RECEIVED)` — target user is **NOT** blocked. |
| 2 | Unmatch User B (`1.084`), then open Report from Date History / Unmatch flow. | Report submission succeeds cleanly post-unmatch. |
| 3 | Verify from User B perspective. | User B sees **zero** indication of reporter identity or report details. |

- **Expected Final UI State:** Report recorded (`RECEIVED`); optional link to `1.064` status.
- **Expected Frontend Navigation:** Origin: `1.029`, `1.039`, `1.052`, `1.055`, `1.056`, `1.067`, or `1.084`. Submit: records report and routes to `1.064` Report status or originating screen. Back/Cancel: returns without submitting.
- **Expected Backend Behavior:** Proposed decoupled `POST /api/v1/safety/reports` writes `SafetyReport` independently from `Block`.
- **Expected Database Changes:** Inserts `SafetyReport` referencing `reportedUserId` and optional `matchId`/`datePlanId`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Validate report reason and optional evidence; keep reporter identity confidential, allow reporting without blocking, and support post-unmatch reporting.
- **Privacy & Consent Expectations:** Reporter identity strictly confidential.
- **Story-Specific Negative Scenarios:** Empty reason rejected; duplicate rapid submit prevented.
- **Story-Specific Cancellation Behavior:** Back discards unsaved draft.
- **Story-Specific Failure & Recovery:** Offline submit keeps reason & details draft with Retry (`1.093`).
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (/safety/report-block — coupled)
- **Missing Automated Coverage:** Decouple from block + evidence upload + post-unmatch report entry
- **Related Boundary Test IDs:** [TC-BND-042](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-042)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-009`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-063"></a>
## TC-1.063 — Block confirmation (`1.063`)

- **Test Case ID:** `TC-1.063`
- **Related User Story:** `1.063` — Block confirmation
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 18; `MeetNow_R1_User_Stories.pdf` p. 34
- **Workflow:** Safety recovery
- **Test Case Name:** Verify Block confirmation behavior, validations, and recovery
- **Specific Test Objective:** Confirm block to stop contact/discovery with optional report
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 14
- **Preconditions:** User selects Block from Chat (`1.039`), Profile (`1.029`), or Safety Center.
- **Concrete Test Data:** Target User B; optional report unchecked.
- **Exact Entry Point:** Block confirmation (`1.063`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect confirmation screen. | States blocking stops contact and hides discovery; `report` is clearly **optional**. |
| 2 | Tap `Block` without submitting a report. | Creates `Block` record only (zero `SafetyReport` created). |
| 3 | Attempt discovery, Likes, and chat between A and B in both directions. | All blocked immediately; any active compass sharing revoked. |

- **Expected Final UI State:** User B immediately hidden in both directions.
- **Expected Frontend Navigation:** Origin: `1.039` Chat options, `1.029` Profile, or `1.056` Safety center. Confirm block: enforces block and returns to `1.037` Chats / `1.020` Home (optional Report opens `1.062`). Cancel: returns to origin.
- **Expected Backend Behavior:** Proposed decoupled `POST /api/v1/safety/blocks` creates `Block`, revokes compass, closes match.
- **Expected Database Changes:** Inserts `Block(actorUserId, targetUserId)` without requiring `SafetyReport`.
- **Expected Real-Time Behavior:** Emits `location_share_stopped` if compass was active.
- **Specific Validation Rules:** Require explicit confirmation before creating `Block` record; keep reporting optional and enforce immediate bidirectional discovery/chat/compass blocking.
- **Privacy & Consent Expectations:** Silent block; target not given reporter details.
- **Story-Specific Negative Scenarios:** Blocking already-blocked user is idempotent.
- **Story-Specific Cancellation Behavior:** Back/Cancel leaves relationship unchanged.
- **Story-Specific Failure & Recovery:** Network failure does not show blocked confirmation; offers Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Standalone block confirmation screen with optional report
- **Related Boundary Test IDs:** [TC-BND-018](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-018)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-009`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
