# Acceptance Tests — Workflow 08: Discovery

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-028"></a>
## TC-1.028 — Live radar (`1.028`)

- **Test Case ID:** `TC-1.028`
- **Related User Story:** `1.028` — Live radar
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 10; `MeetNow_R1_User_Stories.pdf` p. 17
- **Workflow:** Discovery
- **Test Case Name:** Verify Live radar behavior, validations, and recovery
- **Specific Test Objective:** 90-minute Live session with coarse distance <=3 km
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 7
- **Preconditions:** Active 90-min Live session; fresh GPS; candidates at `2,999 m`, `3,000 m`, `3,001 m`.
- **Concrete Test Data:** Test coordinates producing exact unrounded Haversine distances 2,999/3,000/3,001 m.
- **Exact Entry Point:** Live radar (`1.028`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect Radar view. | Shows remaining 90-minute session countdown, coarse distance only, and `stop live`. |
| 2 | Inspect returned candidates from `GET /api/v1/nearby`. | Includes `2,999 m` and `3,000 m`; **excludes `3,001 m`**; raw `lat`/`lng` absent. |
| 3 | Tap `View people`. | Opens Nearby profile (`1.029`) or No nearby people (`1.031`). |
| 4 | Tap `stop live`. | Stops session immediately and transitions to `1.032` Live session ended. |

- **Expected Final UI State:** Active Live session browsing `<= 3 km`, or cleanly ended at `1.032`.
- **Expected Frontend Navigation:** Origin: `1.027` Availability (`Go Live`). Profile tap: opens `1.029`. Filter tap: opens `1.030`. Empty: shows `1.031`. Expired/Stopped: routes to `1.032` Live session ended. Location lost: routes to `1.022`.
- **Expected Backend Behavior:** `GET /api/v1/nearby` compares unrounded distance `<= 3,000 m`, checks blocks, pause, freshness.
- **Expected Database Changes:** Marks `DiscoverySession.isActive=false` on stop or 90m expiry.
- **Expected Real-Time Behavior:** Emits `discovery_expiring_soon` (-10m) and `discovery_expired`.
- **Specific Validation Rules:** Enforce 90-minute session TTL, strict `<=3,000 m` unrounded radius, coarse distance display, and exclusion of paused/blocked/ineligible users.
- **Privacy & Consent Expectations:** Raw coordinates never exposed; coarse rounded distance only.
- **Story-Specific Negative Scenarios:** Blocked/paused/unverified candidates excluded; stale GPS returns empty/error (`1.022`).
- **Story-Specific Cancellation Behavior:** `stop live` ends broadcast immediately.
- **Story-Specific Failure & Recovery:** Offline device shows `1.088` and stops showing stale radar pins.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/nearby 500m; MIN_RADAR_METERS=0 conflict)
- **Missing Automated Coverage:** Support up to 3 km radius + remove MIN_RADAR_METERS=0 hack
- **Related Boundary Test IDs:** [TC-BND-014](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-014); [TC-BND-015](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-015); [TC-BND-016](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-016); [TC-BND-017](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-017); [TC-BND-018](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-018); [TC-BND-022](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-022)
- **Related Product Decisions:** `PD-024` | **Related Technical Risks:** `TR-005;TR-007;TR-010`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-029"></a>
## TC-1.029 — Nearby profile (`1.029`)

- **Test Case ID:** `TC-1.029`
- **Related User Story:** `1.029` — Nearby profile
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 10; `MeetNow_R1_User_Stories.pdf` p. 17
- **Workflow:** Discovery
- **Test Case Name:** Verify Nearby profile behavior, validations, and recovery
- **Specific Test Objective:** View photo/shared interests/intentions and Like or Pass
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 7
- **Preconditions:** Candidate profile returned on `1.028` Live radar or `1.023` Explore.
- **Concrete Test Data:** Candidate User B with 2 photos, shared interests, R1 intentions (`casual`).
- **Exact Entry Point:** Nearby profile (`1.029`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open User B profile. | Displays photos, shared interests, R1 intentions, `Like`, and `pass`. |
| 2 | Tap `pass`. | Records skip and advances to next candidate without notifying User B. |
| 3 | Open another eligible candidate and tap `Like`. | Creates 15m pending interest (`1.034`) or mutual match (`1.036`). |
| 4 | Simulate network error on `Like`. | Displays plain-English error & Retry (`1.093`) — does NOT swallow silently. |

- **Expected Final UI State:** Interest sent (`1.034`), matched (`1.036`), or passed.
- **Expected Frontend Navigation:** Origin: `1.028` Live radar or `1.023` Explore. Like (non-reciprocal): routes to `1.034` Interest sent. Like (reciprocal): routes to `1.036` Mutual match. Pass/Back: returns to `1.028`/`1.023`.
- **Expected Backend Behavior:** `POST /api/v1/interest` verifies eligibility, `<= 3 km`, and no block in either direction.
- **Expected Database Changes:** Creates `Interest(status=PENDING, expiresAt=+15m)` or `SKIPPED`.
- **Expected Real-Time Behavior:** Emits `interest_received` or `match_created`.
- **Specific Validation Rules:** Display R1 intentions, photos, and shared interests while hiding private PII; enforce `<=3,000 m` and block checks on Like/Pass.
- **Privacy & Consent Expectations:** No exact coordinates, phone, or email exposed on profile card.
- **Story-Specific Negative Scenarios:** Attempting to Like blocked or >3 km candidate returns `403`.
- **Story-Specific Cancellation Behavior:** Closing modal leaves candidate state unchanged.
- **Story-Specific Failure & Recovery:** Failed Like keeps card open with Retry rather than silent `.catch(()=>{})`.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/interest send)
- **Missing Automated Coverage:** R1 dating-intention display (1.024/1.025); error recovery on swipe/interest failure
- **Related Boundary Test IDs:** [TC-BND-018](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-018); [TC-BND-019](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-019)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-030"></a>
## TC-1.030 — Filters (`1.030`)

