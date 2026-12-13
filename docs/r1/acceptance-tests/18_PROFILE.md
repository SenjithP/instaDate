# Acceptance Tests — Workflow 18: Profile

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-068"></a>
## TC-1.068 — Me (`1.068`)

- **Test Case ID:** `TC-1.068`
- **Related User Story:** `1.068` — Me
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 20; `MeetNow_R1_User_Stories.pdf` p. 37
- **Workflow:** Profile
- **Test Case Name:** Verify Me behavior, validations, and recovery
- **Specific Test Objective:** Profile hub for profile/settings/safety/preview
- **Priority:** `P2` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 15
- **Preconditions:** Authenticated onboarded user.
- **Concrete Test Data:** User profile with verified badge.
- **Exact Entry Point:** Me (`1.068`) at `/(tabs)/profile`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect Me hub. | Displays profile summary, `Edit profile` (`1.069`), `settings` (`1.076`), `safety` (`1.056`), and `preview` (`1.071`). |
| 2 | Tap `preview`. | Opens Profile preview (`1.071`) — must **NOT** redirect back to `/home`. |
| 3 | Return to `1.068` and tap `Edit profile`, `settings`, and `safety` individually. | Each entry navigates cleanly to `1.069` Edit essentials, `1.076` Settings, and `1.056` Safety Center respectively. |

