# Acceptance Tests — Workflow 22: Exit and support

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-084"></a>
## TC-1.084 — Unmatch (`1.084`)

- **Test Case ID:** `TC-1.084`
- **Related User Story:** `1.084` — Unmatch
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 24; `MeetNow_R1_User_Stories.pdf` p. 45
- **Workflow:** Exit and support
- **Test Case Name:** Verify Unmatch behavior, validations, and recovery
- **Specific Test Objective:** Unmatch with optional reason; report remains available
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 14
- **Preconditions:** Active match between User A and User B.
- **Concrete Test Data:** Optional reason `"No longer a fit"`.
- **Exact Entry Point:** Unmatch (`1.084`) opened from `1.039`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect screen. | Shows optional reason input and explicit note that `report remains available`. |
| 2 | Confirm `Unmatch`. | Match becomes `UNMATCHED`, compass stops, chat becomes read-only. |
| 3 | Tap `Report` after unmatching. | Opens `1.062` Report cleanly. |

- **Expected Final UI State:** Unmatched safely with post-unmatch reporting intact.
- **Expected Frontend Navigation:** Origin: `1.039` Chat options. Confirm unmatch: removes chat access and routes to `1.037` Chats (with post-unmatch `1.062` Report option). Cancel/Back: stays in `1.038`/`1.039`.
- **Expected Backend Behavior:** `POST /api/v1/matches/:matchId/unmatch` records optional `unmatchReason` and preserves report link.
- **Expected Database Changes:** Updates `Match.status=UNMATCHED`, `unmatchedBy`, `unmatchReason`.
- **Expected Real-Time Behavior:** Emits `match_unmatched` and `location_share_stopped`.
- **Specific Validation Rules:** Require explicit unmatch confirmation with optional reason; update `Match.status=UNMATCHED` without blocking post-unmatch `1.062` reporting.
- **Privacy & Consent Expectations:** Partner sees neutral unmatch without optional private reason.
- **Story-Specific Negative Scenarios:** Duplicate unmatch is idempotent.
- **Story-Specific Cancellation Behavior:** Back/Cancel keeps match active.
- **Story-Specific Failure & Recovery:** Offline error keeps match active with Retry.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/matches/:id/unmatch)
- **Missing Automated Coverage:** Optional reason UI + post-unmatch report entry
- **Related Boundary Test IDs:** [TC-BND-042](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-042)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-009`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-085"></a>
## TC-1.085 — Log out (`1.085`)

- **Test Case ID:** `TC-1.085`
- **Related User Story:** `1.085` — Log out
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 24; `MeetNow_R1_User_Stories.pdf` p. 45
- **Workflow:** Exit and support
- **Test Case Name:** Verify Log out behavior, validations, and recovery
- **Specific Test Objective:** Confirm or cancel log out
- **Priority:** `P2` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 16
- **Preconditions:** Authenticated user opens Log out (`1.085`).
- **Concrete Test Data:** Active session token.
- **Exact Entry Point:** Log out (`1.085`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Tap `Log out` and choose `cancel`. | User remains logged in. |
| 2 | Tap `Log out` and confirm. | Revokes current `RefreshSession`, clears local tokens, disconnects socket, navigates to `1.001`. |

- **Expected Final UI State:** Logged out cleanly on `1.001`.
- **Expected Frontend Navigation:** Origin: `1.076` Settings. Confirm: revokes current session and routes to `1.001` Welcome. Cancel/Back: preserves session and returns to `1.076`.
- **Expected Backend Behavior:** `POST /api/v1/auth/logout` revokes current session only.
- **Expected Database Changes:** Sets `RefreshSession.revoked=true`.
- **Expected Real-Time Behavior:** Calls `disconnectSocket()`.
- **Specific Validation Rules:** Require explicit logout confirmation; revoke only current `RefreshSession`, disconnect socket, and clear sensitive local tokens.
- **Privacy & Consent Expectations:** Sensitive local storage cleared on logout.
- **Story-Specific Negative Scenarios:** Expired token still clears local session cleanly.
- **Story-Specific Cancellation Behavior:** `cancel` preserves session.
- **Story-Specific Failure & Recovery:** Offline logout still clears local tokens safely.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Explicit confirmation dialog before logout
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-086"></a>
## TC-1.086 — Help center (`1.086`)

- **Test Case ID:** `TC-1.086`
- **Related User Story:** `1.086` — Help center
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 24; `MeetNow_R1_User_Stories.pdf` p. 46
- **Workflow:** Exit and support
- **Test Case Name:** Verify Help center behavior, validations, and recovery
- **Specific Test Objective:** FAQ + contact support + safety help
- **Priority:** `P1` | **Test Layer:** Component, E2E | **Implementation Phase:** Phase 17
- **Preconditions:** User taps `Help` from any screen footer or Settings.
- **Concrete Test Data:** FAQ entries, contact support, safety help.
- **Exact Entry Point:** Help center (`1.086`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.086` from footer `Help`. | Displays FAQ, `contact support`, and `safety help`. |
| 2 | Tap `Contact`. | Opens Support ticket (`1.087`). |
| 3 | Tap `safety help`. | Opens Safety center (`1.056`). |

