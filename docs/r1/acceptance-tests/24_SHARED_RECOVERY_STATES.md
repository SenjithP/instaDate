# Acceptance Tests — Workflow 24: Shared recovery states

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-092"></a>
## TC-1.092 — Loading / pending (`1.092`)

- **Test Case ID:** `TC-1.092`
- **Related User Story:** `1.092` — Loading / pending
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 26; `MeetNow_R1_User_Stories.pdf` p. 49
- **Workflow:** Shared recovery states
- **Test Case Name:** Verify Loading / pending behavior, validations, and recovery
- **Specific Test Objective:** Progress + cancel where safe + no duplicate action
- **Priority:** `P2` | **Test Layer:** Component, E2E | **Implementation Phase:** Phase 18
- **Preconditions:** Any async submission in flight (e.g., `Like`, `Send invite`, `Submit report`).
- **Concrete Test Data:** Delayed mock response (`2s`).
- **Exact Entry Point:** Shared Loading / pending state (`1.092`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Trigger submit and rapidly tap button 3 times. | Progress indicator appears, button disables during flight, and **only 1 request** executes. |
| 2 | Tap `Cancel` where cancellation is safe. | Returns cleanly without leaving corrupted state. |

- **Expected Final UI State:** Single confirmed outcome.
- **Expected Frontend Navigation:** Origin: any async action. Confirmed `2xx`: transitions to `1.095` or target screen. Cancel (where safe): returns to `IDLE` on originating screen. Failure: transitions to `1.093`.
- **Expected Backend Behavior:** Idempotency preserved on repeat requests.
- **Expected Database Changes:** Single DB write only.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Disable duplicate submission triggers while async request is in flight (`SM34-T01`) and permit cancellation only where safe without corrupting state.
- **Privacy & Consent Expectations:** Honest pending state; no premature success.
- **Story-Specific Negative Scenarios:** No spinner stuck forever after timeout.
- **Story-Specific Cancellation Behavior:** Cancel available only where safe.
- **Story-Specific Failure & Recovery:** Timeout transitions cleanly to `1.093`.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Standardized idempotent/cancel-safe loading component
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046); [TC-BND-047](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-047)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-093"></a>
## TC-1.093 — Error / offline (`1.093`)

