# Acceptance Tests — Workflow 12: Planning branches

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-044"></a>
## TC-1.044 — Counterproposal (`1.044`)

- **Test Case ID:** `TC-1.044`
- **Related User Story:** `1.044` — Counterproposal
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 14; `MeetNow_R1_User_Stories.pdf` p. 25
- **Workflow:** Planning branches
- **Test Case Name:** Verify Counterproposal behavior, validations, and recovery
- **Specific Test Objective:** Revise time/venue/budget and require partner approval
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 10
- **Preconditions:** User opened Counterproposal from `1.043`.
- **Concrete Test Data:** Revised time `Tomorrow 6:00 PM`, venue B, budget `Casual`.
- **Exact Entry Point:** Counterproposal (`1.044`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Change time, venue, and budget. | Updated values reflected clearly. |
| 2 | Tap `Send revision`. | Increments `version`, clears prior approvals, sets status `COUNTERED`. |
| 3 | Verify original proposer must approve the new revision before `CONFIRMED`. | Plan is NOT confirmed until both approve the latest `version`. |

- **Expected Final UI State:** Revised proposal awaits partner approval.
- **Expected Frontend Navigation:** Origin: `1.043` Incoming invite or `1.047` Upcoming dates. Send counterproposal: creates `COUNTERED` revision and returns to `1.038`/`1.047`. Back/Cancel: returns without mutating plan.
- **Expected Backend Behavior:** Optimistic lock on `version` prevents confirming an obsolete revision.
- **Expected Database Changes:** Updates `DatePlan(status=COUNTERED, version+1, revisionCount+1)`.
- **Expected Real-Time Behavior:** Emits `date_invite_updated`.
- **Specific Validation Rules:** Validate revised time/venue/budget, increment `version`, clear prior approvals, and require mutual approval of the latest revision (`PD-009` pending).
- **Privacy & Consent Expectations:** Clear history of revision shown to both users.
- **Story-Specific Negative Scenarios:** Exceeded revision cap (`PD-009`) handled cleanly; venue outage fails closed.
- **Story-Specific Cancellation Behavior:** Back returns to `1.043` without sending revision.
- **Story-Specific Failure & Recovery:** Network error retains edited revision draft.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Counterproposal UI for time/venue/budget + mutual revision approval
- **Related Boundary Test IDs:** [TC-BND-027](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-027); [TC-BND-028](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-028)
- **Related Product Decisions:** `PD-009` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-045"></a>
## TC-1.045 — Plan declined or expired (`1.045`)

- **Test Case ID:** `TC-1.045`
- **Related User Story:** `1.045` — Plan declined or expired
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 14; `MeetNow_R1_User_Stories.pdf` p. 25
- **Workflow:** Planning branches
- **Test Case Name:** Verify Plan declined or expired behavior, validations, and recovery
- **Specific Test Objective:** Recover to chat or start new plan
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 10
- **Preconditions:** Date proposal was declined by partner or passed `expiresAt` (`PD-008`).
- **Concrete Test Data:** Declined plan; expired plan.
- **Exact Entry Point:** Plan declined or expired (`1.045`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.045` after decline or expiry. | Clearly states plan is declined or expired — not confirmed. |
| 2 | Tap `new plan`. | Opens `1.040` Meet now or later. |
| 3 | Tap `Return to chat` / `Back`. | Returns to Conversation (`1.038`); match remains active. |

- **Expected Final UI State:** User returns to chat or starts fresh plan.
- **Expected Frontend Navigation:** Origin: `1.043`/`1.044`/`1.047` upon decline or expiry. `Back to chat`: routes to `1.038`. `New plan`: routes to `1.040`.
- **Expected Backend Behavior:** Declined/expired plan cannot be accepted later (`409`).
- **Expected Database Changes:** `DatePlan.status` = `DECLINED` or `EXPIRED`.
- **Expected Real-Time Behavior:** Emits `date_invite_updated`.
- **Specific Validation Rules:** Display `DECLINED` or `EXPIRED` status accurately without actionable confirm controls; offer `Back to chat` or `New plan` recovery.
- **Privacy & Consent Expectations:** Neutral wording; no shaming.
- **Story-Specific Negative Scenarios:** Accepting expired plan blocked.
- **Story-Specific Cancellation Behavior:** Back returns to `1.038`.
- **Story-Specific Failure & Recovery:** Restart hydrates `DECLINED`/`EXPIRED` accurately.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Declined/expired plan screen + expiry job
- **Related Boundary Test IDs:** [TC-BND-025](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-025); [TC-BND-026](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-026)
- **Related Product Decisions:** `PD-008` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-046"></a>
## TC-1.046 — Confirmed date (`1.046`)

- **Test Case ID:** `TC-1.046`
- **Related User Story:** `1.046` — Confirmed date
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 14; `MeetNow_R1_User_Stories.pdf` p. 26
- **Workflow:** Planning branches
- **Test Case Name:** Verify Confirmed date behavior, validations, and recovery
- **Specific Test Objective:** Show mutually approved plan with share plan and cancel
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 10
- **Preconditions:** Both participants approved the **same `DatePlan` version**.
- **Concrete Test Data:** Confirmed plan `version=2`.
- **Exact Entry Point:** Confirmed date (`1.046`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.046` on both devices. | Displays `"Both approved"`, confirmed venue/time, `share plan`, `cancel`, and `Open plan`. |
| 2 | Verify Date Mode is **NOT** auto-started yet. | Date Mode remains `INACTIVE` until explicit `Start date` (`1.052`). |
| 3 | Tap `share plan`. | Opens Share date plan (`1.058`). |

- **Expected Final UI State:** Confirmed plan ready for `1.048` Directions / `1.052` Start Date.
- **Expected Frontend Navigation:** Origin: `1.043`/`1.044`/`1.047`/`1.038` after mutual approval. Directions: opens `1.048`. Arrival: opens `1.049`. Share plan: opens `1.058`. Start date: opens `1.052`. Cancel: cancels plan cleanly.
- **Expected Backend Behavior:** Ensures both approvals exist for current `version`; `cancel` sets `CANCELLED` and revokes shares.
- **Expected Database Changes:** `DatePlan.status = CONFIRMED`.
- **Expected Real-Time Behavior:** Emits `date_invite_updated` on cancel.
- **Specific Validation Rules:** Display `CONFIRMED` plan only after mutual approval of the latest `version`; never auto-activate Date Mode upon confirmation.
- **Privacy & Consent Expectations:** No auto-sharing of plan without explicit user action (`1.058`).
- **Story-Specific Negative Scenarios:** Single-user approval cannot load `1.046` as confirmed.
- **Story-Specific Cancellation Behavior:** `cancel` prompts confirmation and notifies partner.
- **Story-Specific Failure & Recovery:** Offline device shows last confirmed plan read-only with `1.088` notice.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Unified confirmed hub with cancel + share plan
- **Related Boundary Test IDs:** [TC-BND-030](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-030); [TC-BND-033](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-033)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-047"></a>
## TC-1.047 — Upcoming dates (`1.047`)

- **Test Case ID:** `TC-1.047`
- **Related User Story:** `1.047` — Upcoming dates
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 14; `MeetNow_R1_User_Stories.pdf` p. 26
- **Workflow:** Planning branches
- **Test Case Name:** Verify Upcoming dates behavior, validations, and recovery
- **Specific Test Objective:** View planned/confirmed dates and reschedule
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 10
- **Preconditions:** User has 1 `PROPOSED` and 1 `CONFIRMED` date.
- **Concrete Test Data:** Upcoming dates list.
- **Exact Entry Point:** Upcoming dates (`1.047`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.047`. | Lists both `Planned` and `confirmed` dates sorted chronologically. |
| 2 | Tap `View plan`. | Opens `1.046` Confirmed date or `1.043` Incoming invite. |
| 3 | Tap `reschedule`. | Opens Counterproposal (`1.044`). |
| 4 | Navigate back to `1.047` Upcoming dates while a separate independent `PROPOSED`/`CONFIRMED` plan remains in the list. | `1.047` is active and displays the independent upcoming plan. |
| 5 | Cancel or expire that independent plan via `date_invite_updated` event while viewing `1.047`. | List refreshes immediately removing the cancelled/expired plan so no stale actionable plan remains. |

- **Expected Final UI State:** Accurate upcoming dates view.
- **Expected Frontend Navigation:** Origin: `1.037` Chats / `1.020` Home. View plan: opens `1.046` or `1.043`. Reschedule: opens `1.044`. Empty: shows `1.094`. Back: returns to originating hub.
- **Expected Backend Behavior:** Queries `DatePlan` where `users` contains userId and status in `[PROPOSED, COUNTERED, CONFIRMED]`.
- **Expected Database Changes:** Read-only query.
- **Expected Real-Time Behavior:** Refreshes on `date_invite_updated`.
- **Specific Validation Rules:** Query only participant-owned plans in `[PROPOSED, COUNTERED, CONFIRMED]` sorted chronologically; exclude cancelled/completed plans.
- **Privacy & Consent Expectations:** Only participant plans visible.
- **Story-Specific Negative Scenarios:** Cancelled/completed dates appear in `1.067` Date history instead.
- **Story-Specific Cancellation Behavior:** Back returns to originating hub.
- **Story-Specific Failure & Recovery:** Empty list shows `1.094` empty state; error shows `1.093`.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Upcoming dates list screen + GET endpoint
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