- **Expected Final UI State:** All 4 hub destinations reachable.
- **Expected Frontend Navigation:** Origin: `Me` root tab. Routes to `1.069` Edit essentials, `1.071` Profile preview, `1.056` Safety center, `1.076` Settings, and `1.067` Date history.
- **Expected Backend Behavior:** `GET /api/v1/profile` loads own summary.
- **Expected Database Changes:** Read-only.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Load authenticated owner profile summary cleanly and route completed users to `1.069`, `1.071`, `1.056`, and `1.076` without `/home` redirect.
- **Privacy & Consent Expectations:** Own private fields not displayed publicly.
- **Story-Specific Negative Scenarios:** Offline error shows cached profile with `1.088` notice.
- **Story-Specific Cancellation Behavior:** NOT_APPLICABLE (root tab).
- **Story-Specific Failure & Recovery:** API failure offers Retry without blank screen.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Working Profile Preview link from Me hub (currently redirects completed users to /home)
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-010`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-069"></a>
## TC-1.069 — Edit essentials (`1.069`)

- **Test Case ID:** `TC-1.069`
- **Related User Story:** `1.069` — Edit essentials
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 20; `MeetNow_R1_User_Stories.pdf` p. 37
- **Workflow:** Profile
- **Test Case Name:** Verify Edit essentials behavior, validations, and recovery
- **Specific Test Objective:** Edit Name/photo/gender/preferences post-onboarding
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 15
- **Preconditions:** User tapped `Edit profile` from `1.068`.
- **Concrete Test Data:** Updated display name `Maya L.`, gender `Women`, preference `Men`.
- **Exact Entry Point:** Edit essentials (`1.069`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Change Name to empty string and tap `Save`. | Validation error blocks save. |
| 2 | Update Name, gender, and preferences to valid values, tap `Save`. | Saves confirmed changes and updates Profile preview (`1.071`). |

- **Expected Final UI State:** Essentials updated cleanly.
- **Expected Frontend Navigation:** Origin: `1.068` Me or `1.071` Profile preview (`Edit`). Save: persists updates and returns to `1.068`/`1.071`. Media: opens `1.070`. Optional sections: open `1.072`–`1.075`. Back/Cancel: discards unsaved edits.
- **Expected Backend Behavior:** Extends `PATCH /api/v1/profile/edit` to validate and save essential fields.
- **Expected Database Changes:** Updates `User` fields only on valid save.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Validate editable essential profile fields (`displayName`, `gender`, `interestedIn`) server-side while keeping `dateOfBirth`/eligibility rules protected.
- **Privacy & Consent Expectations:** Does not allow editing DOB to bypass 18+ eligibility.
- **Story-Specific Negative Scenarios:** Invalid characters in name rejected.
- **Story-Specific Cancellation Behavior:** Back discards unsaved edits.
- **Story-Specific Failure & Recovery:** Offline failure retains edits and shows Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Edit essentials UI + backend fields on /profile/edit
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-070"></a>
## TC-1.070 — Media manager (`1.070`)

- **Test Case ID:** `TC-1.070`
- **Related User Story:** `1.070` — Media manager
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 20; `MeetNow_R1_User_Stories.pdf` p. 38
- **Workflow:** Profile
- **Test Case Name:** Verify Media manager behavior, validations, and recovery
- **Specific Test Objective:** Add/reorder/delete up to 4 photo slots (min 1)
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 15
- **Preconditions:** User has 2 photos uploaded (`slotIndex 0, 1`).
- **Concrete Test Data:** Add 2 photos (total 4), attempt 5th photo, reorder slots, attempt deleting last remaining photo.
- **Exact Entry Point:** Media manager (`1.070`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Upload 2 more valid JPEGs (total 4). | All 4 slots save cleanly. |
| 2 | Attempt adding a 5th photo. | Rejected; maximum is 4 slots. |
| 3 | Reorder slot 2 to slot 0 and tap `Save`. | New order persists and reflects on `1.071`. |
| 4 | Delete photos until 1 remains, then try deleting the last photo. | Blocked — minimum **1 photo** required. |

- **Expected Final UI State:** Valid 1–4 ordered photos persisted.
- **Expected Frontend Navigation:** Origin: `1.069` Edit essentials. Save/Back: persists valid `1`–`4` photo slots and returns to `1.069`. Failure: retains slots with `1.093` Retry.
- **Expected Backend Behavior:** Enforces `1 <= media.length <= 4`, ownership prefix, and reverification rule (`PD-018`).
- **Expected Database Changes:** Updates `User.media[]` slot order.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Enforce `1` minimum and `4` maximum photo slots during add/reorder/delete operations; track conditional reverification under pending `PD-018`.
- **Privacy & Consent Expectations:** Orphaned Cloudinary assets cleaned up only after DB commit.
- **Story-Specific Negative Scenarios:** Deleting down to 0 blocked; 5th slot blocked.
- **Story-Specific Cancellation Behavior:** Back discards unsaved reorder.
- **Story-Specific Failure & Recovery:** Upload failure leaves existing photos intact.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Post-onboarding photo add/reorder/delete UI + min 1 validation
- **Related Boundary Test IDs:** [TC-BND-003](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-003); [TC-BND-004](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-004); [TC-BND-005](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-005)
- **Related Product Decisions:** `PD-018` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-071"></a>
## TC-1.071 — Profile preview (`1.071`)

- **Test Case ID:** `TC-1.071`
- **Related User Story:** `1.071` — Profile preview
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 20; `MeetNow_R1_User_Stories.pdf` p. 38
- **Workflow:** Profile
- **Test Case Name:** Verify Profile preview behavior, validations, and recovery
- **Specific Test Objective:** Preview how others see profile with edit link
- **Priority:** `P2` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 15
- **Preconditions:** Onboarded user tapped `preview` from `1.068`.
- **Concrete Test Data:** User with 2 photos and 1 optional prompt answered.
- **Exact Entry Point:** Profile preview (`1.071`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open Profile preview (`1.071`) **after onboarding is complete**. | Renders public-facing preview — does **NOT** redirect to `/home`. |
| 2 | Verify private fields (`email`, `phone`, exact `DOB`, exact GPS) are absent. | Only public profile fields appear. |
| 3 | Tap `edit` -> returns to edit; tap `Done` -> returns to `1.068` Me (NOT `/permissions`). | Navigation matches post-onboarding flow. |

- **Expected Final UI State:** Accurate post-onboarding preview.
- **Expected Frontend Navigation:** Origin: `1.068` Me (`preview`). `Edit`: routes to `1.069`. `Done`/Back: returns cleanly to `1.068` Me (never `/home` or `/permissions`).
- **Expected Backend Behavior:** `GET /api/v1/profile/preview` returns public projection only.
- **Expected Database Changes:** Read-only.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Render public profile projection omitting `email`, `phone`, exact `DOB`, and exact GPS for completed users without onboarding redirects.
- **Privacy & Consent Expectations:** Exact DOB/email/phone/coords omitted.
- **Story-Specific Negative Scenarios:** Missing optional prompts render cleanly without blank broken cards.
- **Story-Specific Cancellation Behavior:** `Done` returns cleanly to Me (`1.068`).
- **Story-Specific Failure & Recovery:** Load failure shows `1.093` Retry.
- **Existing Automated Test Coverage:** backend/tests/profilePreviewPermissions.test.ts (/profile/preview)
- **Missing Automated Coverage:** Post-onboarding accessibility; Edit action; Done return navigation
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
