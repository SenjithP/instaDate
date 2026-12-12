# Acceptance Tests — Workflow 16: Safety recovery

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

## TC-1.060 — SOS status (`1.060`)

- **Test Case ID:** `TC-1.060`
- **Related User Story ID:** `1.060` (Flowbook p. 18, User Stories p. 33)
- **Workflow:** Safety recovery
- **Test Case Name:** Verify SOS status core workflow and recovery behavior
- **Objective:** Validate that SOS status fulfills: Show real Sent/failed status + offline SMS/call fallback.
- **Priority:** `P0` | **Target Phase:** Phase 12
- **Preconditions:** Test user meets prerequisite workflow state (1.059;PD-013); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/sos/trigger;/api/v1/sos/:id/location`.
- **Step-by-Step User Actions:**
  1. Navigate to `DateModeScreen` (`1.060`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `SOS status`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/sos/trigger;/api/v1/sos/:id/location` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `SosEvent` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`SOS Delivery`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `SOS Delivery` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end, Device
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (mock alert dispatcher)
- **Missing Test Coverage:** Real delivery status tracking; never show false success
- **Linked Decisions / Risks:** Decisions: `PD-013;PD-014` | Risks: `TR-002;TR-003`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.061 — Live safety link (`1.061`)

- **Test Case ID:** `TC-1.061`
- **Related User Story ID:** `1.061` (Flowbook p. 18, User Stories p. 33)
- **Workflow:** Safety recovery
- **Test Case Name:** Verify Live safety link core workflow and recovery behavior
- **Objective:** Validate that Live safety link fulfills: Show link expiry/delivery status and revoke sharing.
- **Priority:** `P0` | **Target Phase:** Phase 12
- **Preconditions:** Test user meets prerequisite workflow state (1.058;1.060;PD-015); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/sos/live/:token;/api/v1/sos/cancel`.
- **Step-by-Step User Actions:**
  1. Navigate to `Proposed Live safety link screen` (`1.061`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Live safety link`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/sos/live/:token;/api/v1/sos/cancel` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `SosEvent;DatePlanShare` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Safety Link`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Safety Link` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/sos/live/:token HTML)
- **Missing Test Coverage:** Revoke share-date links + link expiry + dynamic emergency number
- **Linked Decisions / Risks:** Decisions: `PD-015` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.062 — Report (`1.062`)

- **Test Case ID:** `TC-1.062`
- **Related User Story ID:** `1.062` (Flowbook p. 18, User Stories p. 34)
- **Workflow:** Safety recovery
- **Test Case Name:** Verify Report core workflow and recovery behavior
- **Objective:** Validate that Report fulfills: Submit report with reason/evidence including post-unmatch.
- **Priority:** `P0` | **Target Phase:** Phase 14
- **Preconditions:** Test user meets prerequisite workflow state (1.039;1.084); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/safety/report-block`.
- **Step-by-Step User Actions:**
  1. Navigate to `ReportBlockScreen` (`1.062`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Report`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/safety/report-block` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `SafetyReport` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Report & Moderation`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Report & Moderation` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (/safety/report-block — coupled)
- **Missing Test Coverage:** Decouple from block + evidence upload + post-unmatch report entry
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `TR-009`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.063 — Block confirmation (`1.063`)

- **Test Case ID:** `TC-1.063`
- **Related User Story ID:** `1.063` (Flowbook p. 18, User Stories p. 34)
- **Workflow:** Safety recovery
- **Test Case Name:** Verify Block confirmation core workflow and recovery behavior
- **Objective:** Validate that Block confirmation fulfills: Confirm block to stop contact/discovery with optional report.
- **Priority:** `P0` | **Target Phase:** Phase 14
- **Preconditions:** Test user meets prerequisite workflow state (1.062); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/safety/report-block`.
- **Step-by-Step User Actions:**
  1. Navigate to `ReportBlockScreen` (`1.063`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Block confirmation`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/safety/report-block` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `Block` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Block & Unblock`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Block & Unblock` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Standalone block confirmation screen with optional report
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `TR-009`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`