- **Test Case ID:** `TC-1.093`
- **Related User Story:** `1.093` — Error / offline
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 26; `MeetNow_R1_User_Stories.pdf` p. 49
- **Workflow:** Shared recovery states
- **Test Case Name:** Verify Error / offline behavior, validations, and recovery
- **Specific Test Objective:** Plain-English failure + retry + retain safe draft
- **Priority:** `P1` | **Test Layer:** Component, E2E | **Implementation Phase:** Phase 18
- **Preconditions:** Network or server error occurs during a user action.
- **Concrete Test Data:** Simulated HTTP `500` or offline error during form edit.
- **Exact Entry Point:** Shared Error / offline state (`1.093`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Submit form while backend returns `500`. | Shows plain-English error explaining failure (never success). |
| 2 | Verify user safe draft text remains. | Draft is intact. |
| 3 | Tap `Retry` after backend recovers. | Completes cleanly without duplicate writes. |

- **Expected Final UI State:** Recovered cleanly or safely retained draft.
- **Expected Frontend Navigation:** Origin: any failed/offline request (`SM34-T03`). Retry: re-attempts idempotently with retained safe draft. Back/Help: returns to originating screen or opens `1.086`.
- **Expected Backend Behavior:** Server returns structured error code + safe message.
- **Expected Database Changes:** No partial DB writes on failure.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Display plain-English failure reason (`SM34-T03`) with `Retry` while retaining safe input drafts only (never passwords or OTPs).
- **Privacy & Consent Expectations:** Sensitive inputs (passwords/OTPs) never persisted in draft.
- **Story-Specific Negative Scenarios:** Never leaks raw stack trace.
- **Story-Specific Cancellation Behavior:** Back returns safely keeping draft where appropriate.
- **Story-Specific Failure & Recovery:** Clear Retry / Back / Help options.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Standardized draft-preserving error recovery component
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-094"></a>
## TC-1.094 — Empty / denied (`1.094`)

- **Test Case ID:** `TC-1.094`
- **Related User Story:** `1.094` — Empty / denied
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 26; `MeetNow_R1_User_Stories.pdf` p. 50
- **Workflow:** Shared recovery states
- **Test Case Name:** Verify Empty / denied behavior, validations, and recovery
- **Specific Test Objective:** Explain missing data/permission + offer alternative
- **Priority:** `P2` | **Test Layer:** Component, E2E | **Implementation Phase:** Phase 18
- **Preconditions:** A screen has missing data or denied OS permission (e.g., empty chats, denied camera/location).
- **Concrete Test Data:** Empty dataset; denied permission.
- **Exact Entry Point:** Shared Empty / denied state (`1.094`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open empty view or denied-permission screen. | Explains clearly why view is empty or permission is needed. |
| 2 | Verify alternative action is shown (`settings`, `existing chats`, `Adjust filters`, `Back`). | User is never trapped on a blank screen. |

- **Expected Final UI State:** Clear guidance with safe exit/alternative.
- **Expected Frontend Navigation:** Origin: empty dataset or denied permission (`SM34-T05`). Action (`settings`, `Adjust filters`, `existing chats`): routes to chosen recovery destination. Back: returns to origin.
- **Expected Backend Behavior:** NOT_APPLICABLE (client presentation of empty/403 state).
- **Expected Database Changes:** NOT_APPLICABLE.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Distinguish empty datasets and denied OS permissions (`SM34-T05`) from errors/success and provide actionable alternatives (`settings`, `Adjust filters`, `existing chats`).
- **Privacy & Consent Expectations:** Denied permissions never bypassed silently.
- **Story-Specific Negative Scenarios:** Never confuses empty state with network error (`1.093`).
- **Story-Specific Cancellation Behavior:** `Back` returns cleanly.
- **Story-Specific Failure & Recovery:** Re-checking permission after OS Settings updates view.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Standardized empty/denied component across all screens
- **Related Boundary Test IDs:** [TC-BND-011](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-011); [TC-BND-012](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-012)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-095"></a>
## TC-1.095 — Success / exit (`1.095`)

- **Test Case ID:** `TC-1.095`
- **Related User Story:** `1.095` — Success / exit
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 26; `MeetNow_R1_User_Stories.pdf` p. 50
- **Workflow:** Shared recovery states
- **Test Case Name:** Verify Success / exit behavior, validations, and recovery
- **Specific Test Objective:** Confirmation + undo where possible + clean return
- **Priority:** `P2` | **Test Layer:** Component, E2E | **Implementation Phase:** Phase 18
- **Preconditions:** An action succeeded with server confirmation (e.g., mute, block, save profile).
- **Concrete Test Data:** Confirmed `200`/`201` response.
- **Exact Entry Point:** Shared Success / exit state (`1.095`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Complete a confirmed action. | Displays clear confirmation only **after** server success. |
| 2 | Where reversible (e.g., mute), tap `Undo`. | Reverts cleanly. |
| 3 | Tap `Done`. | Returns to originating screen cleanly. |

- **Expected Final UI State:** Clean confirmed return to hub/origin.
- **Expected Frontend Navigation:** Origin: confirmed `2xx` mutation (`SM34-T02`). `Undo` (where safe): reverts action cleanly. `Done`: returns to originating hub/screen.
- **Expected Backend Behavior:** Only triggered on confirmed 2xx response.
- **Expected Database Changes:** Persisted before UI confirms success.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Render `1.095` confirmation only after confirmed `2xx` persistence (`SM34-T02`); expose `Undo` only for safe reversible actions.
- **Privacy & Consent Expectations:** Clear confirmation copy.
- **Story-Specific Negative Scenarios:** Failed action must NEVER render `1.095`.
- **Story-Specific Cancellation Behavior:** `Undo` offered only where safe/reversible.
- **Story-Specific Failure & Recovery:** Restart reflects persisted confirmed state.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Standardized success/undo/return component
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
