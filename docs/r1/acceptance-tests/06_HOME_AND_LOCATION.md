# Acceptance Tests — Workflow 06: Home and location

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-020"></a>
## TC-1.020 — Live home (`1.020`)

- **Test Case ID:** `TC-1.020`
- **Related User Story:** `1.020` — Live home
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 8; `MeetNow_R1_User_Stories.pdf` p. 13
- **Workflow:** Home and location
- **Test Case Name:** Verify Live home behavior, validations, and recovery
- **Specific Test Objective:** Choose Go Live or Explore without mandatory contact
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 5
- **Preconditions:** Verified adult user with **0 trusted contacts** configured.
- **Concrete Test Data:** No emergency contact; location permission granted.
- **Exact Entry Point:** Live home (`1.020`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Verify home displays `Go Live`, availability status, and nearby status. | All three elements visible with zero forced emergency-contact modal. |
| 2 | Tap `Go Live` with 0 trusted contacts. | Proceeds to Intentions/Availability (`1.024`–`1.027`) or Live radar (`1.028`) without blocking. |
| 3 | Tap `Explore`. | Navigates to Explore (`1.023`) without broadcasting live status. |

- **Expected Final UI State:** User chooses Go Live or Explore cleanly.
- **Expected Frontend Navigation:** Origin: `1.019` Verified / app tab root. `Go Live`: routes to `1.024`/`1.027` (or `1.021` if location missing). `Explore`: routes to `1.023` (or `1.021`). Safety/Chats remain accessible.
- **Expected Backend Behavior:** `GET /api/v1/discovery/status` and `POST /api/v1/discovery/start` do NOT require emergency contact.
- **Expected Database Changes:** Reads active `DiscoverySession` (if any) without mutating contact state.
- **Expected Real-Time Behavior:** Subscribes to `discovery_expired` and `discovery_expiring_soon` socket events.
- **Specific Validation Rules:** Allow `Go Live` and `Explore` without requiring any emergency/trusted contact; enforce eligibility and verification prerequisites.
- **Privacy & Consent Expectations:** Trusted contacts are strictly optional for discovery.
- **Story-Specific Negative Scenarios:** Paused user (`isPaused=true`) is warned/blocked from broadcasting Live.
- **Story-Specific Cancellation Behavior:** Back/Exit leaves user offline.
- **Story-Specific Failure & Recovery:** Status API failure shows cached offline notice (`1.088`) and blocks stale Live indicator.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (needs update: emergencyContact gate)
- **Missing Automated Coverage:** Remove mandatory emergency-contact prerequisite
- **Related Boundary Test IDs:** [TC-BND-010](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-010)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-021"></a>
## TC-1.021 — Location permission (`1.021`)

- **Test Case ID:** `TC-1.021`
- **Related User Story:** `1.021` — Location permission
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 8; `MeetNow_R1_User_Stories.pdf` p. 13
- **Workflow:** Home and location
- **Test Case Name:** Verify Location permission behavior, validations, and recovery
- **Specific Test Objective:** Request precise location for 3 km radius
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E, Device | **Implementation Phase:** Phase 5
- **Preconditions:** User tapped `Go Live` or `Explore` with OS location permission not granted.
- **Concrete Test Data:** OS permission states: undetermined, denied, granted-approximate, granted-precise.
- **Exact Entry Point:** Location permission (`1.021`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect `1.021` explanation. | Clearly explains precise location is required to enforce the 3 km radius. |
| 2 | Grant **approximate** location only. | Explains precise location is required for accurate radius and offers `settings`. |
| 3 | Deny location permission. | Navigates to `1.022` Location unavailable; keeps existing chats accessible. |
| 4 | Grant precise location and tap `Allow`. | Obtains fresh GPS fix and proceeds to `1.023` or `1.028`. |

- **Expected Final UI State:** Precise GPS granted -> discovery enabled, or denied -> `1.022`.
- **Expected Frontend Navigation:** Origin: `1.020` Live home before `Explore`/`Go Live`. Granted: routes to `1.023` Explore or `1.024`/`1.027` Live flow. Denied: routes to `1.022` Location unavailable / OS settings. Back: returns to `1.020`.
- **Expected Backend Behavior:** Client sends coordinates to `POST /api/v1/location/update` only after precise fix.
- **Expected Database Changes:** Stores `UserLiveLocation` with fuzzed & server-only exact coords + `capturedAt`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Request precise location permission with clear `<=3 km` rationale and OS-settings recovery link before discovery activation.
- **Privacy & Consent Expectations:** Precise coordinates never exposed to other users.
- **Story-Specific Negative Scenarios:** Denied or approximate-only permission cannot bypass 3 km discovery.
- **Story-Specific Cancellation Behavior:** Back returns to `1.020` without starting discovery.
- **Story-Specific Failure & Recovery:** Returning from OS settings re-checks permission automatically.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Dedicated pre-discovery location permission gate + settings link
- **Related Boundary Test IDs:** [TC-BND-011](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-011)
- **Related Product Decisions:** `PD-005` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-022"></a>
## TC-1.022 — Location unavailable (`1.022`)

- **Test Case ID:** `TC-1.022`
- **Related User Story:** `1.022` — Location unavailable
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 8; `MeetNow_R1_User_Stories.pdf` p. 14
- **Workflow:** Home and location
- **Test Case Name:** Verify Location unavailable behavior, validations, and recovery
- **Specific Test Objective:** Block discovery when location unavailable; keep chats
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E, Device | **Implementation Phase:** Phase 5
- **Preconditions:** Location permission denied, GPS disabled, or GPS fix older than freshness threshold (`PD-005`).
- **Concrete Test Data:** Simulated GPS off / timeout / stale fix (`> 3 min` old).
- **Exact Entry Point:** Location unavailable (`1.022`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect screen state while GPS is off. | Explicitly states no new-person discovery is active; shows `Retry` and `existing chats`. |
| 2 | Tap `existing chats`. | Opens Chats list (`1.037`); existing matches can message normally. |
| 3 | Re-enable GPS and tap `Retry`. | Acquires fresh fix and returns to `1.020` / `1.023`. |

- **Expected Final UI State:** Discovery paused until fresh GPS obtained; chats remain usable.
- **Expected Frontend Navigation:** Origin: `1.020`/`1.021`/`1.023`/`1.028` when GPS unavailable or stale. Retry with valid GPS: returns to discovery. Existing chats: routes to `1.037` Chats list. Back: returns to `1.020`.
- **Expected Backend Behavior:** Backend rejects `/nearby` and `/discovery/start` when coordinates are missing or stale.
- **Expected Database Changes:** Does not overwrite `UserLiveLocation` with stale or default coordinates.
- **Expected Real-Time Behavior:** Chat socket events continue operating normally.
- **Specific Validation Rules:** Block `Explore` and `Go Live` whenever GPS is denied, unavailable, or stale (`PD-005` pending) while keeping existing chats accessible.
- **Privacy & Consent Expectations:** Never substitutes fake city coordinates (e.g., Bengaluru default).
- **Story-Specific Negative Scenarios:** Repeated timeout stays on `1.022` with clear settings link.
- **Story-Specific Cancellation Behavior:** Back returns to `1.020`.
- **Story-Specific Failure & Recovery:** Offline device shows `1.088` alongside retry guidance.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Location unavailable recovery screen + fresh-coords gate
- **Related Boundary Test IDs:** [TC-BND-011](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-011); [TC-BND-012](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-012); [TC-BND-013](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-013)
- **Related Product Decisions:** `PD-005` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-023"></a>
## TC-1.023 — Explore (`1.023`)

- **Test Case ID:** `TC-1.023`
- **Related User Story:** `1.023` — Explore
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 8; `MeetNow_R1_User_Stories.pdf` p. 14
- **Workflow:** Home and location
- **Test Case Name:** Verify Explore behavior, validations, and recovery
- **Specific Test Objective:** Browse nearby <=3 km without broadcasting live status
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 5
- **Preconditions:** Verified adult with fresh GPS; 2 candidates at `2,500 m` and `3,500 m`.
- **Concrete Test Data:** Candidate A (`2,500 m`, active); Candidate B (`3,500 m`, active).
- **Exact Entry Point:** Explore (`1.023`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Tap `Browse` without pressing `Go Live`. | Displays Candidate A (`2,500 m`); Candidate B (`3,500 m`) is strictly excluded. |
| 2 | Verify from Candidate A device whether user appears as Live. | User is NOT broadcast as Live in Candidate A radar. |
| 3 | Tap `likes` and `filters`. | Opens Likes (`1.033`) and Filters (`1.030`, capped at 3 km). |

- **Expected Final UI State:** User browses `<= 3 km` quietly without broadcasting Live.
- **Expected Frontend Navigation:** Origin: `1.020` Live home (`Explore`). Card tap: opens `1.029` Nearby profile. Filter tap: opens `1.030` Filters. Empty: shows `1.031`. Location lost: routes to `1.022`. Back: returns to `1.020`.
- **Expected Backend Behavior:** Explore query enforces `<= 3,000 m`, mutual eligibility, blocks, and `!isPaused` without creating a Live session.
- **Expected Database Changes:** No `DiscoverySession(isActive=true)` created.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Enforce strict `<=3,000 m` unrounded radius, mutual eligibility, pause/block exclusions, non-broadcasting state, and zero daily like limits.
- **Privacy & Consent Expectations:** Only coarse distance shown; no exact lat/lng returned.
- **Story-Specific Negative Scenarios:** Candidate at `3,001 m` excluded; blocked/paused excluded.
- **Story-Specific Cancellation Behavior:** Back returns to `1.020`.
- **Story-Specific Failure & Recovery:** Network failure shows `1.093` with Retry.
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (legacy /discover — update to <=3km)
- **Missing Automated Coverage:** Mount Explore <=3 km mode without live broadcast
- **Related Boundary Test IDs:** [TC-BND-014](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-014); [TC-BND-015](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-015); [TC-BND-016](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-016)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-005;TR-007`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
