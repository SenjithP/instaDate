# Acceptance Tests — Workflow 01: Account access

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-001"></a>
## TC-1.001 — Welcome (`1.001`)

- **Test Case ID:** `TC-1.001`
- **Related User Story:** `1.001` — Welcome
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 3; `MeetNow_R1_User_Stories.pdf` p. 3
- **Workflow:** Account access
- **Test Case Name:** Verify Welcome behavior, validations, and recovery
- **Specific Test Objective:** Choose sign-in method (Google/email/phone/WhatsApp)
- **Priority:** `P1` | **Test Layer:** Component, E2E | **Implementation Phase:** Phase 2
- **Preconditions:** App installed; user has no active session tokens in secure storage.
- **Concrete Test Data:** Unauthenticated device; 4 provider buttons (Google, email, phone, WhatsApp).
- **Exact Entry Point:** Welcome screen (`1.001`) at route `/`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect provider options on Welcome screen. | Google, email, phone, and WhatsApp choices plus Back/Exit/Help footer are visible. |
| 2 | Tap `email` and select `Choose sign-in`. | Navigates to Email sign-in (`1.002`) without creating a session. |
| 3 | Navigate Back and tap `phone`, then `Choose sign-in`. | Navigates to Phone sign-in (`1.003`). |
| 4 | Navigate Back and tap `Help`. | Opens Help center (`1.086`) without bypassing auth. |

- **Expected Final UI State:** User remains unauthenticated on `1.001` or transitions to chosen provider screen.
- **Expected Frontend Navigation:** Origin: `/` Welcome (`1.001`). Success: routes to chosen auth flow (`1.002` Email, `1.003` Phone/WhatsApp, Google OAuth, or `1.086` Help). Back/Cancel: closes auth sheet safely without creating a session. Failure: offline OAuth routes to `1.093` Error/offline with Retry.
- **Expected Backend Behavior:** NOT_APPLICABLE — provider selection itself makes no HTTP request.
- **Expected Database Changes:** NOT_APPLICABLE — no DB write until user authenticates on child screen.
- **Expected Real-Time Behavior:** NOT_APPLICABLE — no socket connection while unauthenticated.
- **Specific Validation Rules:** Require explicit selection among Google, email, phone, or WhatsApp; store zero auth tokens or credentials prior to provider authentication.
- **Privacy & Consent Expectations:** No tracking tokens or credentials stored before explicit sign-in choice.
- **Story-Specific Negative Scenarios:** Proceeding with no provider selected shows inline prompt; unavailable OAuth shows plain-English notice.
- **Story-Specific Cancellation Behavior:** Back/Exit closes sheet safely without persisting partial auth state.
- **Story-Specific Failure & Recovery:** If network is offline when selecting Google/WhatsApp OAuth, show `1.093` Error/offline with Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Independent Phone SMS option
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `PD-001` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-002"></a>
## TC-1.002 — Email sign-in (`1.002`)

- **Test Case ID:** `TC-1.002`
- **Related User Story:** `1.002` — Email sign-in
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 3; `MeetNow_R1_User_Stories.pdf` p. 3
- **Workflow:** Account access
- **Test Case Name:** Verify Email sign-in behavior, validations, and recovery
- **Specific Test Objective:** Email and password sign-in with forgot password
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 2
- **Preconditions:** Registered test account `alice@test.meetnow` with known password exists; user navigated from `1.001`.
- **Concrete Test Data:** Valid: `alice@test.meetnow` / `StrongPass!9`; Invalid: wrong password `Wrong!1`; Malformed: `alice@`.
- **Exact Entry Point:** Email sign-in (`1.002`) opened from `1.001`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Enter malformed email `alice@` and tap `Continue`. | Inline email validation error appears; no auth request sent. |
| 2 | Enter valid email and wrong password `Wrong!1`, tap `Continue`. | Server rejects credentials (`401`); email stays filled, password cleared, no session saved. |
| 3 | Tap `forgot password`. | Navigates directly to Forgot password (`1.005`). |
| 4 | Return, enter valid email & password, tap `Continue`. | Authenticated session issued; user routes to hub (`1.020`) or eligibility (`1.009`). |

- **Expected Final UI State:** Authenticated with stored JWT pair, or unauthenticated on `1.002` with error shown.
- **Expected Frontend Navigation:** Origin: `1.001` Welcome. Success: authenticated user routes to next incomplete onboarding gate (`1.009`+) or `1.020` Live home. Back/Cancel: returns to `1.001`. Forgot password: routes to `1.005`. Failure: invalid credentials stay on `1.002` with inline error.
- **Expected Backend Behavior:** `POST /api/v1/auth/email/login` validates email & bcrypt password hash; never logs password.
- **Expected Database Changes:** Creates one `RefreshSession` document upon valid credentials only.
- **Expected Real-Time Behavior:** Socket.IO connects with issued access token after login completes.
- **Specific Validation Rules:** Validate email format and non-empty password; verify password hash server-side without falling back to unrequested email OTP.
- **Privacy & Consent Expectations:** Passwords masked in UI, excluded from logs and local drafts; generic invalid-credentials error avoids account enumeration.
- **Story-Specific Negative Scenarios:** Wrong password; unregistered email; rapid double-tap on `Continue`.
- **Story-Specific Cancellation Behavior:** Back returns to `1.001` clearing password from memory.
- **Story-Specific Failure & Recovery:** Network timeout during login keeps email address filled, clears loading spinner, offers Retry.
- **Existing Automated Test Coverage:** backend/tests/profileOnboarding.test.ts (email register/login)
- **Missing Automated Coverage:** Email/password UI + forgot password link
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-003"></a>
## TC-1.003 — Phone sign-in (`1.003`)

