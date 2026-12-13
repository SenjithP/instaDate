# Acceptance Tests — Workflow 23: Recovery and service

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-088"></a>
## TC-1.088 — Offline (`1.088`)

- **Test Case ID:** `TC-1.088`
- **Related User Story:** `1.088` — Offline
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 25; `MeetNow_R1_User_Stories.pdf` p. 47
- **Workflow:** Recovery and service
- **Test Case Name:** Verify Offline behavior, validations, and recovery
- **Specific Test Objective:** Reconnect + retain safe draft + block stale location
- **Priority:** `P0` | **Test Layer:** Component, E2E, Device | **Implementation Phase:** Phase 17
- **Preconditions:** Device network disconnected (airplane mode).
- **Concrete Test Data:** Unsent chat draft `"On my way"`; previously cached radar coordinates.
- **Exact Entry Point:** Offline (`1.088`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Disable network while on Radar & Chat. | Displays `1.088` Offline recovery banner/screen. |
| 2 | Verify Radar does **NOT** show stale discovery pins. | New-person discovery blocked while offline (no stale location). |
| 3 | Reconnect network and tap `Reconnect`. | App refreshes live state and retains unsent chat draft `"On my way"`. |

- **Expected Final UI State:** Clean online recovery with zero lost drafts.
- **Expected Frontend Navigation:** Origin: any screen on network disconnect. Reconnect/Retry: returns to originating screen with safe draft. Existing cached chats remain viewable; discovery blocked until online + fresh GPS.
- **Expected Backend Behavior:** NOT_APPLICABLE (client connectivity guard + backend freshness check).
- **Expected Database Changes:** NOT_APPLICABLE.
- **Expected Real-Time Behavior:** Socket auto-reconnects when online.
- **Specific Validation Rules:** Block stale-location discovery while offline, retain only safe non-sensitive drafts, and keep cached existing chats readable.
- **Privacy & Consent Expectations:** Never exposes stale location or falsely confirms offline submits.
- **Story-Specific Negative Scenarios:** Offline SOS routes to SMS/call fallback (`1.060`).
- **Story-Specific Cancellation Behavior:** Back returns to safe offline-capable view (drafts/help).
- **Story-Specific Failure & Recovery:** Reconnect re-validates session & GPS freshness.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Global offline recovery screen/banner + no stale location
- **Related Boundary Test IDs:** [TC-BND-013](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-013); [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `PD-005` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-089"></a>
## TC-1.089 — Service unavailable (`1.089`)

- **Test Case ID:** `TC-1.089`
- **Related User Story:** `1.089` — Service unavailable
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 25; `MeetNow_R1_User_Stories.pdf` p. 47
- **Workflow:** Recovery and service
- **Test Case Name:** Verify Service unavailable behavior, validations, and recovery
- **Specific Test Objective:** Retry + status + support on 5xx outage
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 17
- **Preconditions:** Backend returns `503 Service Unavailable`.
- **Concrete Test Data:** Simulated `/health/ready` or API `503`.
- **Exact Entry Point:** Service unavailable (`1.089`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Trigger `503` response on main API. | Shows `1.089` plain-English outage screen with `Retry`, `status`, and `support` (`1.086`). |
| 2 | Restore backend and tap `Retry`. | Returns user to originating screen cleanly. |

- **Expected Final UI State:** Recovered to working app when service returns.
- **Expected Frontend Navigation:** Origin: any screen on HTTP `503` outage. Retry (after restore): returns to originating screen. Support: opens `1.086`/`1.087`. Back: exits safely.
- **Expected Backend Behavior:** `GET /health/ready` reports readiness honestly.
- **Expected Database Changes:** NOT_APPLICABLE.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Route HTTP `503` readiness/API outages to `1.089` (`SM34-T04`, distinct from `1.093`/`TC-BND-046`) with `Retry`, `status`, and `support`, hiding internal stack traces.
- **Privacy & Consent Expectations:** No stack traces or internal errors exposed to user.
- **Story-Specific Negative Scenarios:** Never displays false success during `503`.
- **Story-Specific Cancellation Behavior:** Back exits safely without crash.
- **Story-Specific Failure & Recovery:** Exponential backoff or manual retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Service unavailable screen on 503/outage
- **Related Boundary Test IDs:** [TC-BND-052](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-052)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-090"></a>
## TC-1.090 — Update required (`1.090`)

- **Test Case ID:** `TC-1.090`
- **Related User Story:** `1.090` — Update required
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 25; `MeetNow_R1_User_Stories.pdf` p. 48
- **Workflow:** Recovery and service
- **Test Case Name:** Verify Update required behavior, validations, and recovery
- **Specific Test Objective:** Show version notice and app store link
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 17
- **Preconditions:** Client app version is below server minimum supported version.
- **Concrete Test Data:** Client `1.0.0`, server min `2.0.0`.
- **Exact Entry Point:** Update required (`1.090`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Launch app with version `< minSupportedVersion`. | Blocks app behind `1.090` showing version notice and `Update` store link. |
| 2 | Tap `Update`. | Opens appropriate App Store / Play Store URL. |

- **Expected Final UI State:** User directed to app store update.
- **Expected Frontend Navigation:** Origin: app startup when `version < minSupportedVersion`. `Update`: opens App Store / Play Store URL. Gate remains non-dismissible until updated.
- **Expected Backend Behavior:** Proposed version-check field on `/health` or `/config/version`.
- **Expected Database Changes:** NOT_APPLICABLE.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Block app usage behind non-dismissible `1.090` gate when `appVersion < minSupportedVersion` (`SM34-T06`); allow `>= minSupportedVersion` and avoid forcing updates offline.
- **Privacy & Consent Expectations:** NOT_APPLICABLE.
- **Story-Specific Negative Scenarios:** Cannot dismiss forced update to bypass security/safety fixes.
- **Story-Specific Cancellation Behavior:** Exit closes safely; store link remains accessible.
- **Story-Specific Failure & Recovery:** Offline check does not wrongly force update.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Min-version check endpoint + Update required gate
- **Related Boundary Test IDs:** [TC-BND-053](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-053)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-091"></a>
## TC-1.091 — Premium preview (`1.091`)

- **Test Case ID:** `TC-1.091`
- **Related User Story:** `1.091` — Premium preview
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 25; `MeetNow_R1_User_Stories.pdf` p. 48
- **Workflow:** Recovery and service
- **Test Case Name:** Verify Premium preview behavior, validations, and recovery
- **Specific Test Objective:** Optional research preview with no purchase (core free)
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 17
- **Preconditions:** User opens Premium preview (`1.091`).
- **Concrete Test Data:** Non-paying user.
- **Exact Entry Point:** Premium preview (`1.091`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.091`. | Displays optional research preview notice stating **no purchase in R1** and **core dating & safety remain free**. |
| 2 | Verify NO payment, checkout, card form, or active subscription grant exists. | Zero purchase buttons; tapping `Back` returns cleanly. |

- **Expected Final UI State:** Returned to app with no purchase or charge.
- **Expected Frontend Navigation:** Origin: `1.068` Me / `1.076` Settings (optional preview). Feedback/Dismiss/Back: returns to originating screen with zero payment or subscription gates.
- **Expected Backend Behavior:** No paid checkout/receipt endpoint active in R1 (`TR-013`).
- **Expected Database Changes:** No `isPremium` mutation triggered.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Render optional no-purchase research preview only; ensure zero payment/subscription/Boost purchase flows or paywalled core features exist.
- **Privacy & Consent Expectations:** Transparent preview copy; zero deceptive dark patterns.
- **Story-Specific Negative Scenarios:** Core Likes, discovery, chat, and safety remain free.
- **Story-Specific Cancellation Behavior:** `Back` returns cleanly to originating screen.
- **Story-Specific Failure & Recovery:** Works cleanly offline.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Replace with no-purchase research preview
- **Related Boundary Test IDs:** [TC-BND-048](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-048)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-013`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
