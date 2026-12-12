# Acceptance Tests — Workflow 15: Safety

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

## TC-1.056 — Safety center (`1.056`)

- **Test Case ID:** `TC-1.056`
- **Related User Story ID:** `1.056` (Flowbook p. 17, User Stories p. 31)
- **Workflow:** Safety
- **Test Case Name:** Verify Safety center core workflow and recovery behavior
- **Objective:** Validate that Safety center fulfills: Hub for trusted contacts/report/blocked list/SOS.
- **Priority:** `P0` | **Target Phase:** Phase 12
- **Preconditions:** Test user meets prerequisite workflow state (None); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/safety/*`.
- **Step-by-Step User Actions:**
  1. Navigate to `SafetyCenterScreen` (`1.056`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Safety center`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/safety/*` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `TrustedContact;SosEvent` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Trusted Contact Consent;SOS Delivery`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Trusted Contact Consent;SOS Delivery` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Unified single safety center hub
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `TR-007`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.057 — Trusted contacts (`1.057`)

- **Test Case ID:** `TC-1.057`
- **Related User Story ID:** `1.057` (Flowbook p. 17, User Stories p. 31)
- **Workflow:** Safety
- **Test Case Name:** Verify Trusted contacts core workflow and recovery behavior
- **Objective:** Validate that Trusted contacts fulfills: Add/edit/remove trusted contacts with consent.
- **Priority:** `P0` | **Target Phase:** Phase 12
- **Preconditions:** Test user meets prerequisite workflow state (1.056;PD-012); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/safety/trusted-contacts;/api/v1/emergency-contact`.
- **Step-by-Step User Actions:**
  1. Navigate to `SafetyCenterScreen;EmergencyContactModal` (`1.057`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Trusted contacts`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/safety/trusted-contacts;/api/v1/emergency-contact` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `TrustedContact` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Trusted Contact Consent`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Trusted Contact Consent` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Unified model + edit contact + real consent dispatch
- **Linked Decisions / Risks:** Decisions: `PD-012;PD-026` | Risks: `TR-007`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.058 — Share date plan (`1.058`)

- **Test Case ID:** `TC-1.058`
- **Related User Story ID:** `1.058` (Flowbook p. 17, User Stories p. 32)
- **Workflow:** Safety
- **Test Case Name:** Verify Share date plan core workflow and recovery behavior
- **Objective:** Validate that Share date plan fulfills: Select contact + set expiry + share/revoke date plan.
- **Priority:** `P1` | **Target Phase:** Phase 12
- **Preconditions:** Test user meets prerequisite workflow state (1.057;PD-016); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/safety/share-date`.
- **Step-by-Step User Actions:**
  1. Navigate to `DateConfirmedScreen` (`1.058`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Share date plan`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/safety/share-date` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `DatePlanShare` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Date-Plan Sharing`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Date-Plan Sharing` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Contact picker + configurable expiry + revoke UI/API
- **Linked Decisions / Risks:** Decisions: `PD-016` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.059 — SOS (`1.059`)

- **Test Case ID:** `TC-1.059`
- **Related User Story ID:** `1.059` (Flowbook p. 17, User Stories p. 32)
- **Workflow:** Safety
- **Test Case Name:** Verify SOS core workflow and recovery behavior
- **Objective:** Validate that SOS fulfills: Hold 2.5s for SOS + regional local emergency number.
- **Priority:** `P0` | **Target Phase:** Phase 12
- **Preconditions:** Test user meets prerequisite workflow state (1.056;PD-013;PD-014); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/sos/trigger`.
- **Step-by-Step User Actions:**
  1. Navigate to `DateModeScreen;SafetyCenterScreen` (`1.059`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `SOS`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/sos/trigger` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `SosEvent` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`SOS Delivery`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `SOS Delivery` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end, Device
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/sos/trigger)
- **Missing Test Coverage:** Remove Bengaluru fallback coords; dynamic regional emergency number
- **Linked Decisions / Risks:** Decisions: `PD-013;PD-014` | Risks: `TR-002;TR-003`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`
