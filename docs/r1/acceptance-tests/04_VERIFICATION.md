# Acceptance Tests — Workflow 04: Verification

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-013"></a>
## TC-1.013 — Camera permission (`1.013`)

- **Test Case ID:** `TC-1.013`
- **Related User Story:** `1.013` — Camera permission
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 6; `MeetNow_R1_User_Stories.pdf` p. 9
- **Workflow:** Verification
- **Test Case Name:** Verify Camera permission behavior, validations, and recovery
- **Specific Test Objective:** Explain why needed and allow camera before live selfie
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E, Device | **Implementation Phase:** Phase 4
- **Preconditions:** User completed `1.012`; OS camera permission is currently undetermined or denied.
- **Concrete Test Data:** Physical/emulated device with camera permission toggle.
- **Exact Entry Point:** Camera permission (`1.013`) before Live selfie (`1.014`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect screen copy. | Explains clearly why camera access is needed for live selfie verification. |
| 2 | Deny OS camera permission. | Stays on `1.013` (or `1.094`) with `settings` button opening OS app settings and `retry`. |
| 3 | Grant camera permission and tap `Allow camera` / `retry`. | Advances immediately to Live selfie (`1.014`). |

- **Expected Final UI State:** Camera granted and user on `1.014`.
- **Expected Frontend Navigation:** Origin: `1.012` Photo upload. Success (camera granted): routes immediately to `1.014` Live selfie. Permanently denied: opens OS settings (`1.094` recovery). Back: returns to `1.012` without bypassing verification.
- **Expected Backend Behavior:** NOT_APPLICABLE — OS permission managed client-side; `User.permissions.camera` updated on completion.
- **Expected Database Changes:** Updates `User.permissions.camera=true` only after OS confirms grant.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Present clear camera rationale before requesting OS permission; never capture camera frames without explicit OS grant.
- **Privacy & Consent Expectations:** Camera is never activated silently without OS permission.
- **Story-Specific Negative Scenarios:** Permanently denied permission directs user to OS settings.
- **Story-Specific Cancellation Behavior:** Back returns to `1.012` without bypassing verification.
- **Story-Specific Failure & Recovery:** Returning from OS settings refreshes permission state automatically.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Camera permission gate directly before 1.014
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-014"></a>
## TC-1.014 — Live selfie (`1.014`)

- **Test Case ID:** `TC-1.014`
- **Related User Story:** `1.014` — Live selfie
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 6; `MeetNow_R1_User_Stories.pdf` p. 9
- **Workflow:** Verification
- **Test Case Name:** Verify Live selfie behavior, validations, and recovery
- **Specific Test Objective:** Complete live liveness selfie check
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E, Device | **Implementation Phase:** Phase 4
- **Preconditions:** Camera permission granted (`1.013`); mock face verifier injected in tests.
- **Concrete Test Data:** Challenge gesture (`VICTORY`/`THUMB_UP`/`OPEN_PALM`); valid selfie JPEG; mismatched face JPEG; simulate MediaPipe CDN failure on web.
- **Exact Entry Point:** Live selfie (`1.014`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Start screen and observe challenge instructions. | Displays assigned liveness gesture instructions and `retry` option. |
| 2 | Simulate MediaPipe CDN model-load failure on web. | MUST fail closed with clear retry/alternate error — must NOT silently set `hasMatchingGesture=true`. |
| 3 | Capture & submit mismatched face selfie. | Server rejects match; routes to `1.017` Verification failed. |
| 4 | Capture & submit matching live selfie with valid gesture. | Moves to Age assurance (`1.015`) — NOT directly to discovery. |

- **Expected Final UI State:** Live selfie submitted (`PENDING` or `APPROVED`); user proceeds to `1.015`.
- **Expected Frontend Navigation:** Origin: `1.013` Camera permission. Success: submits selfie and routes to `1.015` Age assurance / `1.016` Review status. Back/Cancel: returns to `1.013` without granting verification. Failure: model-load/network error blocks progression with Retry.
- **Expected Backend Behavior:** `POST /api/v1/profile/verification/challenge` (5m TTL, single-use) and `/submit` (5/hr rate limit).
- **Expected Database Changes:** Creates `VerificationRecord(LIVE_SELFIE)` with actual status and provider confidence.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Validate live single-face gesture challenge with expiry and single-use replay protection; fail closed on MediaPipe model-load or server validation errors.
- **Privacy & Consent Expectations:** Selfie bytes size-capped (5MB), JPEG/PNG magic-byte checked, never publicly exposed.
- **Story-Specific Negative Scenarios:** Replay consumed challenge; 6th attempt in 1 hour (`429`); dark frame; multiple faces.
- **Story-Specific Cancellation Behavior:** Back returns to `1.013` clearing temporary capture.
- **Story-Specific Failure & Recovery:** Upload timeout keeps challenge valid until expiry and offers Retry.
- **Existing Automated Test Coverage:** backend/tests/photoVerification.test.ts (challenge, replay, 5/hr rate limit)
- **Missing Automated Coverage:** Fail-closed MediaPipe model-load handling; authoritative server-side liveness gesture validation
- **Related Boundary Test IDs:** [TC-BND-007](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-007); [TC-BND-008](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-008)
- **Related Product Decisions:** `PD-004` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-015"></a>
## TC-1.015 — Age assurance (`1.015`)

- **Test Case ID:** `TC-1.015`
- **Related User Story:** `1.015` — Age assurance
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 6; `MeetNow_R1_User_Stories.pdf` p. 10
- **Workflow:** Verification
- **Test Case Name:** Verify Age assurance behavior, validations, and recovery
- **Specific Test Objective:** Verify adult eligibility via approved method
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 4
- **Preconditions:** Live selfie completed (`1.014`); isolated mock age-assurance vendor configured (`PD-002`).
- **Concrete Test Data:** Pass adult result; fail/inconclusive result; underage result.
- **Exact Entry Point:** Age assurance (`1.015`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Review privacy notice and approved method description. | Privacy notice clearly explains what data is checked and retention. |
| 2 | Submit with isolated mock returning `PENDING`. | Advances to Review status (`1.016`) showing `Pending` — discovery remains blocked. |
| 3 | Submit with isolated mock returning `ASSURED`. | Advances to `1.016` / `1.019` with authoritative approval recorded. |
| 4 | Submit with isolated mock returning underage failure. | Routes to `1.010` Age restriction and blocks discovery. |

- **Expected Final UI State:** Authoritative age-assurance status stored; discovery only unlocked when both checks pass.
- **Expected Frontend Navigation:** Origin: `1.014` Live selfie. Success: routes to `1.016` Review status (or `1.019` if both checks approved). Back/Cancel: returns to `1.014`. Failure: provider error keeps user out of discovery with Retry.
- **Expected Backend Behavior:** Real vendor adapter (replacing `DevMockKycProvider`) enforces authoritative `ASSURED`/`PENDING`/`FAILED`.
- **Expected Database Changes:** Writes `VerificationRecord(AGE_ASSURANCE)` separately from `LIVE_SELFIE`.
- **Expected Real-Time Behavior:** Webhook/status update triggers push or UI refresh when async review finishes.
- **Specific Validation Rules:** Require an approved adult age-assurance provider (`PD-002` pending) and explicit privacy notice; forbid mock KYC auto-approval in production.
- **Privacy & Consent Expectations:** Raw ID documents never stored in public buckets or exposed to other users.
- **Story-Specific Negative Scenarios:** Mock auto-approve must fail closed in production config (`NODE_ENV=production`).
- **Story-Specific Cancellation Behavior:** Back cancels submission without marking age assured.
- **Story-Specific Failure & Recovery:** Vendor 503 shows `1.093` Retry and does not approve user.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (mock KYC only — must replace)
- **Missing Automated Coverage:** Real approved age-assurance provider + privacy notice + UI
- **Related Boundary Test IDs:** [TC-BND-007](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-007); [TC-BND-008](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-008)
- **Related Product Decisions:** `PD-002` | **Related Technical Risks:** `TR-004`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-016"></a>
## TC-1.016 — Review status (`1.016`)

- **Test Case ID:** `TC-1.016`
- **Related User Story:** `1.016` — Review status
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 6; `MeetNow_R1_User_Stories.pdf` p. 10
- **Workflow:** Verification
- **Test Case Name:** Verify Review status behavior, validations, and recovery
- **Specific Test Objective:** Show Pending/approved/rejected/appeal status
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 4
- **Preconditions:** User submitted selfie (`1.014`) and age assurance (`1.015`).
- **Concrete Test Data:** States: `PENDING`, `APPROVED`, `REJECTED`.
- **Exact Entry Point:** Review status (`1.016`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.016` while status is `PENDING` and tap `Check status`. | Displays `Pending`; attempting to enter discovery returns `403`. |
| 2 | Set mock status to `REJECTED` and tap `Check status`. | Displays `Rejected` with `appeal` (`1.018`) and retry (`1.017`) actions. |
| 3 | Set mock status to `APPROVED` (both checks) and tap `Check status`. | Navigates to Verified (`1.019`). |

- **Expected Final UI State:** User accurately routed according to authoritative status.
- **Expected Frontend Navigation:** Origin: `1.014`/`1.015`. Approved: routes to `1.019` Verified. Rejected: routes to `1.017` Verification failed. Pending: stays on `1.016` blocking discovery. Support: opens `1.086`/`1.087`.
- **Expected Backend Behavior:** Reads authoritative `VerificationRecord` statuses server-side.
- **Expected Database Changes:** No DB mutation on read-only status check.
- **Expected Real-Time Behavior:** Optional push/socket notification when async review changes state.
- **Specific Validation Rules:** Enforce strict distinction between `PENDING`, `APPROVED`, and `REJECTED` verification states; never grant discovery access while `PENDING`.
- **Privacy & Consent Expectations:** Internal reviewer notes never leaked to user UI.
- **Story-Specific Negative Scenarios:** Only 1 of 2 checks approved keeps user blocked from discovery.
- **Story-Specific Cancellation Behavior:** Back/Exit safely preserves pending status across app restarts.
- **Story-Specific Failure & Recovery:** Network error during `Check status` keeps previous known status (`PENDING`/`REJECTED`), never assumes `APPROVED`.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Review status UI + async status polling/push
- **Related Boundary Test IDs:** [TC-BND-007](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-007); [TC-BND-047](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-047)
- **Related Product Decisions:** `PD-002;PD-003` | **Related Technical Risks:** `TR-004`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
