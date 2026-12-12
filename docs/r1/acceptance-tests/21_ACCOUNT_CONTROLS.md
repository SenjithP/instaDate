# Acceptance Tests — Workflow 21: Account controls

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

## TC-1.080 — Blocked list (`1.080`)

- **Test Case ID:** `TC-1.080`
- **Related User Story ID:** `1.080` (Flowbook p. 23, User Stories p. 43)
- **Workflow:** Account controls
- **Test Case Name:** Verify Blocked list core workflow and recovery behavior
- **Objective:** Validate that Blocked list fulfills: View blocked users and unblock with confirmation.
- **Priority:** `P1` | **Target Phase:** Phase 16
- **Preconditions:** Test user meets prerequisite workflow state (1.076); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/safety/blocked;/api/v1/safety/blocked/:targetUserId`.
- **Step-by-Step User Actions:**
  1. Navigate to `SafetyCenterScreen` (`1.080`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Blocked list`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/safety/blocked;/api/v1/safety/blocked/:targetUserId` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `Block` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Block & Unblock`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Block & Unblock` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (/safety/blocked)
- **Missing Test Coverage:** Confirmation dialog before unblocking
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.081 — Pause account (`1.081`)

- **Test Case ID:** `TC-1.081`
- **Related User Story ID:** `1.081` (Flowbook p. 23, User Stories p. 43)
- **Workflow:** Account controls
- **Test Case Name:** Verify Pause account core workflow and recovery behavior
- **Objective:** Validate that Pause account fulfills: Hide from discovery while retaining existing chats.
- **Priority:** `P1` | **Target Phase:** Phase 16
- **Preconditions:** Test user meets prerequisite workflow state (1.076); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/settings`.
- **Step-by-Step User Actions:**
  1. Navigate to `ProfileSettingsScreen` (`1.081`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Pause account`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/settings` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `User;DiscoverySession` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Account Pause`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Account Pause` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (settings pause)
- **Missing Test Coverage:** Pause guard inside discovery.service.start(); stop active DiscoverySession on pause; error recovery UI on toggle failure
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `TR-016`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.082 — Export data (`1.082`)

- **Test Case ID:** `TC-1.082`
- **Related User Story ID:** `1.082` (Flowbook p. 23, User Stories p. 44)
- **Workflow:** Account controls
- **Test Case Name:** Verify Export data core workflow and recovery behavior
- **Objective:** Validate that Export data fulfills: Request personal data export with identity confirmation.
- **Priority:** `P1` | **Target Phase:** Phase 16
- **Preconditions:** Test user meets prerequisite workflow state (1.076;PD-022); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `Client-only / proposed API`.
- **Step-by-Step User Actions:**
  1. Navigate to `Proposed Export data screen` (`1.082`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Export data`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `Client-only / proposed API` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DataExportRequest` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Data Export`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Data Export` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Export data screen + identity confirmation + async export job
- **Linked Decisions / Risks:** Decisions: `PD-022` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.083 — Delete account (`1.083`)

- **Test Case ID:** `TC-1.083`
- **Related User Story ID:** `1.083` (Flowbook p. 23, User Stories p. 44)
- **Workflow:** Account controls
- **Test Case Name:** Verify Delete account core workflow and recovery behavior
- **Objective:** Validate that Delete account fulfills: Explain retention + confirm identity + delete or cancel.
- **Priority:** `P0` | **Target Phase:** Phase 16
- **Preconditions:** Test user meets prerequisite workflow state (1.076;PD-021); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/settings/account`.
- **Step-by-Step User Actions:**
  1. Navigate to `ProfileSettingsScreen` (`1.083`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Delete account`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/settings/account` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `User;RefreshSession` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Account Deletion`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Account Deletion` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (settings/account DELETE)
- **Missing Test Coverage:** Retention explanation + identity re-confirmation + persist exitReason
- **Linked Decisions / Risks:** Decisions: `PD-021` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`
