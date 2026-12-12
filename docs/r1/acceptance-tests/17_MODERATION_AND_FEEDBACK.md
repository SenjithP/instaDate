# Acceptance Tests — Workflow 17: Moderation and feedback

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-064"></a>
## TC-1.064 — Report status (`1.064`)

- **Test Case ID:** `TC-1.064`
- **Related User Story:** `1.064` — Report status
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 19; `MeetNow_R1_User_Stories.pdf` p. 35
- **Workflow:** Moderation and feedback
- **Test Case Name:** Verify Report status behavior, validations, and recovery
- **Specific Test Objective:** View Received/review/support status of reports
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 14
- **Preconditions:** User previously submitted a `SafetyReport` (`1.062`).
- **Concrete Test Data:** Report in `RECEIVED`, `UNDER_REVIEW`, `RESOLVED`.
- **Exact Entry Point:** Report status (`1.064`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.064` Report status. | Displays submitted report status (`Received` / `review` / `resolved`) and `support` link. |
| 2 | Tap `View status` on a report. | Shows current status timeline without exposing internal moderator notes. |

- **Expected Final UI State:** Accurate status visibility.
- **Expected Frontend Navigation:** Follows approved transition on `Report status (`1.064`).` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** Proposed `GET /api/v1/safety/reports` returns only reporter-owned reports.
- **Expected Database Changes:** Read-only query.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** View Received/review/support status of reports; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Reporter privacy preserved.
- **Story-Specific Negative Scenarios:** Attempting to read another user report returns `403`.
- **Story-Specific Cancellation Behavior:** Back returns to Safety center.
- **Story-Specific Failure & Recovery:** Empty state shows `1.094`; error shows `1.093`.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Report status screen + GET endpoint
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `PD-020` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-065"></a>
## TC-1.065 — Appeal moderation (`1.065`)

- **Test Case ID:** `TC-1.065`
- **Related User Story:** `1.065` — Appeal moderation
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 19; `MeetNow_R1_User_Stories.pdf` p. 35
- **Workflow:** Moderation and feedback
- **Test Case Name:** Verify Appeal moderation behavior, validations, and recovery
- **Specific Test Objective:** Appeal moderation decision with reason and evidence
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 14
- **Preconditions:** A moderation decision exists on user account/report (`PD-020`).
- **Concrete Test Data:** Appeal reason `"Misidentified account"`, optional evidence image.
- **Exact Entry Point:** Appeal moderation (`1.065`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Enter reason and attach evidence, tap `Submit`. | Saves appeal and displays submitted review state (review SLA remains pending `PD-020`). |
| 2 | Attempt to submit with empty reason. | Validation error blocks submit. |
| 3 | Attach an unsupported/oversized file or simulate network failure during evidence upload, then retry once restored. | Invalid attachment is rejected cleanly; network failure retains draft without false confirmation, and retry succeeds without creating a duplicate appeal. |

- **Expected Final UI State:** Moderation appeal queued for review.
- **Expected Frontend Navigation:** Follows approved transition on `Appeal moderation (`1.065`).` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** Proposed `POST /api/v1/safety/appeals` validates reason and links decision ID.
- **Expected Database Changes:** Updates `SafetyReport.appeal` with `submittedAt`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Appeal moderation decision with reason and evidence; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Evidence stored privately for authorized reviewers only.
- **Story-Specific Negative Scenarios:** Duplicate active appeal blocked.
- **Story-Specific Cancellation Behavior:** Back cancels cleanly.
- **Story-Specific Failure & Recovery:** Offline error retains draft and offers Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Moderation appeal UI + API
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `PD-020` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-066"></a>
## TC-1.066 — Private date feedback (`1.066`)

- **Test Case ID:** `TC-1.066`
- **Related User Story:** `1.066` — Private date feedback
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 19; `MeetNow_R1_User_Stories.pdf` p. 36
- **Workflow:** Moderation and feedback
- **Test Case Name:** Verify Private date feedback behavior, validations, and recovery
- **Specific Test Objective:** Submit private Meet again?/respectful? or skip
- **Priority:** `P2` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 14
- **Preconditions:** User completed a date (`1.055`).
- **Concrete Test Data:** `Meet again?`: Yes; `Respectful?`: Yes; or `Skip`.
- **Exact Entry Point:** Private date feedback (`1.066`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.066` after ending date and inspect initial controls, then tap `Skip`. | Both `Meet again?` and `Respectful?` start **unselected** (no preselected positive feedback); `Skip` submits no feedback and closes without penalty. |
| 2 | Open feedback for another completed date, answer both questions, tap `Submit`. | Saves private feedback. |
| 3 | Verify from partner account. | Partner **never** sees feedback answers. |

- **Expected Final UI State:** Feedback recorded privately or skipped.
- **Expected Frontend Navigation:** Follows approved transition on `Private date feedback (`1.066`).` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** Proposed `POST /dates/:dateId/feedback` stores private record (unique `{datePlanId, userId}`).
- **Expected Database Changes:** Inserts `PrivateFeedback` with `skipped` boolean.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Submit private Meet again?/respectful? or skip; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Strictly confidential; never revealed to partner.
- **Story-Specific Negative Scenarios:** Duplicate submission updates/rejects cleanly.
- **Story-Specific Cancellation Behavior:** `Skip` closes modal cleanly.
- **Story-Specific Failure & Recovery:** Offline failure retains selections with Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Wire private feedback to End Date & History with Skip
- **Related Boundary Test IDs:** `NONE`
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-067"></a>
## TC-1.067 — Date history (`1.067`)

- **Test Case ID:** `TC-1.067`
- **Related User Story:** `1.067` — Date history
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 19; `MeetNow_R1_User_Stories.pdf` p. 36
- **Workflow:** Moderation and feedback
- **Test Case Name:** Verify Date history behavior, validations, and recovery
- **Specific Test Objective:** View Completed/cancelled/no-show dates and report
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 14
- **Preconditions:** User has 1 `COMPLETED`, 1 `CANCELLED`, and 1 `NO_SHOW` date.
- **Concrete Test Data:** Past date records.
- **Exact Entry Point:** Date history (`1.067`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Open `1.067`. | Lists `Completed`, `cancelled`, and `no-show` dates accurately. |
| 2 | Tap `View date` on a completed date and select `report`. | Opens Report (`1.062`) pre-linked to that `datePlanId` even if unmatched. |

- **Expected Final UI State:** Past dates browsable with post-date reporting preserved.
- **Expected Frontend Navigation:** Follows approved transition on `Date history (`1.067`).` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** Proposed `GET /dates/history` returns participant-scoped terminal `DatePlan` docs.
- **Expected Database Changes:** Read-only query.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** View Completed/cancelled/no-show dates and report; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Only participant history visible.
- **Story-Specific Negative Scenarios:** Empty state shown when no past dates exist (`1.094`).
- **Story-Specific Cancellation Behavior:** Back returns to Me / Profile.
- **Story-Specific Failure & Recovery:** Offline error shows `1.093` with Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Date history screen + GET endpoint + report link
- **Related Boundary Test IDs:** [TC-BND-042](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-042)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
