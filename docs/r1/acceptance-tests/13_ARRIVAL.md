# Acceptance Tests — Workflow 13: Arrival

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-048"></a>
## TC-1.048 — Directions (`1.048`)

- **Test Case ID:** `TC-1.048`
- **Related User Story:** `1.048` — Directions
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 15; `MeetNow_R1_User_Stories.pdf` p. 27
- **Workflow:** Arrival
- **Test Case Name:** Verify Directions behavior, validations, and recovery
- **Specific Test Objective:** View public venue route and leave time
- **Priority:** `P2` | **Test Layer:** Component, E2E | **Implementation Phase:** Phase 11
- **Preconditions:** Confirmed public `DatePlan` exists (`1.046`).
- **Concrete Test Data:** Confirmed venue with coordinates; user with GPS enabled and user offline.
- **Exact Entry Point:** Directions (`1.048`) opened from `1.046`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.048` Directions. | Displays public venue name, address, route summary, and leave time. |
| 2 | Tap `Open directions`. | Launches device maps app or route view for the public venue. |
| 3 | Simulate missing GPS or maps app failure. | Shows plain-English error with copyable venue address. |

- **Expected Final UI State:** User navigates to public venue or proceeds to Arrival status (`1.049`).
- **Expected Frontend Navigation:** Origin: `1.046` Confirmed date. Open directions: launches device maps app. Arrival: transitions to `1.049`. Back: returns to `1.046`.
- **Expected Backend Behavior:** NOT_APPLICABLE — directions handoff uses client maps URL or provider route endpoint.
- **Expected Database Changes:** NOT_APPLICABLE — no DB mutation.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Display public venue route/address and leave time without exposing partner live location; provide copyable address fallback if maps/GPS fail.
- **Privacy & Consent Expectations:** Never exposes partner live location on Directions screen.
- **Story-Specific Negative Scenarios:** Invalid venue coordinates handled gracefully without hardcoded fallback.
- **Story-Specific Cancellation Behavior:** Back returns to `1.046`.
- **Story-Specific Failure & Recovery:** Offline device shows saved venue address and Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** In-app leave time & route summary
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-049"></a>
## TC-1.049 — Arrival status (`1.049`)

- **Test Case ID:** `TC-1.049`
- **Related User Story:** `1.049` — Arrival status
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 15; `MeetNow_R1_User_Stories.pdf` p. 27
- **Workflow:** Arrival
- **Test Case Name:** Verify Arrival status behavior, validations, and recovery
- **Specific Test Objective:** Independently update En route / arrived / cancel
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 11
- **Preconditions:** Confirmed `DatePlan` exists; both users have independent devices.
- **Concrete Test Data:** Statuses: `EN_ROUTE`, `ARRIVED`, `CANCELLED`.
- **Exact Entry Point:** Arrival status (`1.049`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | User A selects `En route` and taps `Update`. | User A status updates to `EN_ROUTE`; User B status remains **unchanged**. |
| 2 | User A selects `arrived` and taps `Update`. | User A status updates to `ARRIVED`; User B remains independent. |
| 3 | Verify User B can independently update `En route` or `cancel`. | No cross-user overwriting occurs. |

- **Expected Final UI State:** Independent arrival states persisted cleanly.
- **Expected Frontend Navigation:** Origin: `1.046` Confirmed date or `1.048` Directions. En route/Arrived: updates participant status on `1.049`. Compass: opens `1.050`. Back: returns to `1.046`.
- **Expected Backend Behavior:** Proposed `PATCH /dates/:dateId/arrival` updates only authenticated participant key in `arrivalStatus[userId]`.
- **Expected Database Changes:** Updates `DatePlan.arrivalStatus[userId]` independently.
- **Expected Real-Time Behavior:** Emits arrival update event to match room.
- **Specific Validation Rules:** Authorize only confirmed-plan participants to update `arrivalStatus[userId]` independently; block updates on cancelled plans.
- **Privacy & Consent Expectations:** Arrival status is manual; no silent background arrival tracking.
- **Story-Specific Negative Scenarios:** Unauthorized third user gets `403`.
- **Story-Specific Cancellation Behavior:** `cancel` updates only the cancelling user / offers plan cancel confirmation.
- **Story-Specific Failure & Recovery:** Offline failure retains selected status and offers Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Per-user arrival status UI + API + socket event
- **Related Boundary Test IDs:** [TC-BND-050](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-050)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-050"></a>
## TC-1.050 — Compass consent (`1.050`)

- **Test Case ID:** `TC-1.050`
- **Related User Story:** `1.050` — Compass consent
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 15; `MeetNow_R1_User_Stories.pdf` p. 28
- **Workflow:** Arrival
- **Test Case Name:** Verify Compass consent behavior, validations, and recovery
- **Specific Test Objective:** Mutual opt-in limited direction sharing with revoke
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E, Device | **Implementation Phase:** Phase 11
- **Preconditions:** Confirmed plan / active match; both devices open Compass consent (`1.050`).
- **Concrete Test Data:** User A enables consent; User B initially OFF.
- **Exact Entry Point:** Compass consent (`1.050`) at `/location-share/[matchId]`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | User A toggles sharing ON (`Enable`). | Status shows User A opted in, User B waiting; **compass stays locked (`active: false`)**. |
| 2 | User B toggles sharing ON. | Both opted in; compass activates (`1.051`) with direction-only view. |
| 3 | Trigger background GPS refresh after enabling. | Refresh **must NOT renew or extend** consent `expiresAt`. |
| 4 | User A taps `Stop sharing` / revokes consent. | Sharing stops immediately on **both** devices; direction disappears. |

- **Expected Final UI State:** Either locked (one-sided/revoked) or active (`1.051`).
- **Expected Frontend Navigation:** Origin: `1.046` Confirmed date or `1.049` Arrival status. Mutual opt-in active: routes to `1.051` Compass active. Decline/Revoke/Back: returns to `1.046`/`1.049` without sharing.
- **Expected Backend Behavior:** `POST /api/v1/matches/:matchId/location-consent` sets opt-in only; read-only `GET` checks status without renewing `expiresAt`.
- **Expected Database Changes:** Updates `Match.compassConsent[userId]` independently; no raw coords exposed.
- **Expected Real-Time Behavior:** Emits `location_consent_updated` and `location_share_stopped`.
- **Specific Validation Rules:** Require independent explicit opt-in from both participants before compass activation; provide accessible non-compass alternative (`PD-011` pending).
- **Privacy & Consent Expectations:** Mutual opt-in required; accessible non-compass alternative available.
- **Story-Specific Negative Scenarios:** One-sided consent never returns bearing; periodic GPS push never re-enables revoked consent.
- **Story-Specific Cancellation Behavior:** Immediate revocation at any time.
- **Story-Specific Failure & Recovery:** Offline revoke queues clear stop intent and disables local compass immediately.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (location-consent truth table)
- **Missing Automated Coverage:** Configurable consent + accessible alternative; never renew silently on GPS refresh
- **Related Boundary Test IDs:** [TC-BND-031](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-031); [TC-BND-032](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-032)
- **Related Product Decisions:** `PD-011` | **Related Technical Risks:** `TR-015`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-051"></a>
## TC-1.051 — Compass active (`1.051`)

- **Test Case ID:** `TC-1.051`
- **Related User Story:** `1.051` — Compass active
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 15; `MeetNow_R1_User_Stories.pdf` p. 28
- **Workflow:** Arrival
- **Test Case Name:** Verify Compass active behavior, validations, and recovery
- **Specific Test Objective:** Direction-only compass with Stop sharing
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E, Device | **Implementation Phase:** Phase 11
- **Preconditions:** Both participants mutually opted in (`1.050`) with fresh GPS.
- **Concrete Test Data:** Device compass heading available; test case where partner GPS is missing.
- **Exact Entry Point:** Compass active (`1.051`) at `/location-share/[matchId]`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Observe compass UI while both have fresh GPS. | Displays direction arrow only (no raw lat/lng, no game-target UI). |
| 2 | Wait >10s during live polling. | Client uses read-only `GET` and does **NOT** reset consent `expiresAt`. |
| 3 | Clear partner GPS coordinates and refresh. | Displays honest unavailable state — **must NOT render placeholder `300 m` or `N`**. |
| 4 | Tap `Stop sharing`. | Immediately revokes sharing and returns to locked state. |

- **Expected Final UI State:** Sharing stopped or direction-only active while consent valid.
- **Expected Frontend Navigation:** Origin: `1.050` Compass consent (both opted in). `Stop sharing`: revokes immediately and returns to `1.046`/`1.049`. Back: returns without revoking unless tapped.
- **Expected Backend Behavior:** Read-only `GET /api/v1/matches/:matchId/location-consent` returns bearing only when both consented & fresh.
- **Expected Database Changes:** Revoke sets `compassConsent[userId].enabled=false` immediately.
- **Expected Real-Time Behavior:** Emits `location_share_stopped` to peer.
- **Specific Validation Rules:** Use read-only polling/socket updates (never silently renew consent on GPS refresh); display direction-only/accessible output and revoke immediately on stop/block/unmatch.
- **Privacy & Consent Expectations:** Never exposes exact coordinates or misleading placeholder directions.
- **Story-Specific Negative Scenarios:** Revoking on peer device closes compass on current device immediately.
- **Story-Specific Cancellation Behavior:** `Stop sharing` terminates session cleanly.
- **Story-Specific Failure & Recovery:** Lost magnetometer falls back to accessible text direction or honest unavailable state.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (compass bearing)
- **Missing Automated Coverage:** Non-renewing consent check during live refresh; honest unavailable state instead of placeholder values; direction-only accessible alternative
- **Related Boundary Test IDs:** [TC-BND-031](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-031); [TC-BND-032](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-032)
- **Related Product Decisions:** `PD-011` | **Related Technical Risks:** `TR-015`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
