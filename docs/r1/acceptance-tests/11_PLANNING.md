# Acceptance Tests — Workflow 11: Planning

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

## TC-1.040 — Meet now or later (`1.040`)

- **Test Case ID:** `TC-1.040`
- **Related User Story ID:** `1.040` (Flowbook p. 13, User Stories p. 23)
- **Workflow:** Planning
- **Test Case Name:** Verify Meet now or later core workflow and recovery behavior
- **Objective:** Validate that Meet now or later fulfills: Choose time/activity/budget for date plan.
- **Priority:** `P1` | **Target Phase:** Phase 10
- **Preconditions:** Test user meets prerequisite workflow state (1.038); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/dates/*;/api/v1/meetup/*`.
- **Step-by-Step User Actions:**
  1. Navigate to `PlanDateScreen;MeetNowScreen` (`1.040`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Meet now or later`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/dates/*;/api/v1/meetup/*` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DatePlan` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Date Proposal`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Date Proposal` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Unified time/activity/budget screen
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.041 — Venue options (`1.041`)

- **Test Case ID:** `TC-1.041`
- **Related User Story ID:** `1.041` (Flowbook p. 13, User Stories p. 23)
- **Workflow:** Planning
- **Test Case Name:** Verify Venue options core workflow and recovery behavior
- **Objective:** Validate that Venue options fulfills: Show real public venues with hours/accessibility/directions.
- **Priority:** `P0` | **Target Phase:** Phase 10
- **Preconditions:** Test user meets prerequisite workflow state (1.040;PD-010); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/meetup/suggest;/api/v1/dates/spots`.
- **Step-by-Step User Actions:**
  1. Navigate to `MeetNowScreen;PlanDateScreen` (`1.041`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Venue options`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/meetup/suggest;/api/v1/dates/spots` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DatePlan` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Date Proposal`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Date Proposal` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/meetup/suggest)
- **Missing Test Coverage:** Real venue provider status/hours/accessibility; fail closed if unavailable
- **Linked Decisions / Risks:** Decisions: `PD-010` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.042 — Date proposal (`1.042`)

- **Test Case ID:** `TC-1.042`
- **Related User Story ID:** `1.042` (Flowbook p. 13, User Stories p. 24)
- **Workflow:** Planning
- **Test Case Name:** Verify Date proposal core workflow and recovery behavior
- **Objective:** Validate that Date proposal fulfills: Review time/venue and send invite (not auto-confirmed).
- **Priority:** `P1` | **Target Phase:** Phase 10
- **Preconditions:** Test user meets prerequisite workflow state (1.041;PD-008); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/dates/invite;/api/v1/meetup/confirm`.
- **Step-by-Step User Actions:**
  1. Navigate to `PlanDateScreen;MeetNowScreen` (`1.042`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Date proposal`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/dates/invite;/api/v1/meetup/confirm` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DatePlan` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Date Proposal`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Date Proposal` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Unified proposal review before send
- **Linked Decisions / Risks:** Decisions: `PD-008` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.043 — Incoming invite (`1.043`)

- **Test Case ID:** `TC-1.043`
- **Related User Story ID:** `1.043` (Flowbook p. 13, User Stories p. 24)
- **Workflow:** Planning
- **Test Case Name:** Verify Incoming invite core workflow and recovery behavior
- **Objective:** Validate that Incoming invite fulfills: Accept/counter/decline incoming date invite.
- **Priority:** `P1` | **Target Phase:** Phase 10
- **Preconditions:** Test user meets prerequisite workflow state (1.042); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/dates/:dateId/respond`.
- **Step-by-Step User Actions:**
  1. Navigate to `Proposed Incoming invite screen` (`1.043`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Incoming invite`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/dates/:dateId/respond` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DatePlan` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Date Proposal`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Date Proposal` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Dedicated incoming invite UI screen/modal
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`