- **Test Case ID:** `TC-1.030`
- **Related User Story:** `1.030` — Filters
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 10; `MeetNow_R1_User_Stories.pdf` p. 18
- **Workflow:** Discovery
- **Test Case Name:** Verify Filters behavior, validations, and recovery
- **Specific Test Objective:** Filter by age/preferences/distance (strict max 3 km)
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 7
- **Preconditions:** User opens Filters from `1.028` or `1.023`.
- **Concrete Test Data:** Distance values: `1 km`, `3 km`, attempted `5 km` / `10 km`; age `18`–`45` vs `17`.
- **Exact Entry Point:** Filters (`1.030`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect distance slider maximum. | Maximum selectable distance is strictly **3 km** (no 5/10/25/50/100 km). |
| 2 | Attempt direct API PATCH with `maxDistanceKm: 10` or `minAge: 17`. | Backend rejects with `400` validation error. |
| 3 | Set distance `2 km`, age `22`–`35`, tap `Apply`. | Persists filters and refreshes discovery results within `2 km`. |

- **Expected Final UI State:** Filters saved and applied strictly within `<= 3 km`.
- **Expected Frontend Navigation:** Origin: `1.028` Live radar or `1.023` Explore. Apply: returns to `1.028`/`1.023` with updated `<=3 km` query. Reset/Back: discards unsaved filter changes and returns to origin.
- **Expected Backend Behavior:** Server Zod schema enforces `maxDistanceKm <= 3` and `minAge >= 18`.
- **Expected Database Changes:** Updates `User.discoveryFilters`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Clamp maximum filter distance strictly to `<=3 km` alongside age/preference bounds; reject/clamp any radius `>3 km`.
- **Privacy & Consent Expectations:** Filters never bypass block or adult-only enforcement.
- **Story-Specific Negative Scenarios:** Min age > max age rejected; distance > 3 km rejected.
- **Story-Specific Cancellation Behavior:** Back discards unapplied filter edits.
- **Story-Specific Failure & Recovery:** Save error preserves edited filters and offers Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Wire to Radar/Explore with strict 3 km cap
- **Related Boundary Test IDs:** [TC-BND-014](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-014); [TC-BND-015](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-015); [TC-BND-016](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-016)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-005`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-031"></a>
## TC-1.031 — No nearby people (`1.031`)

- **Test Case ID:** `TC-1.031`
- **Related User Story:** `1.031` — No nearby people
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 10; `MeetNow_R1_User_Stories.pdf` p. 18
- **Workflow:** Discovery
- **Test Case Name:** Verify No nearby people behavior, validations, and recovery
- **Specific Test Objective:** Offer adjust filters / local future plans / existing chats
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 7
- **Preconditions:** Zero eligible candidates exist within user filters and `<= 3 km`.
- **Concrete Test Data:** Active filters set to `1 km`; 1 existing match in chats.
- **Exact Entry Point:** No nearby people (`1.031`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open Live radar / Explore with 0 nearby candidates. | Shows `1.031` — does NOT silently expand radius beyond 3 km. |
| 2 | Verify recovery options. | Displays `Adjust filters` (`1.030`), `local future plans`, `existing chats` (`1.037`), and `Back`. |
| 3 | Tap `existing chats`. | Navigates to Chats list (`1.037`). |

- **Expected Final UI State:** User chooses alternative without violating 3 km cap.
- **Expected Frontend Navigation:** Origin: `1.028` or `1.023` when 0 candidates match. `Adjust filters`: opens `1.030`. `Existing chats`: opens `1.037`. `Local future plans`: opens `1.023`/`1.047`. Back: returns to `1.020`.
- **Expected Backend Behavior:** Backend returns empty list (`[]`) instead of broadening radius `> 3 km`.
- **Expected Database Changes:** Optional `AreaNotify` record only if user toggles notify-me.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Render empty discovery recovery actions (`Adjust filters`, `local future plans`, `existing chats`) when zero eligible candidates exist `<=3 km`.
- **Privacy & Consent Expectations:** Area count (if shown) is aggregated/anonymous.
- **Story-Specific Negative Scenarios:** Verify no candidate at `3,001 m` is returned as fallback.
- **Story-Specific Cancellation Behavior:** Back returns to `1.020`.
- **Story-Specific Failure & Recovery:** Offline state switches to `1.088`.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Adjust filters / local future plans / existing chats actions
- **Related Boundary Test IDs:** [TC-BND-016](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-016)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
