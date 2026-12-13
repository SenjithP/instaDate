# Acceptance Tests — Workflow 20: Settings

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-076"></a>
## TC-1.076 — Settings (`1.076`)

- **Test Case ID:** `TC-1.076`
- **Related User Story:** `1.076` — Settings
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 22; `MeetNow_R1_User_Stories.pdf` p. 41
- **Workflow:** Settings
- **Test Case Name:** Verify Settings behavior, validations, and recovery
- **Specific Test Objective:** Settings hub for Privacy/notifications/accessibility/account
- **Priority:** `P2` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 16
- **Preconditions:** Authenticated user opened Settings (`1.076`).
- **Concrete Test Data:** Navigation links: Privacy, Notifications, Accessibility, Account.
- **Exact Entry Point:** Settings (`1.076`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect Settings hub. | Shows dedicated entries for `Privacy` (`1.077`), `notifications` (`1.078`), `accessibility` (`1.079`), `account` (`1.080`–`1.083`, including `Export data` `1.082`), and `Help` (`1.086`). |
| 2 | Tap each entry (`Privacy`, `Notifications`, `Accessibility`, `Account` -> `Export data`, and `Help`). | Navigates to the matching settings, export (`1.082`), or Help Center (`1.086`) screen cleanly; `Back` returns to `1.068` Me. |

- **Expected Final UI State:** All 4 settings sections reachable.
- **Expected Frontend Navigation:** Origin: `1.068` Me. Routes to `1.077` Privacy, `1.078` Notifications, `1.079` Accessibility, `1.080`–`1.083` Account controls (`1.082` Export data), `1.085` Log out, and `1.086` Help. Back: returns to `1.068`.
- **Expected Backend Behavior:** `GET /api/v1/settings` loads current preferences.
- **Expected Database Changes:** Read-only.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Display all required settings destinations (`Privacy`, `Notifications`, `Accessibility`, `Account`, `Export data`, `Help`) without hidden dark-pattern opt-ins.
- **Privacy & Consent Expectations:** No hidden dark-pattern opt-ins.
- **Story-Specific Negative Scenarios:** Offline load shows cached prefs + `1.088` notice.
- **Story-Specific Cancellation Behavior:** Back returns to `1.068`.
- **Story-Specific Failure & Recovery:** Load failure offers Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Accessibility settings entry; dedicated Privacy/Notifications/Account navigation; Export data and Help links
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-077"></a>
## TC-1.077 — Privacy (`1.077`)

- **Test Case ID:** `TC-1.077`
- **Related User Story:** `1.077` — Privacy
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 22; `MeetNow_R1_User_Stories.pdf` p. 41
- **Workflow:** Settings
- **Test Case Name:** Verify Privacy behavior, validations, and recovery
- **Specific Test Objective:** Configure visibility/last active/coarse distance/invisible mode
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 16
- **Preconditions:** User opened Privacy settings (`1.077`).
- **Concrete Test Data:** Toggles: `visibility`, `last active`, `coarse distance`, `invisible mode`.
- **Exact Entry Point:** Privacy (`1.077`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Toggle `last active` OFF and `invisible mode` ON, tap `Save`. | Persists settings cleanly. |
| 2 | Verify from another user view. | Last active is hidden and user is not broadcast visibly. |

- **Expected Final UI State:** Privacy preferences enforced.
- **Expected Frontend Navigation:** Origin: `1.076` Settings. Save: persists privacy prefs and stays/returns to `1.076`. Back: discards unsaved edits. Failure: reverts toggle with `1.093` Retry.
- **Expected Backend Behavior:** `PATCH /api/v1/settings` updates `privacy` object.
- **Expected Database Changes:** Updates `User.settings.privacy`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Persist `visibility`, `showLastActive`, and `invisibleMode` preferences; enforce coarse-distance privacy across discovery and profile views.
- **Privacy & Consent Expectations:** Coarse distance enforced even if user omits toggle.
- **Story-Specific Negative Scenarios:** API error reverts toggle and displays error toast.
- **Story-Specific Cancellation Behavior:** Back discards unsaved edits.
- **Story-Specific Failure & Recovery:** Offline error offers Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Visibility + last active toggles + enforce coarse distance
- **Related Boundary Test IDs:** [TC-BND-051](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-051)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-078"></a>
## TC-1.078 — Notifications (`1.078`)

- **Test Case ID:** `TC-1.078`
- **Related User Story:** `1.078` — Notifications
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 22; `MeetNow_R1_User_Stories.pdf` p. 42
- **Workflow:** Settings
- **Test Case Name:** Verify Notifications behavior, validations, and recovery
- **Specific Test Objective:** Configure matches/messages/invites/promotions/quiet hours
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 16
- **Preconditions:** User opened Notifications (`1.078`).
- **Concrete Test Data:** Toggles: `matches`, `messages`, `date invites`, `promotions`; quiet hours `22:00`–`07:00`.
- **Exact Entry Point:** Notifications (`1.078`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Disable `promotions` and enable quiet hours `22:00`–`07:00`, tap `Save`. | Persists preferences. |
| 2 | Send a non-urgent push at `23:30` test clock. | Push suppressed during quiet hours. |

- **Expected Final UI State:** Notification preferences active.
- **Expected Frontend Navigation:** Origin: `1.076` Settings. Save: persists notification & quiet-hours prefs. Back: discards unsaved edits. Failure: reverts toggle with `1.093` Retry.
- **Expected Backend Behavior:** `PATCH /api/v1/settings` saves notification flags; `pushNotifications.ts` respects quiet hours.
- **Expected Database Changes:** Updates `User.settings.notifications`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Persist `matches`, `messages`, `dateInvites`, `promotions`, and `quietHours` settings and suppress non-emergency push notifications during active quiet hours.
- **Privacy & Consent Expectations:** Opt-out honored immediately.
- **Story-Specific Negative Scenarios:** Invalid quiet-hours range handled cleanly.
- **Story-Specific Cancellation Behavior:** Back discards unsaved edits.
- **Story-Specific Failure & Recovery:** Offline error retains toggles.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Promotions toggle + quiet hours schedule & push enforcement
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-079"></a>
## TC-1.079 — Accessibility (`1.079`)

- **Test Case ID:** `TC-1.079`
- **Related User Story:** `1.079` — Accessibility
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 22; `MeetNow_R1_User_Stories.pdf` p. 42
- **Workflow:** Settings
- **Test Case Name:** Verify Accessibility behavior, validations, and recovery
- **Specific Test Objective:** Configure reduced motion/text/contrast/haptics
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 16
- **Preconditions:** User opened Accessibility (`1.079`).
- **Concrete Test Data:** Toggles: `reduced motion`, `text` scale, `contrast`, `haptics`.
- **Exact Entry Point:** Accessibility (`1.079`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Enable `reduced motion`, large text, high contrast, and disable `haptics`, tap `Save`. | UI immediately applies theme/motion/haptic preferences. |
| 2 | Restart app. | Accessibility preferences remain active. |

- **Expected Final UI State:** Accessibility preferences persisted and applied.
- **Expected Frontend Navigation:** Origin: `1.076` Settings. Save: applies & persists accessibility prefs immediately. Back: discards unsaved edits.
- **Expected Backend Behavior:** Persists `User.settings.accessibility` and caches locally.
- **Expected Database Changes:** Updates `User.settings.accessibility`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Persist `reducedMotion`, `textScale`, `highContrast`, and `hapticsEnabled` and apply them immediately across UI animations, typography, contrast, and haptics.
- **Privacy & Consent Expectations:** NOT_APPLICABLE.
- **Story-Specific Negative Scenarios:** Unsupported scale values rejected.
- **Story-Specific Cancellation Behavior:** Back discards unsaved edits.
- **Story-Specific Failure & Recovery:** Offline save persists locally and syncs on reconnect.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Accessibility settings UI + backend prefs + theme/haptics integration
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
