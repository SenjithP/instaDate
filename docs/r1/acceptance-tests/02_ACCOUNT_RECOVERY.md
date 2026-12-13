# Acceptance Tests — Workflow 02: Account recovery

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-005"></a>
## TC-1.005 — Forgot password (`1.005`)

- **Test Case ID:** `TC-1.005`
- **Related User Story:** `1.005` — Forgot password
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 4; `MeetNow_R1_User_Stories.pdf` p. 5
- **Workflow:** Account recovery
- **Test Case Name:** Verify Forgot password behavior, validations, and recovery
- **Specific Test Objective:** Request password reset link via email
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 2
- **Preconditions:** Registered email user tapped `forgot password` on `1.002`; test SMTP sink active.
- **Concrete Test Data:** Existing email `alice@test.meetnow`; unknown email `nobody@test.meetnow`; invalid `not-an-email`.
- **Exact Entry Point:** Forgot password (`1.005`) opened from `1.002`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Enter `not-an-email` and tap `Send link`. | Inline validation error shown; no request sent. |
| 2 | Enter `nobody@test.meetnow` and tap `Send link`. | Generic confirmation message shown (no account enumeration); no reset email sent. |
| 3 | Enter `alice@test.meetnow` and tap `Send link`. | Proposed `POST /api/v1/auth/password/forgot` creates reset challenge and sends link to SMTP sink. |

- **Expected Final UI State:** Reset token stored in test sink for valid user; user sees neutral confirmation.
- **Expected Frontend Navigation:** Origin: `1.002` Email sign-in. Success: generic acknowledgement shown on `1.005` and reset link opens `1.006`. Back/Cancel: returns to `1.002`. Failure: offline/rate-limit retains email draft with Retry.
- **Expected Backend Behavior:** Proposed password-reset request endpoint validates email and rate-limits requests.
- **Expected Database Changes:** Stores hashed reset token in `AuthChallenge(channel=password_reset)` with TTL only for existing account.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Validate email syntax and request rate limits; return generic non-enumerating acknowledgement without exposing account existence.
- **Privacy & Consent Expectations:** Generic response prevents confirming whether an email is registered.
- **Story-Specific Negative Scenarios:** Invalid syntax; rate limit exceeded; repeated rapid submit.
- **Story-Specific Cancellation Behavior:** Back returns to `1.002` preserving email draft safely.
- **Story-Specific Failure & Recovery:** SMTP outage shows honest failure/retry without claiming reset link was sent.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Forgot password screen and API
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-006"></a>
## TC-1.006 — Reset password (`1.006`)

- **Test Case ID:** `TC-1.006`
- **Related User Story:** `1.006` — Reset password
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 4; `MeetNow_R1_User_Stories.pdf` p. 5
- **Workflow:** Account recovery
- **Test Case Name:** Verify Reset password behavior, validations, and recovery
- **Specific Test Objective:** Set and save new password from reset token
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 2
- **Preconditions:** Valid single-use reset token received in test SMTP sink from `1.005`.
- **Concrete Test Data:** New password `NewStrong!9`; mismatched confirm `Other!9`; expired token; valid token.
- **Exact Entry Point:** Reset password (`1.006`) opened via reset link.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Enter `NewStrong!9` and mismatched confirm `Other!9`, tap `Save password`. | Inline mismatch error; no password change sent. |
| 2 | Open an expired or already-used reset token and submit. | Server rejects token; UI explains link expired and links back to `1.005`. |
| 3 | Open valid token, enter matching `NewStrong!9`, tap `Save password`. | Password updated, existing sessions revoked, user directed to sign in (`1.002`/`1.007`). |

- **Expected Final UI State:** New password active; old password and old refresh tokens rejected.
- **Expected Frontend Navigation:** Origin: reset link from `1.005`. Success: saved password routes to `1.002`/`1.007` sign-in. Expired/used token: links back to `1.005`. Back/Cancel: returns to `1.002` without changing password.
- **Expected Backend Behavior:** Proposed `POST /api/v1/auth/password/reset` verifies token hash & expiry atomically.
- **Expected Database Changes:** Updates `User.passwordHash`, consumes reset `AuthChallenge`, revokes prior `RefreshSession` records.
- **Expected Real-Time Behavior:** Disconnects revoked device sockets where active.
- **Specific Validation Rules:** Validate password policy, confirmation match, and single-use unexpired reset token hash; consume token and revoke all prior `RefreshSession`s atomically.
- **Privacy & Consent Expectations:** Passwords never logged or stored in plaintext.
- **Story-Specific Negative Scenarios:** Weak password; mismatched confirmation; replaying consumed token.
- **Story-Specific Cancellation Behavior:** Back cancels without changing password.
- **Story-Specific Failure & Recovery:** Offline error retains form safely without marking password saved.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Reset password screen and API
- **Related Boundary Test IDs:** [TC-BND-049](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-049)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-007"></a>
## TC-1.007 — Session expired (`1.007`)

