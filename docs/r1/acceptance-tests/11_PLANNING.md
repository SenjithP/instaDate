# Acceptance Tests — Workflow 11: Planning

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-040"></a>
## TC-1.040 — Meet now or later (`1.040`)

- **Test Case ID:** `TC-1.040`
- **Related User Story:** `1.040` — Meet now or later
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 13; `MeetNow_R1_User_Stories.pdf` p. 23
- **Workflow:** Planning
- **Test Case Name:** Verify Meet now or later behavior, validations, and recovery
- **Specific Test Objective:** Choose time/activity/budget for date plan
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 10
- **Preconditions:** Active match; user taps `date invite` / `meet now` from `1.038` or `1.036`.
- **Concrete Test Data:** Time `Tonight 7:00 PM`, activity `Coffee`, budget `Moderate`.
- **Exact Entry Point:** Meet now or later (`1.040`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Choose valid time (`Tonight 7:00 PM`), activity (`Coffee`), and budget (`Moderate`). | Selections displayed clearly. |
| 2 | Switch timing mode between `Now` and `Later` and back. | Compatible valid activity and budget selections are preserved across mode changes without submitting a proposal. |
| 3 | Introduce invalid or unselected activity/budget inputs and tap `Continue`. | Inline validation blocks progression and prevents any proposal submission. |
| 4 | Restore valid activity (`Coffee`) and budget (`Moderate`) selections and tap `Continue`. | Advances to Venue options (`1.041`) carrying the valid selections without premature proposal submission. |

- **Expected Final UI State:** Draft criteria passed to `1.041`.
- **Expected Frontend Navigation:** Origin: `1.038` Conversation or `1.036` Mutual match. Continue (valid inputs): routes to `1.041` Venue options. Back/Cancel: returns to `1.038` without creating a proposal.
- **Expected Backend Behavior:** No DB write required yet (or saved as draft only); no premature date confirmation.
- **Expected Database Changes:** NOT_APPLICABLE until proposal sent (`1.042`).
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Validate time (`Now` or future `Later` timestamp), activity, and budget without creating or confirming a `DatePlan` prematurely.
- **Privacy & Consent Expectations:** No private home addresses allowed as meetup category.
- **Story-Specific Negative Scenarios:** Past timestamp rejected.
- **Story-Specific Cancellation Behavior:** Back returns to `1.038`.
- **Story-Specific Failure & Recovery:** Offline error retains time/activity/budget selections.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Unified time/activity/budget screen
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-041"></a>
## TC-1.041 — Venue options (`1.041`)

- **Test Case ID:** `TC-1.041`
- **Related User Story:** `1.041` — Venue options
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 13; `MeetNow_R1_User_Stories.pdf` p. 23
- **Workflow:** Planning
- **Test Case Name:** Verify Venue options behavior, validations, and recovery
- **Specific Test Objective:** Show real public venues with hours/accessibility/directions
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 10
- **Preconditions:** User advanced from `1.040`; isolated mock Google Places venue provider configured (`PD-010`).
- **Concrete Test Data:** Public venue with real hours/accessibility/directions; simulated provider `503` failure.
- **Exact Entry Point:** Venue options (`1.041`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Load venue options with mock provider returning 3 real venues. | Shows public venue name, hours, accessibility, and directions info. |
| 2 | Simulate provider `503` error. | Displays `1.093` Error/Retry — **must NOT display hardcoded fabricated venues**. |
| 3 | Select a verified public venue and tap `Select venue`. | Advances to Date proposal (`1.042`). |

- **Expected Final UI State:** Real venue selected for review in `1.042`.
- **Expected Frontend Navigation:** Origin: `1.040` Meet now or later. Select venue: routes to `1.042` Date proposal (or `1.044` if countering). Back: returns to `1.040`. Provider failure: stays on `1.041` with `1.093` Retry.
- **Expected Backend Behavior:** Venue endpoint proxies configured provider; fails closed with `503` when unavailable.
- **Expected Database Changes:** NOT_APPLICABLE (draft selection only).
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Query real public venue provider (`PD-010` pending) with status/hours/accessibility; fail closed on provider error and never fabricate venues.
- **Privacy & Consent Expectations:** Public venues only; no private residences surfaced.
- **Story-Specific Negative Scenarios:** Provider timeout; closed venue warning; empty results.
- **Story-Specific Cancellation Behavior:** Back returns to `1.040`.
- **Story-Specific Failure & Recovery:** Provider failure offers Retry or returning to chat.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/meetup/suggest)
- **Missing Automated Coverage:** Real venue provider status/hours/accessibility; fail closed if unavailable
- **Related Boundary Test IDs:** [TC-BND-029](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-029)
- **Related Product Decisions:** `PD-010` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-042"></a>
## TC-1.042 — Date proposal (`1.042`)

- **Test Case ID:** `TC-1.042`
- **Related User Story:** `1.042` — Date proposal
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 13; `MeetNow_R1_User_Stories.pdf` p. 24
- **Workflow:** Planning
- **Test Case Name:** Verify Date proposal behavior, validations, and recovery
- **Specific Test Objective:** Review time/venue and send invite (not auto-confirmed)
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 10
- **Preconditions:** User selected time (`1.040`) and real public venue (`1.041`).
- **Concrete Test Data:** Review summary with time, venue, hours, and budget.
- **Exact Entry Point:** Date proposal (`1.042`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect proposal review summary. | Displays exact selected time, venue, address, and hours. |
| 2 | Tap `Send invite`. | Creates `DatePlan` with status `PROPOSED` — **NOT `CONFIRMED`** — and notifies partner. |

- **Expected Final UI State:** Pending proposal awaits partner response (`1.043`).
- **Expected Frontend Navigation:** Origin: `1.041` Venue options. Send proposal: creates `PROPOSED` plan and returns to `1.038` / `1.047` (never `1.046`). Edit/Back: returns to `1.041`/`1.040`.
- **Expected Backend Behavior:** Creates `DatePlan(status=PROPOSED, version=1, approvals={proposer})`.
- **Expected Database Changes:** One `DatePlan` document persisted in `PROPOSED` state.
- **Expected Real-Time Behavior:** Emits `date_invite_updated` to partner.
- **Specific Validation Rules:** Require explicit proposal review before sending; create `DatePlan` in `PROPOSED` state (`PD-008` expiry pending), never `CONFIRMED`.
- **Privacy & Consent Expectations:** No venue booking or payment falsely promised.
- **Story-Specific Negative Scenarios:** Cannot confirm own invite; past time rejected.
- **Story-Specific Cancellation Behavior:** Back edits venue without sending invite.
- **Story-Specific Failure & Recovery:** Offline error retains draft and offers Retry without duplicate invite.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Unified proposal review before send
- **Related Boundary Test IDs:** [TC-BND-024](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-024)
- **Related Product Decisions:** `PD-008` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-043"></a>
## TC-1.043 — Incoming invite (`1.043`)

- **Test Case ID:** `TC-1.043`
- **Related User Story:** `1.043` — Incoming invite
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 13; `MeetNow_R1_User_Stories.pdf` p. 24
- **Workflow:** Planning
- **Test Case Name:** Verify Incoming invite behavior, validations, and recovery
- **Specific Test Objective:** Accept/counter/decline incoming date invite
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 10
- **Preconditions:** Partner sent a `PROPOSED` `DatePlan` invite (`1.042`).
- **Concrete Test Data:** Active proposal `version=1`.
- **Exact Entry Point:** Incoming invite (`1.043`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect incoming invite options. | Shows venue, time, budget, and `Accept`, `counter`, `decline`. |
| 2 | Tap `counter`. | Opens Counterproposal (`1.044`). |
| 3 | On another invite, tap `decline`. | Sets `DECLINED` and opens `1.045`. |
| 4 | On a third invite, tap `Accept`. | Sets `CONFIRMED` and opens Confirmed date (`1.046`). |

- **Expected Final UI State:** Plan transitions to `1.046`, `1.044`, or `1.045`.
- **Expected Frontend Navigation:** Origin: `1.038` Chat or `1.047` Upcoming dates. Accept: routes to `1.046` Confirmed date. Counter: routes to `1.044`. Decline: routes to `1.045`. Back: returns to `1.038`/`1.047`.
- **Expected Backend Behavior:** Verifies recipient ownership and `version` match before transitioning state.
- **Expected Database Changes:** Updates `DatePlan.status` and records recipient approval.
- **Expected Real-Time Behavior:** Emits `date_invite_updated` to proposer.
- **Specific Validation Rules:** Authorize only the non-proposing participant to `Accept`, `Counter`, or `Decline`; enforce optimistic `version` check against concurrent actions.
- **Privacy & Consent Expectations:** Both users see identical confirmed plan details.
- **Story-Specific Negative Scenarios:** Stale `version` returns `409 Conflict`; expired invite cannot be accepted.
- **Story-Specific Cancellation Behavior:** Back leaves invite `PENDING` until expiry.
- **Story-Specific Failure & Recovery:** Concurrent conflicting response rejected safely (`409`).
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Dedicated incoming invite UI screen/modal
- **Related Boundary Test IDs:** [TC-BND-024](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-024); [TC-BND-025](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-025); [TC-BND-028](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-028); [TC-BND-030](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-030)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