- **Expected Final UI State:** User reads FAQ or enters `1.087`/`1.056`.
- **Expected Frontend Navigation:** Origin: `1.076` Settings, `1.010`, `1.016`, or screen footer. `Contact`: routes to `1.087`. `Safety help`: routes to `1.056`. Back: returns to exact originating screen.
- **Expected Backend Behavior:** Static/cached FAQ; no login required for basic help.
- **Expected Database Changes:** NOT_APPLICABLE.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Provide FAQ, contact support (`1.087`), and bundled offline safety help (`1.056`) accessible even to blocked or underage users.
- **Privacy & Consent Expectations:** Accessible to blocked/underage users needing support.
- **Story-Specific Negative Scenarios:** Offline still displays bundled safety help.
- **Story-Specific Cancellation Behavior:** Back returns to exact originating screen.
- **Story-Specific Failure & Recovery:** Bundle fallback works offline.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Help center screen with FAQ & safety help
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-087"></a>
## TC-1.087 — Support ticket (`1.087`)

- **Test Case ID:** `TC-1.087`
- **Related User Story:** `1.087` — Support ticket
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 24; `MeetNow_R1_User_Stories.pdf` p. 46
- **Workflow:** Exit and support
- **Test Case Name:** Verify Support ticket behavior, validations, and recovery
- **Specific Test Objective:** Submit support ticket with category/details/status
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 17
- **Preconditions:** User opened Support ticket (`1.087`) from `1.086` or `1.010`.
- **Concrete Test Data:** Category `Eligibility`, details `"Entered wrong birth year"`.
- **Exact Entry Point:** Support ticket (`1.087`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Submit with empty details. | Validation error requires description. |
| 2 | Select `Eligibility`, enter details, tap `Submit`. | Creates `SupportTicket(status=OPEN)` and shows ticket ID + status. |

- **Expected Final UI State:** Ticket saved with visible status.
- **Expected Frontend Navigation:** Origin: `1.086` Help center or `1.010` Age restriction. Submit: displays ticket ID & status on `1.087`. Back/Cancel: returns to `1.086`/`1.010`. Failure: retains draft with Retry.
- **Expected Backend Behavior:** Proposed `POST /api/v1/support/tickets` and `GET /api/v1/support/tickets` (`PD-023`).
- **Expected Database Changes:** Inserts `SupportTicket`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Validate support ticket category and details; persist `SupportTicket` owned by authenticated/submitting user and display ticket ID + status (`PD-023` pending).
- **Privacy & Consent Expectations:** User sees only own tickets.
- **Story-Specific Negative Scenarios:** Oversized text rejected.
- **Story-Specific Cancellation Behavior:** Back preserves unsent draft.
- **Story-Specific Failure & Recovery:** Offline failure retains draft and offers Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Support ticket UI + API + status tracking
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `PD-023` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