- **Test Case ID:** `TC-1.007`
- **Related User Story:** `1.007` — Session expired
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 4; `MeetNow_R1_User_Stories.pdf` p. 6
- **Workflow:** Account recovery
- **Test Case Name:** Verify Session expired behavior, validations, and recovery
- **Specific Test Objective:** Re-authenticate after expiry while preserving draft
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 2
- **Preconditions:** User is editing a non-sensitive draft (e.g., chat message or date note) when refresh token expires/revokes.
- **Concrete Test Data:** Revoked/expired refresh token; unsent chat draft `"Running 5 min late"`.
- **Exact Entry Point:** Session expired (`1.007`) triggered automatically on `401` after failed refresh.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Force refresh token expiration while typing `"Running 5 min late"`. | App presents `1.007` Session expired instead of wiping screen silently. |
| 2 | Tap `Sign in` and complete re-authentication. | App returns user to the originating conversation screen. |
| 3 | Inspect chat input box. | Safe unsent draft `"Running 5 min late"` is still preserved. |

- **Expected Final UI State:** Fresh authenticated session with safe draft intact.
- **Expected Frontend Navigation:** Origin: expired session from any authenticated route. Success: re-authentication restores originating route with retained safe draft. Back/Cancel: signs out to `1.001`. Failure: offline stays on `1.007` with Retry.
- **Expected Backend Behavior:** `POST /api/v1/auth/refresh` rejects expired/revoked token; re-auth issues fresh JWT pair.
- **Expected Database Changes:** Old `RefreshSession` marked revoked; new `RefreshSession` created on re-login.
- **Expected Real-Time Behavior:** Socket reconnects automatically with fresh access token.
- **Specific Validation Rules:** Require fresh re-authentication on expired access/refresh tokens; retain only non-sensitive drafts (never persist raw passwords or OTPs).
- **Privacy & Consent Expectations:** Sensitive credentials (passwords/OTPs) are never preserved in draft storage.
- **Story-Specific Negative Scenarios:** Failed re-auth keeps user on `1.007`; token reuse revokes token family.
- **Story-Specific Cancellation Behavior:** Exit logs out cleanly and clears draft if user chooses to switch accounts.
- **Story-Specific Failure & Recovery:** Network offline during re-auth keeps draft and displays Retry (`1.093`).
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Dedicated Session Expired screen + draft preservation
- **Related Boundary Test IDs:** [TC-BND-047](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-047)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-008"></a>
## TC-1.008 — Device sessions (`1.008`)

- **Test Case ID:** `TC-1.008`
- **Related User Story:** `1.008` — Device sessions
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 4; `MeetNow_R1_User_Stories.pdf` p. 6
- **Workflow:** Account recovery
- **Test Case Name:** Verify Device sessions behavior, validations, and recovery
- **Specific Test Objective:** View current/other sessions and revoke access
- **Priority:** `P2` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 2
- **Preconditions:** User has active `RefreshSession` records on Device A (current) and Device B (other).
- **Concrete Test Data:** Two authenticated devices with distinct session IDs.
- **Exact Entry Point:** Device sessions (`1.008`) opened from Settings / Security.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.008` Device sessions on Device A. | Lists Current device (labeled clearly) and Device B as other session. |
| 2 | Tap `Revoke` on Device B and confirm. | Device B session is marked revoked and disappears from active list. |
| 3 | Trigger an authenticated API request on Device B. | Device B receives `401` and transitions to `1.007` Session expired. |
| 4 | Submit a repeated `DELETE /api/v1/auth/sessions/:id` for already-revoked Device B and verify Device A (current session) cannot be unintentionally revoked. | Repeated revoke is idempotent (safe `200`/`404` without error crash); Device A current session remains active and unrelated sessions remain intact. |

- **Expected Final UI State:** Device A remains active; Device B revoked.
- **Expected Frontend Navigation:** Origin: `1.076` Settings / Security. Success: stays on `1.008` with revoked device removed. Back/Cancel: returns to `1.076` Settings. Failure: API error keeps device listed with `1.093` Retry.
- **Expected Backend Behavior:** Proposed `GET /api/v1/auth/sessions` and `DELETE /api/v1/auth/sessions/:id` enforce session ownership.
- **Expected Database Changes:** Sets `RefreshSession.revoked=true` and `revokedAt` for Device B only.
- **Expected Real-Time Behavior:** Terminates Device B active socket connection if present.
- **Specific Validation Rules:** Enforce session ownership on `GET`/`DELETE /auth/sessions`; never expose raw `tokenHash`; keep current session protected from accidental self-revoke.
- **Privacy & Consent Expectations:** Raw `tokenHash` is never returned to the client.
- **Story-Specific Negative Scenarios:** Attempting to revoke another user session returns `403/404`.
- **Story-Specific Cancellation Behavior:** Canceling revoke leaves Device B active.
- **Story-Specific Failure & Recovery:** API failure keeps Device B listed and shows Retry (`1.093`).
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Device sessions list and revoke API/UI
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
