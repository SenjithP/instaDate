# Acceptance Tests — Workflow 14: Date Mode

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-052"></a>
## TC-1.052 — Date Mode (`1.052`)

- **Test Case ID:** `TC-1.052`
- **Related User Story:** `1.052` — Date Mode
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 16; `MeetNow_R1_User_Stories.pdf` p. 29
- **Workflow:** Date Mode
- **Test Case Name:** Verify Date Mode behavior, validations, and recovery
- **Specific Test Objective:** Explicitly Start date and access safety tools or end date
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 13
- **Preconditions:** Mutually confirmed `DatePlan` exists (`1.046`).
- **Concrete Test Data:** Confirmed plan with `DateModeSession` initially `INACTIVE`.
- **Exact Entry Point:** Date Mode (`1.052`) at `/date-mode/[meetupId]`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Confirm venue with both users on `1.046`. | Date Mode remains **`INACTIVE`** — must NOT auto-activate. |
| 2 | User A taps `Start date` explicitly. | Date Mode activates (`ACTIVE`), showing safety tools, 20m check-in schedule, and `End date`. |
| 3 | Verify `Fake call`, `SOS`, and `End date` controls are accessible. | All three tools visible without extra paywalls. |

- **Expected Final UI State:** Date Mode `ACTIVE` after explicit start.
- **Expected Frontend Navigation:** Origin: `1.046` Confirmed date via explicit `Start date`. Check-in: opens `1.053`. Fake call: opens `1.054`. SOS: opens `1.059`. End date: opens `1.055`.
- **Expected Backend Behavior:** Date Mode starts only on explicit `POST` start endpoint, never inside venue confirmation.
- **Expected Database Changes:** Creates `DateModeSession(status=ACTIVE, startedByUserId, startedAt)` with per-participant check-in schedule.
- **Expected Real-Time Behavior:** Notifies participant device cleanly.
- **Specific Validation Rules:** Require explicit `Start date` action on a confirmed plan (`1.046`); record actual `startedAt` and start 20-minute check-in schedule.
- **Privacy & Consent Expectations:** Core safety tools are completely free.
- **Story-Specific Negative Scenarios:** Unconfirmed plan cannot start Date Mode (`400`).
- **Story-Specific Cancellation Behavior:** `End date` opens `1.055`.
- **Story-Specific Failure & Recovery:** App restart while `ACTIVE` reopens active Date Mode with accurate elapsed timer.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (auto DATE_MODE_ACTIVE — must fix)
- **Missing Automated Coverage:** Explicit Start date button and state transition
- **Related Boundary Test IDs:** [TC-BND-033](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-033)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-008;TR-010`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-053"></a>
## TC-1.053 — 20-minute check-in (`1.053`)

- **Test Case ID:** `TC-1.053`
- **Related User Story:** `1.053` — 20-minute check-in
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 16; `MeetNow_R1_User_Stories.pdf` p. 29
- **Workflow:** Date Mode
- **Test Case Name:** Verify 20-minute check-in behavior, validations, and recovery
- **Specific Test Objective:** Respond All good / fake call / need help to 20m check-in
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 13
- **Preconditions:** Date Mode is `ACTIVE` (`1.052`) for User A and User B; controlled test clock active.
- **Concrete Test Data:** Clock advanced to `+20 minutes`.
- **Exact Entry Point:** 20-minute check-in (`1.053`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Advance test clock to 20 minutes after Date Mode start. | Check-in prompt appears with `All good`, `fake call`, and `need help`. |
| 2 | Leave User B check-in **unanswered** and run background sweep. | User B status recorded as **`UNANSWERED`** — **never `ALL_GOOD`**. |
| 3 | User A taps `All good` and `Respond`. | Records `ALL_GOOD` for **User A only**; User B stays `UNANSWERED`. |
| 4 | User A selects `fake call` (next due) or `need help`. | Opens Fake call (`1.054`) or SOS (`1.059`) respectively. |

- **Expected Final UI State:** Accurate independent check-in status persisted.
- **Expected Frontend Navigation:** Origin: `1.052` Date Mode at 20-min check-in due. `All good`: returns to `1.052`. `Need a call`: launches `1.054`. `Need help`: routes to `1.059`/`1.056`.
- **Expected Backend Behavior:** Check-in endpoint updates only authenticated user entry in `checkIns[]`; sweep marks overdue unanswered entries `UNANSWERED`.
- **Expected Database Changes:** `DateModeSession.checkIns` stores independent per-user records.
- **Expected Real-Time Behavior:** Emits `meetup_checkin_due` per participant.
- **Specific Validation Rules:** Schedule first safety check-in 20 minutes after actual Date Mode start; record independent per-participant status (`UNANSWERED` if ignored, never `ALL_GOOD`).
- **Privacy & Consent Expectations:** One participant never speaks for the other.
- **Story-Specific Negative Scenarios:** Unanswered check-in cannot auto-write `ALL_GOOD`.
- **Story-Specific Cancellation Behavior:** Dismissing check-in leaves status `UNANSWERED`, never `ALL_GOOD`.
- **Story-Specific Failure & Recovery:** Offline response retries cleanly without overwriting newer status.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (checkin & sweep)
- **Missing Automated Coverage:** Stop auto-recording ALL_GOOD on snooze; record UNANSWERED
- **Related Boundary Test IDs:** [TC-BND-034](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-034); [TC-BND-035](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-035)
- **Related Product Decisions:** `PD-017` | **Related Technical Risks:** `TR-001`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-054"></a>
## TC-1.054 — Fake call (`1.054`)

- **Test Case ID:** `TC-1.054`
- **Related User Story:** `1.054` — Fake call
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 16; `MeetNow_R1_User_Stories.pdf` p. 30
- **Workflow:** Date Mode
- **Test Case Name:** Verify Fake call behavior, validations, and recovery
- **Specific Test Objective:** Trigger or dismiss simulated incoming call
- **Priority:** `P1` | **Test Layer:** Component, E2E | **Implementation Phase:** Phase 13
- **Preconditions:** User is in active Date Mode (`1.052`) OR opened `QuickCheckInModal` (`NEED_A_CALL`).
- **Concrete Test Data:** Local device vibration enabled; emergency contact name `"Mom"` (or fallback label).
- **Exact Entry Point:** Fake call (`1.054`) from `1.052` or `1.053`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | From Date Mode (`1.052`), tap `Fake Call`. | Simulated incoming-call modal appears immediately with caller name and vibration. |
| 2 | Tap `Dismiss` / `Decline` (or `Accept`). | Modal closes, `Vibration.cancel()` runs, and user returns to Date Mode. |
| 3 | From `QuickCheckInModal` (`NEED_A_CALL`), select `Need a call` and tap Done. | MUST actually open the simulated call UI — **must NOT show an alert claiming a call was triggered without starting simulation**. |
| 4 | Dismiss or complete the simulated call launched from `QuickCheckInModal`. | `Vibration.cancel()` runs and user returns safely to the originating screen (`1.052` Date Mode) without false alert or stuck modal. |
| 5 | Confirm device call log and SOS table. | No real phone call is placed and no SOS event is created or modified. |

- **Expected Final UI State:** Simulated call dismissed; user safely back on originating screen.
- **Expected Frontend Navigation:** Origin: `1.052` Date Mode or `1.053` `QuickCheckInModal` (`NEED_A_CALL`). Dismiss/Decline/Accept: closes simulation and returns cleanly to originating screen.
- **Expected Backend Behavior:** NOT_APPLICABLE — Fake call is a purely local client-side simulation (no HTTP call required).
- **Expected Database Changes:** NOT_APPLICABLE — no DB mutation (unrelated SOS status unchanged).
- **Expected Real-Time Behavior:** NOT_APPLICABLE — local UI only.
- **Specific Validation Rules:** Launch local simulated incoming call from both Date Mode and `QuickCheckInModal` `NEED_A_CALL`; cancel vibration/audio on dismiss without placing real calls or SOS.
- **Privacy & Consent Expectations:** No external telecom call, no false alert notification, discreet exit.
- **Story-Specific Negative Scenarios:** Double-tap does not stack duplicate modals; missing emergency contact uses neutral fallback caller name.
- **Story-Specific Cancellation Behavior:** `Decline` / `Accept` cancels vibration/audio cleanly.
- **Story-Specific Failure & Recovery:** Works 100% offline with zero network dependency.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Actual simulated call trigger from QuickCheckInModal NEED_A_CALL entry point
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-055"></a>
## TC-1.055 — End date (`1.055`)

- **Test Case ID:** `TC-1.055`
- **Related User Story:** `1.055` — End date
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 16; `MeetNow_R1_User_Stories.pdf` p. 30
- **Workflow:** Date Mode
- **Test Case Name:** Verify End date behavior, validations, and recovery
- **Specific Test Objective:** Confirm completion or leave with report access
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 13
- **Preconditions:** Date Mode is `ACTIVE` (`1.052`).
- **Concrete Test Data:** End choices: reached home safely = `true`; leave without reaching home = `false`.
- **Exact Entry Point:** End date (`1.055`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Tap `End date` and choose `leave` (`reachedHomeSafely: false`). | Date Mode ends cleanly without forcing `reachedHomeSafely: true`. |
| 2 | Verify direct `report` action is visible. | User can jump directly to Report (`1.062`). |
| 3 | Confirm completion on another session. | Date transitions to `COMPLETED` and offers Private date feedback (`1.066`). |

- **Expected Final UI State:** Date Mode ended; feedback (`1.066`) or report (`1.062`) available.
- **Expected Frontend Navigation:** Origin: `1.052` Date Mode (`End date`). Confirm end: routes to `1.066` Private date feedback or `1.046`/`1.038`. Report: opens `1.062`. Back/Cancel: returns to `1.052` active Date Mode.
- **Expected Backend Behavior:** `POST` end endpoint accepts boolean `reachedHomeSafely` honestly (never hardcoded `true`).
- **Expected Database Changes:** Sets `DateModeSession.status=ENDED`, `endedAt`, `reachedHomeSafely`, and `DatePlan.status=COMPLETED`.
- **Expected Real-Time Behavior:** Updates partner status cleanly without leaking safety report action.
- **Specific Validation Rules:** Require explicit user choice for `reachedHomeSafely` (never hardcode `true`), end `DateModeSession` cleanly without cancelling active SOS, and expose `1.062` Report.
- **Privacy & Consent Expectations:** Report option remains discreet and private.
- **Story-Specific Negative Scenarios:** Ending twice is idempotent.
- **Story-Specific Cancellation Behavior:** Cancel returns to active Date Mode.
- **Story-Specific Failure & Recovery:** Offline failure retains end confirmation option and Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Explicit reached-home toggle (not hardcoded true) + direct report link
- **Related Boundary Test IDs:** [TC-BND-041](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-041)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
