# Acceptance Tests — Workflow 07: Intent and availability

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-024"></a>
## TC-1.024 — Intentions (`1.024`)

- **Test Case ID:** `TC-1.024`
- **Related User Story:** `1.024` — Intentions
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 9; `MeetNow_R1_User_Stories.pdf` p. 15
- **Workflow:** Intent and availability
- **Test Case Name:** Verify Intentions behavior, validations, and recovery
- **Specific Test Objective:** Select Instant/casual/chemistry/FWB/situationship/friendship
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 6
- **Preconditions:** User entering Go Live setup from `1.020`.
- **Concrete Test Data:** Options: `Instant`, `casual`, `chemistry`, `FWB`, `situationship`, `friendship`.
- **Exact Entry Point:** Intentions (`1.024`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Verify all 6 R1 intentions are displayed. | `Instant`, `casual`, `chemistry`, `FWB`, `situationship`, `friendship` visible. |
| 2 | Select `casual` and `friendship`, tap `Next`. | Saves selection (per `PD-006`) and navigates to More intentions (`1.025`). |

- **Expected Final UI State:** Selected intentions persisted; user advances to `1.025`.
- **Expected Frontend Navigation:** Origin: `1.020` Live home (`Go Live`). Continue: routes to `1.026`/`1.027` (or `1.025` More intentions). Back/Cancel: returns to `1.020` without going Live.
- **Expected Backend Behavior:** Persists selected intentions via profile/intent API.
- **Expected Database Changes:** Updates `User.intentions[]` only on confirmed save.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Validate selection from the six R1 dating intentions pre-Live (`PD-006` pending) without forcing legacy onboarding `relationshipGoal` options.
- **Privacy & Consent Expectations:** UI reinforces that intention is NOT consent to intimacy.
- **Story-Specific Negative Scenarios:** Unrecognized enum value rejected by Zod validator.
- **Story-Specific Cancellation Behavior:** Back discards unsaved changes and returns to `1.020`.
- **Story-Specific Failure & Recovery:** Save failure retains selected chips and offers Retry (`1.093`).
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** R1 6 intention options pre-Live
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `PD-006` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-025"></a>
## TC-1.025 — More intentions (`1.025`)

- **Test Case ID:** `TC-1.025`
- **Related User Story:** `1.025` — More intentions
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 9; `MeetNow_R1_User_Stories.pdf` p. 15
- **Workflow:** Intent and availability
- **Test Case Name:** Verify More intentions behavior, validations, and recovery
- **Specific Test Objective:** Select Adventure/companionship/romance/serious/marriage/open
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 6
- **Preconditions:** User advanced from `1.024` Intentions.
- **Concrete Test Data:** Options: `Adventure`, `companionship`, `romance`, `serious`, `marriage`, `open`.
- **Exact Entry Point:** More intentions (`1.025`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Verify all 6 extended R1 intentions appear. | `Adventure`, `companionship`, `romance`, `serious`, `marriage`, `open` visible. |
| 2 | Toggle `romance` and tap `Save`. | Saves combined intentions and navigates to Relationship preferences (`1.026`). |

- **Expected Final UI State:** Extended intentions saved; advances to `1.026`.
- **Expected Frontend Navigation:** Origin: `1.024` Intentions. Continue/Done: returns to `1.024` or advances to `1.026`. Back/Skip: returns to `1.024` without blocking flow.
- **Expected Backend Behavior:** Validates and persists extended intention enum values.
- **Expected Database Changes:** Updates `User.intentions[]`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Validate selection from the six extended R1 intentions and allow skipping/backing without blocking core availability.
- **Privacy & Consent Expectations:** Intentions shown respectfully; never implies consent.
- **Story-Specific Negative Scenarios:** Rejects invalid strings server-side.
- **Story-Specific Cancellation Behavior:** Back returns to `1.024` preserving previous selection.
- **Story-Specific Failure & Recovery:** Network error preserves selection and shows Retry (`1.093`).
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** More intentions screen + persistence
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `PD-006` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-026"></a>
## TC-1.026 — Relationship preferences (`1.026`)

- **Test Case ID:** `TC-1.026`
- **Related User Story:** `1.026` — Relationship preferences
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 9; `MeetNow_R1_User_Stories.pdf` p. 16
- **Workflow:** Intent and availability
- **Test Case Name:** Verify Relationship preferences behavior, validations, and recovery
- **Specific Test Objective:** Set relationship structure and reciprocal preferences
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 6
- **Preconditions:** User advanced from `1.025`.
- **Concrete Test Data:** Relationship structure & reciprocal preference selections (`PD-007`).
- **Exact Entry Point:** Relationship preferences (`1.026`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Select relationship structure and toggle reciprocal preferences. | Selections reflected cleanly in UI. |
| 2 | Tap `Save`. | Persists preferences and navigates to Availability (`1.027`). |

- **Expected Final UI State:** Preferences saved; advances to `1.027`.
- **Expected Frontend Navigation:** Origin: `1.024`/`1.025`. Continue: routes to `1.027` Availability. Back: returns to `1.024`. Failure: offline retains selections with Retry.
- **Expected Backend Behavior:** Validates and stores `relationshipStructure` and `reciprocalPreferences`.
- **Expected Database Changes:** Updates `User` fields.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Validate relationship structure and reciprocal preferences (`PD-007` pending) before proceeding to availability.
- **Privacy & Consent Expectations:** Preferences private except where mutually relevant to matching.
- **Story-Specific Negative Scenarios:** Invalid enum rejected.
- **Story-Specific Cancellation Behavior:** Back returns to `1.025`.
- **Story-Specific Failure & Recovery:** Save error keeps selections and shows Retry (`1.093`).
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Relationship structure + reciprocal preferences screen
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `PD-007` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-027"></a>
## TC-1.027 — Availability (`1.027`)

- **Test Case ID:** `TC-1.027`
- **Related User Story:** `1.027` — Availability
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 9; `MeetNow_R1_User_Stories.pdf` p. 16
- **Workflow:** Intent and availability
- **Test Case Name:** Verify Availability behavior, validations, and recovery
- **Specific Test Objective:** Select Now/15/30/60 minutes and activity then Go Live
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 6
- **Preconditions:** User completed `1.026` with fresh GPS.
- **Concrete Test Data:** Availability options: `Now`, `15`, `30`, `60 minutes`; activity `Coffee now`.
- **Exact Entry Point:** Availability (`1.027`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Select `30 minutes` and activity `Coffee now`. | Selection highlighted clearly. |
| 2 | Tap `Go Live`. | Calls `POST /api/v1/discovery/start` (no emergency-contact gate) and opens Live radar (`1.028`) with 90-minute session timer. |

- **Expected Final UI State:** Active 90m Live session started; user on `1.028`.
- **Expected Frontend Navigation:** Origin: `1.026` Relationship preferences / `1.020`. `Go Live`: starts 90-min session and routes to `1.028` Live radar. Back/Cancel: returns to `1.026`/`1.020` without broadcasting.
- **Expected Backend Behavior:** `POST /api/v1/discovery/start` rejects paused/unverified/underage users; starts 90m TTL session.
- **Expected Database Changes:** Creates `DiscoverySession(isActive=true, availabilityWindow=30M, vibe=Coffee now, expiresAt=+90m)`.
- **Expected Real-Time Behavior:** Emits/tracks `discovery_expired` after 90m.
- **Specific Validation Rules:** Validate availability window (`Now`, `15`, `30`, or `60` minutes) and activity selection before starting a 90-minute Live session.
- **Privacy & Consent Expectations:** No precise coordinates broadcast.
- **Story-Specific Negative Scenarios:** Paused user receives `403` and cannot start Live.
- **Story-Specific Cancellation Behavior:** Back returns to `1.026` without starting Live broadcast.
- **Story-Specific Failure & Recovery:** API failure keeps user offline and offers Retry (`1.093`).
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Availability window (Now/15/30/60m) selector
- **Related Boundary Test IDs:** [TC-BND-010](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-010); [TC-BND-022](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-022)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
