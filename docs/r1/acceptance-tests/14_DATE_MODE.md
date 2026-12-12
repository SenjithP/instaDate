# Acceptance Tests — Workflow 14: Date Mode

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

## TC-1.052 — Date Mode (`1.052`)

- **Test Case ID:** `TC-1.052`
- **Related User Story ID:** `1.052` (Flowbook p. 16, User Stories p. 29)
- **Workflow:** Date Mode
- **Test Case Name:** Verify Date Mode core workflow and recovery behavior
- **Objective:** Validate that Date Mode fulfills: Explicitly Start date and access safety tools or end date.
- **Priority:** `P0` | **Target Phase:** Phase 13
- **Preconditions:** Test user meets prerequisite workflow state (1.049); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/meetup/confirm`.
- **Step-by-Step User Actions:**
  1. Navigate to `DateModeScreen` (`1.052`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Date Mode`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/meetup/confirm` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DateModeSession` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Date Mode`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Date Mode` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (auto DATE_MODE_ACTIVE — must fix)
- **Missing Test Coverage:** Explicit Start date button and state transition
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `TR-008;TR-010`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.053 — 20-minute check-in (`1.053`)

- **Test Case ID:** `TC-1.053`
- **Related User Story ID:** `1.053` (Flowbook p. 16, User Stories p. 29)
- **Workflow:** Date Mode
- **Test Case Name:** Verify 20-minute check-in core workflow and recovery behavior
- **Objective:** Validate that 20-minute check-in fulfills: Respond All good / fake call / need help to 20m check-in.
- **Priority:** `P0` | **Target Phase:** Phase 13
- **Preconditions:** Test user meets prerequisite workflow state (1.052;PD-017); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/meetup/:meetupId/checkin`.
- **Step-by-Step User Actions:**
  1. Navigate to `DateModeScreen` (`1.053`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `20-minute check-in`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/meetup/:meetupId/checkin` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DateModeSession` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Safety Check-in`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Safety Check-in` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (checkin & sweep)
- **Missing Test Coverage:** Stop auto-recording ALL_GOOD on snooze; record UNANSWERED
- **Linked Decisions / Risks:** Decisions: `PD-017` | Risks: `TR-001`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.054 — Fake call (`1.054`)

- **Test Case ID:** `TC-1.054`
- **Related User Story ID:** `1.054` (Flowbook p. 16, User Stories p. 30)
- **Workflow:** Date Mode
- **Test Case Name:** Verify Fake call core workflow and recovery behavior
- **Objective:** Validate that Fake call fulfills: Trigger or dismiss simulated incoming call.
- **Priority:** `P1` | **Target Phase:** Phase 13
- **Preconditions:** Test user meets prerequisite workflow state (1.052); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `Client-only / proposed API`.
- **Step-by-Step User Actions:**
  1. Navigate to `DateModeScreen` (`1.054`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Fake call`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `Client-only / proposed API` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `NOT_APPLICABLE` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Safety Check-in`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Safety Check-in` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** None
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.055 — End date (`1.055`)

- **Test Case ID:** `TC-1.055`
- **Related User Story ID:** `1.055` (Flowbook p. 16, User Stories p. 30)
- **Workflow:** Date Mode
- **Test Case Name:** Verify End date core workflow and recovery behavior
- **Objective:** Validate that End date fulfills: Confirm completion or leave with report access.
- **Priority:** `P1` | **Target Phase:** Phase 13
- **Preconditions:** Test user meets prerequisite workflow state (1.052); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/meetup/:meetupId/end`.
- **Step-by-Step User Actions:**
  1. Navigate to `DateModeScreen` (`1.055`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `End date`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/meetup/:meetupId/end` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DateModeSession;DatePlan` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Date Mode`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Date Mode` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Explicit reached-home toggle (not hardcoded true) + direct report link
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`
