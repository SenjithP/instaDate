# Acceptance Tests — Workflow 04: Verification

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

## TC-1.013 — Camera permission (`1.013`)

- **Test Case ID:** `TC-1.013`
- **Related User Story ID:** `1.013` (Flowbook p. 6, User Stories p. 9)
- **Workflow:** Verification
- **Test Case Name:** Verify Camera permission core workflow and recovery behavior
- **Objective:** Validate that Camera permission fulfills: Explain why needed and allow camera before live selfie.
- **Priority:** `P1` | **Target Phase:** Phase 4
- **Preconditions:** Test user meets prerequisite workflow state (1.012); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/profile/permissions-complete`.
- **Step-by-Step User Actions:**
  1. Navigate to `PermissionsScreen` (`1.013`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Camera permission`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/profile/permissions-complete` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `User` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Onboarding`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Onboarding` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end, Device
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Camera permission gate directly before 1.014
- **Linked Decisions / Risks:** Decisions: `None` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.014 — Live selfie (`1.014`)

- **Test Case ID:** `TC-1.014`
- **Related User Story ID:** `1.014` (Flowbook p. 6, User Stories p. 9)
- **Workflow:** Verification
- **Test Case Name:** Verify Live selfie core workflow and recovery behavior
- **Objective:** Validate that Live selfie fulfills: Complete live liveness selfie check.
- **Priority:** `P0` | **Target Phase:** Phase 4
- **Preconditions:** Test user meets prerequisite workflow state (1.013;PD-004); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/profile/verification/challenge;/api/v1/profile/verification/submit`.
- **Step-by-Step User Actions:**
  1. Navigate to `PhotoVerificationScreen` (`1.014`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Live selfie`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/profile/verification/challenge;/api/v1/profile/verification/submit` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `User;VerificationRecord` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Photo Verification`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Photo Verification` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end, Device
- **Existing Automated Test Coverage:** backend/tests/photoVerification.test.ts (challenge, replay, 5/hr rate limit)
- **Missing Test Coverage:** None
- **Linked Decisions / Risks:** Decisions: `PD-004` | Risks: `None`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.015 — Age assurance (`1.015`)

- **Test Case ID:** `TC-1.015`
- **Related User Story ID:** `1.015` (Flowbook p. 6, User Stories p. 10)
- **Workflow:** Verification
- **Test Case Name:** Verify Age assurance core workflow and recovery behavior
- **Objective:** Validate that Age assurance fulfills: Verify adult eligibility via approved method.
- **Priority:** `P0` | **Target Phase:** Phase 4
- **Preconditions:** Test user meets prerequisite workflow state (1.014;PD-002); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `/api/v1/profile/kyc/submit`.
- **Step-by-Step User Actions:**
  1. Navigate to `Proposed Age assurance screen` (`1.015`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Age assurance`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `/api/v1/profile/kyc/submit` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `KycVerification` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Age Assurance`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Age Assurance` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (mock KYC only — must replace)
- **Missing Test Coverage:** Real approved age-assurance provider + privacy notice + UI
- **Linked Decisions / Risks:** Decisions: `PD-002` | Risks: `TR-004`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`

## TC-1.016 — Review status (`1.016`)

- **Test Case ID:** `TC-1.016`
- **Related User Story ID:** `1.016` (Flowbook p. 6, User Stories p. 10)
- **Workflow:** Verification
- **Test Case Name:** Verify Review status core workflow and recovery behavior
- **Objective:** Validate that Review status fulfills: Show Pending/approved/rejected/appeal status.
- **Priority:** `P0` | **Target Phase:** Phase 4
- **Preconditions:** Test user meets prerequisite workflow state (1.015); isolated test DB & mock external providers configured.
- **Required Test Data:** Valid test user(s) matching eligibility/verification rules; valid and invalid payloads for `Client-only / proposed API`.
- **Step-by-Step User Actions:**
  1. Navigate to `Proposed Review status screen` (`1.016`).
  2. Review displayed information and controls required by the Release 1 specification.
  3. Enter/select valid inputs and trigger the primary action.
  4. Repeat with invalid inputs and with network offline to verify validation and recovery.
- **Expected Frontend Behavior:** Renders required controls for `Review status`; validates inputs before proceeding; shows loading state (`1.092`) without duplicate submit; never displays success for failed actions.
- **Expected Backend Behavior:** Endpoint(s) `Client-only / proposed API` enforce authentication, eligibility, privacy, and business rules server-side; returns appropriate 2xx/4xx/5xx codes.
- **Expected Database Outcome:** Entities `VerificationRecord` updated only upon confirmed server success; no partial/unconfirmed writes.
- **Expected Real-Time Behavior:** Applicable state transitions (`Photo Verification;Age Assurance`) emit/handle Socket.IO updates cleanly or recover on reconnect.
- **Required Validations:** Server & client enforce all explicit R1 rules (adults >=18, <=3 km new-person discovery, mutual consent, honest error states).
- **Privacy and Consent Expectations:** No PII/exact coordinates leaked; user consent honored and revocable where applicable.
- **Negative Scenarios:** Invalid input rejected with plain-English message; unauthorized/blocked actor receives `403`; duplicate rapid taps do not create duplicate records.
- **Edge Cases:** Boundary values (see linked `TC-BND-*` cases where applicable); empty state (`1.094`); missing optional fields.
- **Failure and Recovery Behavior:** Network/server failure shows `1.093` Error/Offline recovery, retains safe unfinished drafts, and offers Retry / Back / Help (`1.086`).
- **Expected Final State:** Confirmed transition per `Photo Verification;Age Assurance` recorded; user advances only when required approvals succeed.
- **Test Layer:** Unit, Component, API, Integration, End-to-end
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Test Coverage:** Review status UI + async status polling/push
- **Linked Decisions / Risks:** Decisions: `PD-002;PD-003` | Risks: `TR-004`
- **Execution Status:** `NOT_STARTED`
- **Acceptance Result:** `PENDING`