- **Test Case ID:** `TC-1.003`
- **Related User Story:** `1.003` — Phone sign-in
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 3; `MeetNow_R1_User_Stories.pdf` p. 4
- **Workflow:** Account access
- **Test Case Name:** Verify Phone sign-in behavior, validations, and recovery
- **Specific Test Objective:** Request phone verification code with OTP channel
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 2
- **Preconditions:** User selected Phone sign-in from `1.001`; mock SMS & WhatsApp OTP providers configured.
- **Concrete Test Data:** Country code `+91`, number `9876543210`; invalid short number `12345`; channels `SMS` and `WhatsApp`.
- **Exact Entry Point:** Phone sign-in (`1.003`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Enter `+91` and short number `12345`, tap `Send code`. | Validation error explains valid phone number required; no OTP challenge created. |
| 2 | Enter `+91 9876543210`, select `SMS` channel, tap `Send code`. | Challenge created via proposed SMS route; navigates to Code verification (`1.004`). |
| 3 | Repeat after returning Back using `WhatsApp` channel. | Challenge created via `POST /api/v1/auth/whatsapp/request-otp`; navigates to `1.004`. |
| 4 | Exceed OTP rate limit in test window. | Rate limit warning shown in plain English; countdown displayed before retry. |

- **Expected Final UI State:** Active unconsumed `AuthChallenge` exists and user is on `1.004`.
- **Expected Frontend Navigation:** Origin: `1.001` Welcome. Success: valid OTP request routes to `1.004` Code verification with selected channel (`SMS` or `WhatsApp`). Back/Cancel: returns to `1.001`. Failure: invalid phone or provider error stays on `1.003` with Retry.
- **Expected Backend Behavior:** Validates E.164 phone and selected channel (`PD-001`); enforces `otpLimiter`.
- **Expected Database Changes:** Inserts one `AuthChallenge` with hashed 6-digit code, `channel`, `attempts=0`, and `expiresAt`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE — OTP delivery uses SMS/WhatsApp provider, not Socket.IO.
- **Specific Validation Rules:** Validate E.164 phone number and explicit OTP channel choice (`SMS` vs `WhatsApp`); enforce OTP request rate limits.
- **Privacy & Consent Expectations:** Phone number never exposed in public profiles; challenge code stored hashed only.
- **Story-Specific Negative Scenarios:** Empty phone; unsupported country code; rate-limited request.
- **Story-Specific Cancellation Behavior:** Back returns to `1.001` without consuming any challenge.
- **Story-Specific Failure & Recovery:** Provider delivery error keeps phone number intact, never advances to `1.004`, offers Retry or alternate channel.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** SMS phone OTP + OTP channel selector
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `PD-001` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-004"></a>
## TC-1.004 — Code verification (`1.004`)

- **Test Case ID:** `TC-1.004`
- **Related User Story:** `1.004` — Code verification
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 3; `MeetNow_R1_User_Stories.pdf` p. 4
- **Workflow:** Account access
- **Test Case Name:** Verify Code verification behavior, validations, and recovery
- **Specific Test Objective:** Verify 6-digit OTP with resend and change contact
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 2
- **Preconditions:** Unconsumed 6-digit `AuthChallenge` created via `1.003` with test code `123456`.
- **Concrete Test Data:** Correct code `123456`; wrong code `000000`; expired challenge; resend cooldown timer.
- **Exact Entry Point:** Code verification (`1.004`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Enter wrong 6-digit code `000000` and tap `Verify`. | Error explains code is invalid; `attempts` increments; user stays on `1.004`. |
| 2 | Wait for resend cooldown to reach `0:00` and tap `Resend`. | New OTP issued; cooldown timer resets; old code invalidated. |
| 3 | Tap `Change number` (or `Change email`). | Returns to `1.003` (or `1.002`) clearing OTP digits so user can correct contact. |
| 4 | Request fresh code, enter `123456`, and tap `Verify`. | Code accepted; contact marked verified; session created; navigates to hub or `1.009`. |

- **Expected Final UI State:** Verified contact + authenticated session, or remained on `1.004` with clear error.
- **Expected Frontend Navigation:** Origin: `1.003` Phone sign-in. Success: verified OTP routes to next incomplete onboarding gate or `1.020` Live home. Change contact: returns to `1.003`/input. Back/Cancel: returns to `1.003`. Failure: expired/wrong OTP stays on `1.004`.
- **Expected Backend Behavior:** `POST /api/v1/auth/whatsapp/verify-otp` (or email / proposed SMS) verifies hash, expiry, and `attempts < maxAttempts`.
- **Expected Database Changes:** Marks `AuthChallenge.consumed=true`, sets `phoneVerified=true` (or `emailVerified=true`), creates `RefreshSession`.
- **Expected Real-Time Behavior:** Socket connects only after session issuance.
- **Specific Validation Rules:** Validate 6-digit OTP code, expiration window, single-use consumption, max attempt cap, and `change contact` reset.
- **Privacy & Consent Expectations:** OTP cleared from input on exit; pending/failed check never grants access.
- **Story-Specific Negative Scenarios:** Expired code; 5 consecutive wrong codes locking challenge; replay of consumed code.
- **Story-Specific Cancellation Behavior:** `Change number`/`Change email` (`AuthSheetModal.tsx:686,762`) aborts cleanly.
- **Story-Specific Failure & Recovery:** Network failure during verify preserves entered contact and allows Retry without falsely showing verified.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Phone SMS channel OTP verification (email/WhatsApp change-contact already exists)
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `PD-001` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
