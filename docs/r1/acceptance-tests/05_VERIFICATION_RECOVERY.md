# Acceptance Tests — Workflow 05: Verification recovery

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-017"></a>
## TC-1.017 — Verification failed (`1.017`)

- **Test Case ID:** `TC-1.017`
- **Related User Story:** `1.017` — Verification failed
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 7; `MeetNow_R1_User_Stories.pdf` p. 11
- **Workflow:** Verification recovery
- **Test Case Name:** Verify Verification failed behavior, validations, and recovery
- **Specific Test Objective:** Retry verification or select alternate approved method
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 4
- **Preconditions:** Verification failed or rejected (`1.016`).
- **Concrete Test Data:** Retry capture; alternate approved method (`PD-003`).
- **Exact Entry Point:** Verification failed (`1.017`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect `1.017` after rejection. | Plain-English failure reason shown with `Try again` and `alternate approved method` options. |
| 2 | Tap `Try again`. | Returns to `1.014` or `1.015` with a fresh challenge. |
| 3 | Select `alternate approved method` or Appeal. | Routes to alternate method flow or `1.018` Appeal verification. |

- **Expected Final UI State:** User retries verification or starts appeal (`1.018`).
- **Expected Frontend Navigation:** Follows approved transition on `Verification failed (`1.017`).` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** Issues fresh single-use challenge only when user retries and is within rate limit.
- **Expected Database Changes:** Appends new `VerificationRecord` attempt; retains audit history of prior rejection.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Retry verification or select alternate approved method; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Does not reveal anti-spoofing thresholds to attackers.
- **Story-Specific Negative Scenarios:** Discovery remains strictly blocked while failed.
- **Story-Specific Cancellation Behavior:** Back returns to `1.016`.
- **Story-Specific Failure & Recovery:** Rate-limit exceeded shows cooldown time clearly.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Alternate approved method option
- **Related Boundary Test IDs:** [TC-BND-008](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-008)
- **Related Product Decisions:** `PD-003` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-018"></a>
## TC-1.018 — Appeal verification (`1.018`)

- **Test Case ID:** `TC-1.018`
- **Related User Story:** `1.018` — Appeal verification
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 7; `MeetNow_R1_User_Stories.pdf` p. 11
- **Workflow:** Verification recovery
- **Test Case Name:** Verify Appeal verification behavior, validations, and recovery
- **Specific Test Objective:** Submit appeal with reason and evidence
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 4
- **Preconditions:** User tapped `appeal` from `1.016` or `1.017`.
- **Concrete Test Data:** Reason text `"Glasses caused glare during selfie"`, optional evidence image, empty reason test.
- **Exact Entry Point:** Appeal verification (`1.018`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Tap `Submit appeal` with empty reason. | Validation error requires a brief reason. |
| 2 | Enter valid reason and attach evidence image, tap `Submit appeal`. | Saves appeal and shows pending review status (`1.016`) — does NOT auto-approve. |
| 3 | Tap `support`. | Opens Help center / Support ticket (`1.086`/`1.087`). |

- **Expected Final UI State:** Appeal queued (`APPEALED`); user blocked from discovery until moderator approves.
- **Expected Frontend Navigation:** Follows approved transition on `Appeal verification (`1.018`).` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** Proposed `POST /api/v1/profile/verification/appeal` validates reason & evidence.
- **Expected Database Changes:** Updates `VerificationRecord.appeal` and sets status `APPEALED`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Submit appeal with reason and evidence; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Evidence stored privately, visible only to authorized moderators.
- **Story-Specific Negative Scenarios:** Duplicate open appeal rejected; oversized evidence rejected.
- **Story-Specific Cancellation Behavior:** Back cancels without modifying verification status.
- **Story-Specific Failure & Recovery:** Offline submit keeps reason draft intact and shows Retry (`1.093`).
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Appeal verification screen + API + evidence upload
- **Related Boundary Test IDs:** [TC-BND-009](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-009)
- **Related Product Decisions:** `PD-003` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-019"></a>
## TC-1.019 — Verified (`1.019`)

- **Test Case ID:** `TC-1.019`
- **Related User Story:** `1.019` — Verified
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 7; `MeetNow_R1_User_Stories.pdf` p. 12
- **Workflow:** Verification recovery
- **Test Case Name:** Verify Verified behavior, validations, and recovery
- **Specific Test Objective:** Explain verified badge with no safety guarantee
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 4
- **Preconditions:** Both `LIVE_SELFIE` and `AGE_ASSURANCE` authoritatively approved.
- **Concrete Test Data:** Verified test user.
- **Exact Entry Point:** Verified (`1.019`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect `1.019`. | Displays Verified badge explanation AND explicit `"no safety guarantee"` notice. |
| 2 | Tap `Enter app`. | Completes onboarding and navigates to Live home (`1.020`). |

- **Expected Final UI State:** User lands on `1.020` Live home.
- **Expected Frontend Navigation:** Follows approved transition on `Verified (`1.019`).` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** Server marks `onboardingComplete=true` only when all prerequisite gates pass.
- **Expected Database Changes:** Updates `User.onboardingStep = ONBOARDING_COMPLETED`, `isOnboardingComplete=true`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Explain verified badge with no safety guarantee; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Badge communicates verification scope honestly without overpromising safety.
- **Story-Specific Negative Scenarios:** Unverified user deep-linking to `1.019` is redirected to `1.016`.
- **Story-Specific Cancellation Behavior:** Back returns to `1.016`.
- **Story-Specific Failure & Recovery:** Network error on `Enter app` keeps user on `1.019` with Retry.
- **Existing Automated Test Coverage:** backend/tests/profilePreviewPermissions.test.ts (/profile/preview)
- **Missing Automated Coverage:** Explicit no-safety-guarantee notice screen
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
