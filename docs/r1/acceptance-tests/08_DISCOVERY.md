# Acceptance Tests — Workflow 08: Discovery

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

## TC-1.028 — Live radar (`1.028`)

- **Test Case ID:** `TC-1.028`
- **Related User Story ID:** `1.028` (Flowbook p. 10, User Stories p. 17)
- **Workflow:** Discovery
- **Test Case Name:** Verify Live radar core workflow and recovery behavior
- **Objective:** Validate that Live radar fulfills: 90-minute Live session with coarse distance <=3 km.
- **Priority:** `P0` | **Target Phase:** Phase 7
- **Preconditions:** Test user meets prerequisite workflow state (1.027;PD-024); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/nearby;/api/v1/discovery/stop`.
- **Step-by-Step User Actions:**
  1. Navigate to `ProximityRadarScreen` (`1.028`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Live radar`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/nearby;/api/v1/discovery/stop` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DiscoverySession;UserLiveLocation` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Discovery Session`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Discovery Session` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/nearby 500m; line 349-352 conflicts with MIN_RADAR_METERS=0)
- **Missing Test Coverage:** Support up to 3 km radius + remove MIN_RADAR_METERS=0 hack
- **Linked Decisions / Risks:** Decisions: `PD-024` | Risks: `TR-005;TR-007;TR-010`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.029 — Nearby profile (`1.029`)

- **Test Case ID:** `TC-1.029`
- **Related User Story ID:** `1.029` (Flowbook p. 10, User Stories p. 17)
- **Workflow:** Discovery
- **Test Case Name:** Verify Nearby profile core workflow and recovery behavior
- **Objective:** Validate that Nearby profile fulfills: View photo/shared interests/intentions and Like or Pass.
- **Priority:** `P1` | **Target Phase:** Phase 7
- **Preconditions:** Test user meets prerequisite workflow state (1.028); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/interest`.
- **Step-by-Step User Actions:**
  1. Navigate to `NearbyProfileModal` (`1.029`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Nearby profile`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/interest` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `Interest;User` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Pending Interest`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Pending Interest` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/interest send)
- **Missing Test Coverage:** R1 dating-intention display (1.024/1.025); error recovery on swipe/interest failure
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.030 — Filters (`1.030`)

- **Test Case ID:** `TC-1.030`
- **Related User Story ID:** `1.030` (Flowbook p. 10, User Stories p. 18)
- **Workflow:** Discovery
- **Test Case Name:** Verify Filters core workflow and recovery behavior
- **Objective:** Validate that Filters fulfills: Filter by age/preferences/distance (strict max 3 km).
- **Priority:** `P0` | **Target Phase:** Phase 7
- **Preconditions:** Test user meets prerequisite workflow state (1.028); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/discover/filters`.
- **Step-by-Step User Actions:**
  1. Navigate to `FiltersModal` (`1.030`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Filters`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/discover/filters` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `User` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Discovery Session`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Discovery Session` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Wire to Radar/Explore with strict 3 km cap
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `TR-005`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.031 — No nearby people (`1.031`)

- **Test Case ID:** `TC-1.031`
- **Related User Story ID:** `1.031` (Flowbook p. 10, User Stories p. 18)
- **Workflow:** Discovery
- **Test Case Name:** Verify No nearby people core workflow and recovery behavior
- **Objective:** Validate that No nearby people fulfills: Offer adjust filters / local future plans / existing chats.
- **Priority:** `P1` | **Target Phase:** Phase 7
- **Preconditions:** Test user meets prerequisite workflow state (1.028); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/discovery/notify-me`.
- **Step-by-Step User Actions:**
  1. Navigate to `ProximityRadarScreen` (`1.031`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `No nearby people`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/discovery/notify-me` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `AreaNotify` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Discovery Session`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Discovery Session` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Adjust filters / local future plans / existing chats actions
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`
