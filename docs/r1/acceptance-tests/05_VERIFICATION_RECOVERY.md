# Acceptance Tests — Workflow 05: Verification recovery

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

## TC-1.017 — Verification failed (`1.017`)

- **Test Case ID:** `TC-1.017`
- **Related User Story ID:** `1.017` (Flowbook p. 7, User Stories p. 11)
- **Workflow:** Verification recovery
- **Test Case Name:** Verify Verification failed core workflow and recovery behavior
- **Objective:** Validate that Verification failed fulfills: Retry verification or select alternate approved method.
- **Priority:** `P1` | **Target Phase:** Phase 4
- **Preconditions:** Test user meets prerequisite workflow state (1.016;PD-003); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `Client-only / proposed API`.
- **Step-by-Step User Actions:**
  1. Navigate to `PhotoVerificationScreen` (`1.017`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Verification failed`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `Client-only / proposed API` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `VerificationRecord` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Photo Verification`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Photo Verification` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Alternate approved method option
- **Linked Decisions / Risks:** Decisions: `PD-003` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.018 — Appeal verification (`1.018`)

- **Test Case ID:** `TC-1.018`
- **Related User Story ID:** `1.018` (Flowbook p. 7, User Stories p. 11)
- **Workflow:** Verification recovery
- **Test Case Name:** Verify Appeal verification core workflow and recovery behavior
- **Objective:** Validate that Appeal verification fulfills: Submit appeal with reason and evidence.
- **Priority:** `P1` | **Target Phase:** Phase 4
- **Preconditions:** Test user meets prerequisite workflow state (1.016;PD-003); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `Client-only / proposed API`.
- **Step-by-Step User Actions:**
  1. Navigate to `Proposed Appeal verification screen` (`1.018`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Appeal verification`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `Client-only / proposed API` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `VerificationRecord` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Verification Appeal`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Verification Appeal` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Appeal verification screen + API + evidence upload
- **Linked Decisions / Risks:** Decisions: `PD-003` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.019 — Verified (`1.019`)

- **Test Case ID:** `TC-1.019`
- **Related User Story ID:** `1.019` (Flowbook p. 7, User Stories p. 12)
- **Workflow:** Verification recovery
- **Test Case Name:** Verify Verified core workflow and recovery behavior
- **Objective:** Validate that Verified fulfills: Explain verified badge with no safety guarantee.
- **Priority:** `P1` | **Target Phase:** Phase 4
- **Preconditions:** Test user meets prerequisite workflow state (1.016); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/profile/preview`.
- **Step-by-Step User Actions:**
  1. Navigate to `ProfilePreviewScreen` (`1.019`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Verified`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/profile/preview` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `User` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Onboarding`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Onboarding` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/profilePreviewPermissions.test.ts (/profile/preview)
- **Missing Test Coverage:** Explicit no-safety-guarantee notice screen
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`
