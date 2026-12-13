# Acceptance Tests — Workflow 09: Discovery controls

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-032"></a>
## TC-1.032 — Live session ended (`1.032`)

- **Test Case ID:** `TC-1.032`
- **Related User Story:** `1.032` — Live session ended
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 11; `MeetNow_R1_User_Stories.pdf` p. 19
- **Workflow:** Discovery controls
- **Test Case Name:** Verify Live session ended behavior, validations, and recovery
- **Specific Test Objective:** Restart Live session or remain offline after expiry/stop
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 7
- **Preconditions:** Active 90-min Live session expired or was manually stopped.
- **Concrete Test Data:** Test clock advanced to +90 min from session start.
- **Exact Entry Point:** Live session ended (`1.032`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Advance clock past 90 minutes. | Session ends; `discovery_expired` received; UI presents `1.032`. |
| 2 | Tap `remain offline`. | Returns to `1.020` with Live status OFF; existing chats unaffected. |
| 3 | Re-open `1.032` and tap `Restart`. | Starts a fresh 90-minute session (after fresh GPS check) and opens `1.028`. |

- **Expected Final UI State:** Offline (`1.020`) or fresh Live session (`1.028`).
- **Expected Frontend Navigation:** Origin: `1.028` Live radar after 90-min expiry or manual stop. `Restart Live`: routes to `1.027`/`1.028`. `Remain offline`: routes to `1.020` Live home.
- **Expected Backend Behavior:** Expiry sweep sets `DiscoverySession.isActive=false`; existing matches remain active.
- **Expected Database Changes:** Updates `DiscoverySession.stoppedAt` / `isActive=false`.
- **Expected Real-Time Behavior:** Emits `discovery_expired`.
- **Specific Validation Rules:** Confirm `DiscoverySession` is inactive/expired (`90m` or manual stop) and offer explicit `Restart Live` or `Remain offline` actions.
- **Privacy & Consent Expectations:** Stops location broadcasting immediately upon expiry.
- **Story-Specific Negative Scenarios:** Stale GPS on Restart routes to `1.022`.
- **Story-Specific Cancellation Behavior:** `remain offline` clears live UI cleanly.
- **Story-Specific Failure & Recovery:** If socket missed expiry, next focus/status check transitions to `1.032`.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Dedicated Live session ended screen with Restart/Remain offline
- **Related Boundary Test IDs:** [TC-BND-022](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-022)
- **Related Product Decisions:** `PD-025` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-033"></a>
## TC-1.033 — Likes (`1.033`)

- **Test Case ID:** `TC-1.033`
- **Related User Story:** `1.033` — Likes
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 11; `MeetNow_R1_User_Stories.pdf` p. 19
- **Workflow:** Discovery controls
- **Test Case Name:** Verify Likes behavior, validations, and recovery
- **Specific Test Objective:** Free access to incoming interests with mutual eligibility
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 8
- **Preconditions:** User B sent a pending `15m` interest to User A; User A is a **non-paying free user**.
- **Concrete Test Data:** Incoming interest from User B (`1,200 m`, eligible); second incoming interest from User C (now blocked).
- **Exact Entry Point:** Likes (`1.033`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open Likes (`1.033`) as a non-paying user. | User B profile is **unblurred and fully viewable** (no premium paywall). |
| 2 | Verify blocked User C is absent. | Only mutually eligible, unblocked incoming interests appear. |
| 3 | Tap `pass` on an interest. | Removes card cleanly and marks interest `SKIPPED`. |
| 4 | Tap `View profile` on User B and Like back. | Creates mutual `Match` and opens `1.036` Mutual match. |

- **Expected Final UI State:** Free Likes processed cleanly without monetization gate.
- **Expected Frontend Navigation:** Origin: `Likes` tab. Mutual accept: routes to `1.036` Mutual match. Pass/Dismiss: stays on `1.033` removing item. Profile tap: opens `1.029`.
- **Expected Backend Behavior:** `GET /api/v1/likes` returns unblurred incoming `PENDING` interests enforcing mutual eligibility, blocks, and `<= 3 km`.
- **Expected Database Changes:** Updates `Interest.status` to `SKIPPED` or `ACCEPTED` (+ creates `Match`).
- **Expected Real-Time Behavior:** Emits `match_created` to both users on accept.
- **Specific Validation Rules:** Provide free unblurred access to incoming interests (`isPremium` gate removed) filtered by mutual eligibility, block status, and `<=3 km` proximity.
- **Privacy & Consent Expectations:** No paid entitlement required for core Likes.
- **Story-Specific Negative Scenarios:** Expired/withdrawn interest cannot be accepted (`409`).
- **Story-Specific Cancellation Behavior:** Back returns to originating tab.
- **Story-Specific Failure & Recovery:** Fetch error shows `1.093` with Retry.
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (legacy blurred /likes — must ungate)
- **Missing Automated Coverage:** Unhide Likes tab + remove premium blur gate + <=3 km check
- **Related Boundary Test IDs:** [TC-BND-018](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-018); [TC-BND-019](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-019); [TC-BND-020](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-020)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-013`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-034"></a>
## TC-1.034 — Interest sent (`1.034`)

- **Test Case ID:** `TC-1.034`
- **Related User Story:** `1.034` — Interest sent
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 11; `MeetNow_R1_User_Stories.pdf` p. 20
- **Workflow:** Discovery controls
- **Test Case Name:** Verify Interest sent behavior, validations, and recovery
- **Specific Test Objective:** 15-minute pending timer with withdraw option
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 8
- **Preconditions:** Two eligible users exist, satisfy mutual preferences, are `1,000 m` apart, unblocked, with no existing match or pending interest.
- **Concrete Test Data:** User A (sender), User B (recipient), distance `1,000 m`, controlled test clock.
- **Exact Entry Point:** User B Nearby profile (`1.029`) -> Interest sent (`1.034`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | User A opens User B nearby profile and taps `Like`. | Pending interest created; `1.034` displays `15-minute pending timer` and `Withdraw`. |
| 2 | Advance test clock to `14 min 59 sec`. | Interest remains `PENDING` if User B has not responded. |
| 3 | User A taps `Withdraw`. | Interest immediately transitions to `WITHDRAWN` and disappears from User B Likes. |
| 4 | User B tries to accept from previously opened stale view. | No match is created; User B sees clear stale-state explanation. |

- **Expected Final UI State:** Withdrawn (no match) or expired (`1.035`) at 15 min.
- **Expected Frontend Navigation:** Origin: `1.029` Nearby profile after sending Like. Accepted: routes to `1.036` Mutual match. Withdraw/Back: returns to `1.028`/`1.023`. Expired (15m): routes to `1.035` Interest expired.
- **Expected Backend Behavior:** `POST /api/v1/interest` sets `expiresAt = now + 15m`; proposed `POST /api/v1/interest/:id/withdraw` transitions atomically `PENDING -> WITHDRAWN`.
- **Expected Database Changes:** One authoritative `Interest` record; status `WITHDRAWN`; zero `Match` records created.
- **Expected Real-Time Behavior:** Emits `interest_expired`/withdrawal sync to clear recipient card.
- **Specific Validation Rules:** Enforce 15-minute pending interest TTL (`15 * 60 * 1000` ms) and atomic `Withdraw` preventing subsequent match creation.
- **Privacy & Consent Expectations:** No private contact info shared while pending.
- **Story-Specific Negative Scenarios:** Duplicate Like tap; concurrent Accept + Withdraw; User B blocks A while pending; app restart mid-timer.
- **Story-Specific Cancellation Behavior:** `Withdraw` cancels cleanly before response.
- **Story-Specific Failure & Recovery:** Network failure during `Like` or `Withdraw` shows `1.093` Retry without falsely changing timer.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (30m expiry — update to 15m)
- **Missing Automated Coverage:** 15-min TTL (not 30-min) + withdraw endpoint and UI
- **Related Boundary Test IDs:** [TC-BND-020](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-020); [TC-BND-021](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-021)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-011`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-035"></a>
## TC-1.035 — Interest expired (`1.035`)

- **Test Case ID:** `TC-1.035`
- **Related User Story:** `1.035` — Interest expired
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 11; `MeetNow_R1_User_Stories.pdf` p. 20
- **Workflow:** Discovery controls
- **Test Case Name:** Verify Interest expired behavior, validations, and recovery
- **Specific Test Objective:** Show no-match expiry after 15m and browse again
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 8
- **Preconditions:** Pending interest sent by User A reached `15:00` with no response.
- **Concrete Test Data:** Controlled clock at `15 min 01 sec`.
- **Exact Entry Point:** Interest expired (`1.035`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Advance test clock past 15 minutes and run expiry sweep. | Interest marked `EXPIRED`; User A sees `1.035` showing `No match`. |
| 2 | Verify User B cannot accept the expired interest. | Attempt returns `409`; no match created. |
| 3 | Tap `Explore`. | Returns User A to `1.023` Explore / `1.028` Radar. |

- **Expected Final UI State:** User returns to browsing cleanly.
- **Expected Frontend Navigation:** Origin: `1.034` Interest sent after 15-min TTL. `Explore`: routes to `1.023`. `Go Live`: routes to `1.027`. Back: returns to `1.020` Live home.
- **Expected Backend Behavior:** `runInterestExpirySweep` marks overdue `PENDING` interests `EXPIRED` at **15m** (not 30m).
- **Expected Database Changes:** `Interest.status = EXPIRED`.
- **Expected Real-Time Behavior:** Emits `interest_expired` to both users.
- **Specific Validation Rules:** Transition expired pending interests (`now >= expiresAt`) cleanly to `EXPIRED` and provide `Explore` recovery without false match creation.
- **Privacy & Consent Expectations:** No blame/shaming copy on expiry.
- **Story-Specific Negative Scenarios:** Accepting expired interest fails cleanly.
- **Story-Specific Cancellation Behavior:** Back returns to originating discovery screen.
- **Story-Specific Failure & Recovery:** If app was closed at expiry, opening app hydrates `EXPIRED` state.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Interest expired screen + Explore action
- **Related Boundary Test IDs:** [TC-BND-021](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-021)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-011`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
