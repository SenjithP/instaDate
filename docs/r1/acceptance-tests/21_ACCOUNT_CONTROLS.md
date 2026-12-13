# Acceptance Tests — Workflow 21: Account controls

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-080"></a>
## TC-1.080 — Blocked list (`1.080`)

- **Test Case ID:** `TC-1.080`
- **Related User Story:** `1.080` — Blocked list
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 23; `MeetNow_R1_User_Stories.pdf` p. 43
- **Workflow:** Account controls
- **Test Case Name:** Verify Blocked list behavior, validations, and recovery
- **Specific Test Objective:** View blocked users and unblock with confirmation
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 16
- **Preconditions:** User has 1 blocked user (`User B`).
- **Concrete Test Data:** Blocked User B record.
- **Exact Entry Point:** Blocked list (`1.080`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.080`. | Displays blocked User B with `Unblock` option. |
| 2 | Tap `Unblock` and select `Cancel` on confirmation dialog. | User B remains blocked. |
| 3 | Tap `Unblock` and confirm. | Removes `Block` record (`SM27-T02`); does NOT auto-restore old match, does NOT restore previously withdrawn sharing consent, and compass sharing does not silently resume without fresh consent. |

- **Expected Final UI State:** Blocked list accurately updated.
- **Expected Frontend Navigation:** Origin: `1.076` Settings or `1.056` Safety center. Unblock confirm: removes block and stays on `1.080`. Cancel/Back: keeps block intact and returns to `1.076`/`1.056`.
- **Expected Backend Behavior:** `DELETE /api/v1/safety/blocked/:targetUserId` deletes `Block` only after confirmation.
- **Expected Database Changes:** Deletes `Block` document.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Require explicit confirmation before deleting `Block`; keep unblock idempotent and never auto-restore prior matches or withdrawn sharing consent (`SM27-T02`).
- **Privacy & Consent Expectations:** Unblocking never exposes private reports.
- **Story-Specific Negative Scenarios:** Unblocking non-blocked user is idempotent.
- **Story-Specific Cancellation Behavior:** Cancel leaves block intact.
- **Story-Specific Failure & Recovery:** Network error keeps User B in list with Retry.
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (/safety/blocked)
- **Missing Automated Coverage:** Confirmation dialog before unblocking
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-081"></a>
## TC-1.081 — Pause account (`1.081`)

- **Test Case ID:** `TC-1.081`
- **Related User Story:** `1.081` — Pause account
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 23; `MeetNow_R1_User_Stories.pdf` p. 43
- **Workflow:** Account controls
- **Test Case Name:** Verify Pause account behavior, validations, and recovery
- **Specific Test Objective:** Hide from discovery while retaining existing chats
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 16
- **Preconditions:** User has active match (`Chats`) and active `DiscoverySession`.
- **Concrete Test Data:** Pause toggle `ON` / `OFF`.
- **Exact Entry Point:** Pause account (`1.081`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Enable `Pause account`. | Active `DiscoverySession` stops immediately; user hidden from radar/Explore. |
| 2 | Attempt `POST /api/v1/discovery/start` while paused. | Backend returns `403` and blocks Live broadcast. |
| 3 | Open existing chat and send a message. | Existing chat continues working normally. |
| 4 | Simulate API error on toggle. | Toggle reverts AND displays plain-English error toast (`1.093`). |

- **Expected Final UI State:** Account paused safely with chats retained.
- **Expected Frontend Navigation:** Origin: `1.076` Settings. Confirm pause/resume: updates `isPaused` and stays on `1.081`/`1.076`. Cancel/Back: keeps prior state. Failure: rolls back toggle with `1.093` error.
- **Expected Backend Behavior:** `PATCH /api/v1/settings { isPaused: true }` stops active sessions; `discovery.service.start()` rejects paused users.
- **Expected Database Changes:** Updates `User.isPaused=true`, `DiscoverySession.isActive=false`.
- **Expected Real-Time Behavior:** Emits `discovery_expired`/stopped.
- **Specific Validation Rules:** Set `User.isPaused=true`, stop active `DiscoverySession`, block discovery starts/location broadcasts while preserving existing chats, and roll back UI on save failure.
- **Privacy & Consent Expectations:** Existing matches never deleted when pausing.
- **Story-Specific Negative Scenarios:** Paused user cannot appear in `/nearby` or `/likes`.
- **Story-Specific Cancellation Behavior:** Unpausing returns user to offline (does not auto-Go-Live).
- **Story-Specific Failure & Recovery:** Failed toggle surfaces explicit error.
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (settings pause)
- **Missing Automated Coverage:** Pause guard inside discovery.service.start(); stop active DiscoverySession on pause; error recovery UI on toggle failure
- **Related Boundary Test IDs:** [TC-BND-017](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-017); [TC-BND-043](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-043)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-016`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-082"></a>
## TC-1.082 — Export data (`1.082`)

- **Test Case ID:** `TC-1.082`
- **Related User Story:** `1.082` — Export data
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 23; `MeetNow_R1_User_Stories.pdf` p. 44
- **Workflow:** Account controls
- **Test Case Name:** Verify Export data behavior, validations, and recovery
- **Specific Test Objective:** Request personal data export with identity confirmation
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 16
- **Preconditions:** Authenticated user opened Export data (`1.082`).
- **Concrete Test Data:** Fresh identity confirmation prompt (`PD-022`).
- **Exact Entry Point:** Export data (`1.082`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Tap `Request` without completing identity confirmation. | Blocked until identity is confirmed. |
| 2 | Complete identity confirmation and tap `Request`. | Creates `DataExportRequest(status=REQUESTED)` and displays tracking status. |

- **Expected Final UI State:** Export request queued after confirmed identity.
- **Expected Frontend Navigation:** Origin: `1.076` Settings. Identity confirm -> Request: queues export and updates status on `1.082`. Download ready: fetches archive. Cancel/Back: returns to `1.076`.
- **Expected Backend Behavior:** Proposed `POST /api/v1/settings/export` verifies recent identity confirmation.
- **Expected Database Changes:** Inserts `DataExportRequest`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Require fresh identity confirmation before queueing `DataExportRequest` (`PD-022` pending); restrict export contents strictly to owner data.
- **Privacy & Consent Expectations:** Export excludes other users private PII and internal secrets.
- **Story-Specific Negative Scenarios:** Failed identity confirmation rejects request (`401/403`).
- **Story-Specific Cancellation Behavior:** Cancel leaves no export queued.
- **Story-Specific Failure & Recovery:** Offline failure shows Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Export data screen + identity confirmation + async export job
- **Related Boundary Test IDs:** [TC-BND-044](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-044)
- **Related Product Decisions:** `PD-022` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-083"></a>
## TC-1.083 — Delete account (`1.083`)

- **Test Case ID:** `TC-1.083`
- **Related User Story:** `1.083` — Delete account
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 23; `MeetNow_R1_User_Stories.pdf` p. 44
- **Workflow:** Account controls
- **Test Case Name:** Verify Delete account behavior, validations, and recovery
- **Specific Test Objective:** Explain retention + confirm identity + delete or cancel
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 16
- **Preconditions:** Authenticated user opened Delete account (`1.083`).
- **Concrete Test Data:** Retention explanation (`PD-021`); optional exit reason `"Found someone"`; identity confirmation.
- **Exact Entry Point:** Delete account (`1.083`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect screen before confirming. | Displays clear retention explanation, `confirm identity`, `cancel`, and `Delete`. |
| 2 | Tap `cancel`. | Aborts cleanly; account remains active. |
| 3 | Confirm identity, enter exit reason, tap `Delete`. | Soft-deletes account, persists `exitReason`, revokes all `RefreshSession`s, logs out to `1.001`. |

- **Expected Final UI State:** Account deleted cleanly and user signed out.
- **Expected Frontend Navigation:** Origin: `1.076` Settings. Identity confirm -> Delete: clears tokens and routes to `1.001`. Cancel/Back: preserves account and returns to `1.076`. Failure: shows `DELETE_FAILED` with Retry.
- **Expected Backend Behavior:** `DELETE /api/v1/settings/account` requires identity confirmation and passes `exitReason` to `softDeleteById`.
- **Expected Database Changes:** Sets `User.deletedAt`, `User.exitReason`, revokes all `RefreshSession`s.
- **Expected Real-Time Behavior:** Disconnects active sockets.
- **Specific Validation Rules:** Display data-retention notice (`PD-021` pending), require fresh identity confirmation, persist optional `exitReason`, revoke all `RefreshSession`s, and clear local tokens.
- **Privacy & Consent Expectations:** Clear retention explanation shown prior to deletion.
- **Story-Specific Negative Scenarios:** Without identity confirmation returns `403`.
- **Story-Specific Cancellation Behavior:** `cancel` preserves account intact.
- **Story-Specific Failure & Recovery:** Failed deletion leaves account active and shows Retry.
- **Existing Automated Test Coverage:** backend/tests/coreDatingApp.test.ts (settings/account DELETE)
- **Missing Automated Coverage:** Retention explanation + identity re-confirmation + persist exitReason
- **Related Boundary Test IDs:** [TC-BND-045](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-045)
- **Related Product Decisions:** `PD-021` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
