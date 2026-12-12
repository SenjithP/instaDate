# Acceptance Tests — Workflow 09: Discovery controls

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

## TC-1.032 — Live session ended (`1.032`)

- **Test Case ID:** `TC-1.032`
- **Related User Story ID:** `1.032` (Flowbook p. 11, User Stories p. 19)
- **Workflow:** Discovery controls
- **Test Case Name:** Verify Live session ended core workflow and recovery behavior
- **Objective:** Validate that Live session ended fulfills: Restart Live session or remain offline after expiry/stop.
- **Priority:** `P1` | **Target Phase:** Phase 7
- **Preconditions:** Test user meets prerequisite workflow state (1.028); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/discovery/extend;/api/v1/discovery/stop`.
- **Step-by-Step User Actions:**
  1. Navigate to `HomeControlCentreScreen` (`1.032`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Live session ended`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/discovery/extend;/api/v1/discovery/stop` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DiscoverySession` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Discovery Session`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Discovery Session` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Dedicated Live session ended screen with Restart/Remain offline
- **Linked Decisions / Risks:** Decisions: `PD-025` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.033 — Likes (`1.033`)

- **Test Case ID:** `TC-1.033`
- **Related User Story ID:** `1.033` (Flowbook p. 11, User Stories p. 19)
- **Workflow:** Discovery controls
- **Test Case Name:** Verify Likes core workflow and recovery behavior
- **Objective:** Validate that Likes fulfills: Free access to incoming interests with mutual eligibility.
- **Priority:** `P0` | **Target Phase:** Phase 8
- **Preconditions:** Test user meets prerequisite workflow state (1.029); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/likes`.
- **Step-by-Step User Actions:**
  1. Navigate to `LikesScreen` (`1.033`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Likes`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/likes` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `Interest` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Pending Interest`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Pending Interest` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (legacy blurred /likes — must ungate)
- **Missing Test Coverage:** Unhide Likes tab + remove premium blur gate + <=3 km check
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `TR-013`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.034 — Interest sent (`1.034`)

- **Test Case ID:** `TC-1.034`
- **Related User Story ID:** `1.034` (Flowbook p. 11, User Stories p. 20)
- **Workflow:** Discovery controls
- **Test Case Name:** Verify Interest sent core workflow and recovery behavior
- **Objective:** Validate that Interest sent fulfills: 15-minute pending timer with withdraw option.
- **Priority:** `P0` | **Target Phase:** Phase 8
- **Preconditions:** Test user meets prerequisite workflow state (1.029); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/interest`.
- **Step-by-Step User Actions:**
  1. Navigate to `ProximityRadarScreen` (`1.034`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Interest sent`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/interest` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `Interest` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Pending Interest`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Pending Interest` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (30m interest expiry — update to 15m)
- **Missing Test Coverage:** 15-min TTL (not 30-min) + withdraw endpoint and UI
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `TR-011`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.035 — Interest expired (`1.035`)

- **Test Case ID:** `TC-1.035`
- **Related User Story ID:** `1.035` (Flowbook p. 11, User Stories p. 20)
- **Workflow:** Discovery controls
- **Test Case Name:** Verify Interest expired core workflow and recovery behavior
- **Objective:** Validate that Interest expired fulfills: Show no-match expiry after 15m and browse again.
- **Priority:** `P1` | **Target Phase:** Phase 8
- **Preconditions:** Test user meets prerequisite workflow state (1.034); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `Socket interest_expired`.
- **Step-by-Step User Actions:**
  1. Navigate to `Proposed Interest expired screen` (`1.035`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Interest expired`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `Socket interest_expired` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `Interest` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Pending Interest`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Pending Interest` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Interest expired screen + Explore action
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `TR-011`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`
