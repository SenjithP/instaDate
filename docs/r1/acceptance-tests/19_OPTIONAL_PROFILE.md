# Acceptance Tests — Workflow 19: Optional profile

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-072"></a>
## TC-1.072 — About Me (`1.072`)

- **Test Case ID:** `TC-1.072`
- **Related User Story:** `1.072` — About Me
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 21; `MeetNow_R1_User_Stories.pdf` p. 39
- **Workflow:** Optional profile
- **Test Case Name:** Verify About Me behavior, validations, and recovery
- **Specific Test Objective:** 10 optional About Me prompts with Skip
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 15
- **Preconditions:** User opens optional About Me (`1.072`) during onboarding or profile edit.
- **Concrete Test Data:** 10 optional prompts (`PD-019`); skip test.
- **Exact Entry Point:** About Me (`1.072`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Tap `skip` with 0 prompts answered. | Advances cleanly without validation error. |
| 2 | Answer 2 of 10 prompts and tap `Save`. | Saves only the 2 answered prompts cleanly. |

- **Expected Final UI State:** Skipped or partially saved cleanly.
- **Expected Frontend Navigation:** Origin: `1.069` Edit essentials. Save or `Skip`: updates or skips About Me and returns to `1.069`. Back: discards unsaved changes.
- **Expected Backend Behavior:** Accepts absent or partial `about_me` object.
- **Expected Database Changes:** Updates `User.prompts.about_me` partially.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Allow selecting or skipping any of the 10 optional `About Me` prompts (`PD-019` pending) with zero mandatory completion lock.
- **Privacy & Consent Expectations:** Prompt answers are public on profile only if saved.
- **Story-Specific Negative Scenarios:** HTML/script input sanitized.
- **Story-Specific Cancellation Behavior:** Back preserves previously saved prompts.
- **Story-Specific Failure & Recovery:** Network failure retains draft answers with Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Make optional and skippable
- **Related Boundary Test IDs:** [TC-BND-006](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-006)
- **Related Product Decisions:** `PD-019` | **Related Technical Risks:** `TR-012`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-073"></a>
## TC-1.073 — Date Vibes (`1.073`)

- **Test Case ID:** `TC-1.073`
- **Related User Story:** `1.073` — Date Vibes
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 21; `MeetNow_R1_User_Stories.pdf` p. 39
- **Workflow:** Optional profile
- **Test Case Name:** Verify Date Vibes behavior, validations, and recovery
- **Specific Test Objective:** 10 optional Date Vibes prompts with Skip
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 15
- **Preconditions:** User opens optional Date Vibes (`1.073`).
- **Concrete Test Data:** 10 optional prompts (`PD-019`); skip test.
- **Exact Entry Point:** Date Vibes (`1.073`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Tap `skip` with 0 prompts answered. | Advances cleanly without validation error. |
| 2 | Answer 1 prompt and tap `Save`. | Saves partial Date Vibes data cleanly. |

- **Expected Final UI State:** Skipped or partially saved cleanly.
- **Expected Frontend Navigation:** Origin: `1.069` Edit essentials. Save or `Skip`: updates or skips Date Vibes and returns to `1.069`. Back: discards unsaved changes.
- **Expected Backend Behavior:** Accepts absent or partial `date_vibes` object.
- **Expected Database Changes:** Updates `User.prompts.date_vibes`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Allow selecting or skipping any of the 10 optional `Date Vibes` prompts (`PD-019` pending) with zero mandatory completion lock.
- **Privacy & Consent Expectations:** Intention/vibe never implies consent.
- **Story-Specific Negative Scenarios:** Oversized text rejected.
- **Story-Specific Cancellation Behavior:** Back discards unsaved edits.
- **Story-Specific Failure & Recovery:** Offline error retains draft.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Make optional and skippable
- **Related Boundary Test IDs:** [TC-BND-006](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-006)
- **Related Product Decisions:** `PD-019` | **Related Technical Risks:** `TR-012`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-074"></a>
## TC-1.074 — Lets Chat (`1.074`)

- **Test Case ID:** `TC-1.074`
- **Related User Story:** `1.074` — Lets Chat
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 21; `MeetNow_R1_User_Stories.pdf` p. 40
- **Workflow:** Optional profile
- **Test Case Name:** Verify Lets Chat behavior, validations, and recovery
- **Specific Test Objective:** 7 optional Lets Chat prompts with Skip
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 15
- **Preconditions:** User opens optional Lets Chat (`1.074`).
- **Concrete Test Data:** 7 optional prompts (`PD-019`); skip test.
- **Exact Entry Point:** Lets Chat (`1.074`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Tap `skip` with 0 prompts answered. | Advances cleanly without validation error. |
| 2 | Select 2 topics and tap `Save`. | Saves partial Lets Chat data cleanly. |

- **Expected Final UI State:** Skipped or partially saved cleanly.
- **Expected Frontend Navigation:** Origin: `1.069` Edit essentials. Save or `Skip`: updates or skips Lets Chat and returns to `1.069`. Back: discards unsaved changes.
- **Expected Backend Behavior:** Accepts absent or partial `lets_chat_about` object.
- **Expected Database Changes:** Updates `User.prompts.lets_chat_about`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Allow selecting or skipping any of the 7 optional `Lets Chat` prompts (`PD-019` pending) with zero mandatory completion lock.
- **Privacy & Consent Expectations:** User controls what conversation starters appear.
- **Story-Specific Negative Scenarios:** Duplicate topic chips deduped.
- **Story-Specific Cancellation Behavior:** Back discards unsaved edits.
- **Story-Specific Failure & Recovery:** Offline error retains draft.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Make optional and skippable
- **Related Boundary Test IDs:** [TC-BND-006](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-006)
- **Related Product Decisions:** `PD-019` | **Related Technical Risks:** `TR-012`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-075"></a>
## TC-1.075 — Personal details (`1.075`)

- **Test Case ID:** `TC-1.075`
- **Related User Story:** `1.075` — Personal details
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 21; `MeetNow_R1_User_Stories.pdf` p. 40
- **Workflow:** Optional profile
- **Test Case Name:** Verify Personal details behavior, validations, and recovery
- **Specific Test Objective:** Optional occupation/city/language/lifestyle screen
- **Priority:** `P2` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 15
- **Preconditions:** User opens optional Personal details (`1.075`).
- **Concrete Test Data:** Occupation `Designer`, city `Austin`, language `English`, lifestyle `Non-smoker`.
- **Exact Entry Point:** Personal details (`1.075`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Leave all fields blank and tap `Save`. | Saves cleanly (all optional). |
| 2 | Fill occupation/city/language/lifestyle and tap `Save`. | Saves and displays on preview (`1.071`). |

- **Expected Final UI State:** Optional details saved or left blank cleanly.
- **Expected Frontend Navigation:** Origin: `1.069` Edit essentials. Save or `Skip`: updates or skips Personal details and returns to `1.069`. Back: discards unsaved changes.
- **Expected Backend Behavior:** Accepts optional nullable fields.
- **Expected Database Changes:** Updates `User.personalDetails`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Allow entering or skipping optional personal details (occupation, city, languages, lifestyle) cleanly as a dedicated optional view.
- **Privacy & Consent Expectations:** City only — never street address.
- **Story-Specific Negative Scenarios:** Oversized text rejected.
- **Story-Specific Cancellation Behavior:** Back discards unsaved edits.
- **Story-Specific Failure & Recovery:** Network error retains draft.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Dedicated optional Personal Details view
- **Related Boundary Test IDs:** [TC-BND-006](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-006)
- **Related Product Decisions:** `PD-019` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
