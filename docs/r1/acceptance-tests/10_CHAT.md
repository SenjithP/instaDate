# Acceptance Tests — Workflow 10: Chat

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-036"></a>
## TC-1.036 — Mutual match (`1.036`)

- **Test Case ID:** `TC-1.036`
- **Related User Story:** `1.036` — Mutual match
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 12; `MeetNow_R1_User_Stories.pdf` p. 21
- **Workflow:** Chat
- **Test Case Name:** Verify Mutual match behavior, validations, and recovery
- **Specific Test Objective:** Celebrate match with shared interests / chat / meet now
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 9
- **Preconditions:** Reciprocal interest accepted between User A and User B.
- **Concrete Test Data:** User A & User B with shared interest `"Coffee"` and simultaneous reciprocal Like test.
- **Exact Entry Point:** Mutual match (`1.036`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Trigger reciprocal Like simultaneously from A and B. | Exactly one `Match` is created; both see `1.036` Mutual match with shared interests. |
| 2 | Verify **no** 15-min or 30-min first-message expiration countdown appears. | Match persists with no expiry warning. |
| 3 | Tap `Open chat` (or `meet now`). | Navigates to Conversation (`1.038`) or Planning (`1.040`). |

- **Expected Final UI State:** Persistent `ACTIVE` match created; user enters chat or planning.
- **Expected Frontend Navigation:** Origin: `1.029`, `1.033`, or `1.034` upon mutual match. `Chat`: routes to `1.038` Conversation. `Meet now`: routes to `1.040` Meet now or later. Dismiss: returns to discovery/chats.
- **Expected Backend Behavior:** Atomic `userPairKey` unique index prevents duplicate matches on concurrent likes.
- **Expected Database Changes:** Creates single `Match(status=ACTIVE)` with **no `firstMessageExpiresAt`**. 
- **Expected Real-Time Behavior:** Emits `match_created` to both users.
- **Specific Validation Rules:** Create a single deduplicated `Match` on mutual acceptance (`userPairKey`) with zero first-message expiration countdowns.
- **Privacy & Consent Expectations:** Match visible only to the two participants.
- **Story-Specific Negative Scenarios:** Blocked user cannot create match.
- **Story-Specific Cancellation Behavior:** Dismissing modal keeps match in Chats list (`1.037`).
- **Story-Specific Failure & Recovery:** Restarting app shows match safely in `1.037`.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (mutual match_created)
- **Missing Automated Coverage:** Remove unrequested 15m/30m first-message countdowns
- **Related Boundary Test IDs:** [TC-BND-019](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-019); [TC-BND-023](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-023)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-006`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-037"></a>
## TC-1.037 — Chats list (`1.037`)

- **Test Case ID:** `TC-1.037`
- **Related User Story:** `1.037` — Chats list
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 12; `MeetNow_R1_User_Stories.pdf` p. 21
- **Workflow:** Chat
- **Test Case Name:** Verify Chats list behavior, validations, and recovery
- **Specific Test Objective:** List matches/unread/planned dates and open chat
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 9
- **Preconditions:** User has 2 active matches (1 unread, 1 with confirmed date) and 1 unmatched conversation.
- **Concrete Test Data:** Match 1 (unread badge `2`), Match 2 (confirmed date label).
- **Exact Entry Point:** Chats list (`1.037`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open Chats list (`1.037`). | Shows matches, unread count (`2`), and planned-date indicator — **no** match expiry timer. |
| 2 | Tap Match 1 row. | Opens Conversation (`1.038`) and clears unread badge after read receipt. |
| 3 | Simulate API failure while refreshing. | Displays `1.093` Error/retry state instead of silently showing empty list. |

- **Expected Final UI State:** Accurate persistent chat & planned-date list.
- **Expected Frontend Navigation:** Origin: `Chats` tab. Tap thread: opens `1.038` Conversation. Planned dates filter: views scheduled plans / `1.047`. Load failure: stays on `1.037` with `1.093` Retry.
- **Expected Backend Behavior:** `GET /api/v1/chats` returns active matches, unread counts, and linked active `DatePlan` summary.
- **Expected Database Changes:** Reads `Match`, `Message`, and `DatePlan`; no mutations on list load.
- **Expected Real-Time Behavior:** Refreshes on `new_message` and `match_created`.
- **Specific Validation Rules:** Display active matches, unread counts, and planned-dates view/filter accurately with zero unrequested match-expiry countdown timers.
- **Privacy & Consent Expectations:** Blocked users excluded immediately.
- **Story-Specific Negative Scenarios:** No `EXPIRED` timer shown for unmessaged matches.
- **Story-Specific Cancellation Behavior:** Pull-to-refresh cancels cleanly on navigate away.
- **Story-Specific Failure & Recovery:** Offline device shows cached headers with `1.088` banner rather than fake empty state.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Dedicated planned-dates view/filter; error/retry state on load failure; remove match countdown timer
- **Related Boundary Test IDs:** [TC-BND-023](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-023)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-038"></a>
## TC-1.038 — Conversation (`1.038`)

- **Test Case ID:** `TC-1.038`
- **Related User Story:** `1.038` — Conversation
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 12; `MeetNow_R1_User_Stories.pdf` p. 22
- **Workflow:** Chat
- **Test Case Name:** Verify Conversation behavior, validations, and recovery
- **Specific Test Objective:** Send messages/icebreakers/date invites/report remotely
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 9
- **Preconditions:** Active match between User A and User B who are now **50 km apart**.
- **Concrete Test Data:** Text `"Hi there!"`, safety-trigger text `"Send me UPI 500"`, empty string test.
- **Exact Entry Point:** Conversation (`1.038`) at `/chat/[matchId]`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Verify conversation opens and sends `"Hi there!"` while users are 50 km apart. | Message delivers immediately; existing match does NOT expire or block on distance. |
| 2 | Send `"Send me UPI 500"`. | Message renders with non-blocking `safetyWarning` banner. |
| 3 | Tap `date invite` and `report`. | Opens Planning (`1.040`) and Report (`1.062`) respectively. |

- **Expected Final UI State:** Remote conversation persists cleanly.
- **Expected Frontend Navigation:** Origin: `1.037` Chats list or `1.036` Mutual match. Date invite: opens `1.040`. Options: opens `1.039`. Confirmed date: opens `1.046`. Back: returns to `1.037`.
- **Expected Backend Behavior:** `POST /api/v1/chats/:matchId/messages` checks match `ACTIVE` & unblocked (NO distance check, NO first-message expiry).
- **Expected Database Changes:** Inserts `Message` with `safetyWarning=true` for UPI regex match.
- **Expected Real-Time Behavior:** Emits `new_message`, `typing`, `read_receipt` to match room.
- **Specific Validation Rules:** Require active unblocked `Match` membership for messaging; persist matches remotely regardless of distance (`>3 km`) with zero first-message timeout.
- **Privacy & Consent Expectations:** Safety banner warns against OTP/money/home address sharing.
- **Story-Specific Negative Scenarios:** Sending empty message blocked; blocked user receives `403`.
- **Story-Specific Cancellation Behavior:** Back preserves unsent draft message.
- **Story-Specific Failure & Recovery:** Offline send retains text draft with Retry (`1.093`); no duplicate message on retry.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (chat safety warning)
- **Missing Automated Coverage:** Remove FIRST_MESSAGE_TIMEOUT match expiry
- **Related Boundary Test IDs:** [TC-BND-023](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-023)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-006`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-039"></a>
## TC-1.039 — Chat options (`1.039`)

- **Test Case ID:** `TC-1.039`
- **Related User Story:** `1.039` — Chat options
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 12; `MeetNow_R1_User_Stories.pdf` p. 22
- **Workflow:** Chat
- **Test Case Name:** Verify Chat options behavior, validations, and recovery
- **Specific Test Objective:** Manage mute/unmatch/block/report from chat
- **Priority:** `P2` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 9
- **Preconditions:** User is inside active Conversation (`1.038`).
- **Concrete Test Data:** Active match; mute toggle.
- **Exact Entry Point:** Chat options (`1.039`) opened from `1.038`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Toggle `Mute` ON and send a message from partner. | Match marked muted; no push notification sent for that conversation. |
| 2 | Verify `Unmatch`, `Block`, and `Report` are separate independent choices. | Selecting `Report` does NOT force `Block`. |
| 3 | Tap `Unmatch`. | Routes to Unmatch (`1.084`). |

- **Expected Final UI State:** Mute persisted or user routed to Unmatch/Block/Report.
- **Expected Frontend Navigation:** Origin: `1.038` Conversation header. Mute: updates state and returns to `1.038`. Report: opens `1.062`. Block: opens `1.063`. Unmatch: opens `1.084`. Back: returns to `1.038`.
- **Expected Backend Behavior:** Proposed `PATCH /chats/:matchId/mute` persists mute per user.
- **Expected Database Changes:** Updates `Match.mutedBy[]`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Persist per-user `Mute` state independently; decouple `Report`, `Block`, and `Unmatch` actions.
- **Privacy & Consent Expectations:** Partner is not notified when muted.
- **Story-Specific Negative Scenarios:** Unblocking/muting unauthorized match returns `403`.
- **Story-Specific Cancellation Behavior:** Dismiss returns to `1.038`.
- **Story-Specific Failure & Recovery:** Toggle failure reverts cleanly with error toast.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Mute conversation option + decoupled report/block
- **Related Boundary Test IDs:** [TC-BND-042](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-042)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
