# Acceptance Tests — Workflow 03: Eligibility

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-009"></a>
## TC-1.009 — Basic details (`1.009`)

- **Test Case ID:** `TC-1.009`
- **Related User Story:** `1.009` — Basic details
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 5; `MeetNow_R1_User_Stories.pdf` p. 7
- **Workflow:** Eligibility
- **Test Case Name:** Verify Basic details behavior, validations, and recovery
- **Specific Test Objective:** Enter name/DOB/gender/interested-in (18+ validation)
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 3
- **Preconditions:** Authenticated user with `onboardingStep = NONE`.
- **Concrete Test Data:** Name `Maya Lin`; DOB `today - 18 years` (valid) and `today - 18 years + 1 day` (underage); gender `Women`; interested in `Everyone`.
- **Exact Entry Point:** Basic details (`1.009`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Leave Name empty and tap `Continue`. | Inline required-field error shown; submission blocked. |
| 2 | Enter Name `Maya Lin`, valid 18+ DOB, gender `Women`, interested in `Everyone`, tap `Continue`. | Saves confirmed details and advances to Community rules (`1.011`). |
| 3 | Repeat with DOB = `(today - 18y) + 1d`. | Server rejects underage eligibility and routes user to Age restriction (`1.010`). |

- **Expected Final UI State:** Adult user reaches `1.011`; underage user locked at `1.010`.
- **Expected Frontend Navigation:** Origin: `1.002`/`1.004` after auth. Success (`>=18`): routes to `1.011` Community rules. Underage (`<18`): routes immediately to `1.010` Age restriction. Back/Cancel: returns to `1.001`/auth without advancing.
- **Expected Backend Behavior:** `PATCH /api/v1/profile/onboarding` validates name, DOB >= 18 UTC, gender, interestedIn.
- **Expected Database Changes:** Persists basic profile fields only when valid; sets `isUnderageBlocked=true` for `<18`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Require display name, valid UTC date of birth, gender, and interested-in preferences; route `<18` DOB to `1.010` without applying unapproved `showGender` or max-age gates.
- **Privacy & Consent Expectations:** Exact DOB is never exposed on public profile cards (age computed server-side).
- **Story-Specific Negative Scenarios:** Invalid calendar date `2000-02-30`; future DOB; name with digits; missing gender.
- **Story-Specific Cancellation Behavior:** Back returns to `1.001` without saving incomplete data.
- **Story-Specific Failure & Recovery:** Network failure keeps entered values in form and displays Retry (`1.093`).
- **Existing Automated Test Coverage:** backend/tests/profileOnboarding.test.ts (onboarding validation, 18+ UTC)
- **Missing Automated Coverage:** Route <18 to 1.010 Age Restriction screen instead of inline error
- **Related Boundary Test IDs:** [TC-BND-001](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-001); [TC-BND-002](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-002)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-010"></a>
## TC-1.010 — Age restriction (`1.010`)

- **Test Case ID:** `TC-1.010`
- **Related User Story:** `1.010` — Age restriction
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 5; `MeetNow_R1_User_Stories.pdf` p. 7
- **Workflow:** Eligibility
- **Test Case Name:** Verify Age restriction behavior, validations, and recovery
- **Specific Test Objective:** Block underage (<18) with support escalation
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 3
- **Preconditions:** User submitted a DOB less than 18 years old from `1.009`.
- **Concrete Test Data:** DOB = `(today - 18 years) + 1 day`.
- **Exact Entry Point:** Age restriction (`1.010`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Attempt to press Back or deep-link to `/(tabs)` or `/discovery`. | App refuses entry and keeps user blocked on `1.010`. |
| 2 | Call `GET /api/v1/nearby` directly with the underage test token. | Backend returns `403` and exposes zero candidate profiles. |
| 3 | Tap `support if incorrect`. | Opens Support ticket (`1.087`) pre-selected for age/eligibility inquiry. |
| 4 | Tap `Exit`. | Signs out cleanly / exits onboarding without entering discovery. |

- **Expected Final UI State:** User remains blocked from discovery and exited or awaiting support review.
- **Expected Frontend Navigation:** Origin: `1.009` Basic details (`<18`) or blocked login. Support: opens `1.087` Support ticket / `1.086` Help. Exit: exits to `1.001` while keeping underage block persisted.
- **Expected Backend Behavior:** Server enforces adult-only gate across all onboarding, discovery, matching, and chat APIs.
- **Expected Database Changes:** `User.isUnderageBlocked=true`; no discovery session or matches exist.
- **Expected Real-Time Behavior:** No discovery socket events delivered to blocked user.
- **Specific Validation Rules:** Persist `isUnderageBlocked=true` for `<18` attempts and block all onboarding/discovery progression while keeping `1.086`/`1.087` support accessible.
- **Privacy & Consent Expectations:** Underage DOB handled privately; no profile published publicly.
- **Story-Specific Negative Scenarios:** Attempting to resubmit a different DOB without support review remains blocked.
- **Story-Specific Cancellation Behavior:** `Exit` clears local session cleanly.
- **Story-Specific Failure & Recovery:** Offline tap on `support if incorrect` shows `1.093` with Retry.
- **Existing Automated Test Coverage:** backend/tests/profileOnboarding.test.ts (underage <18 rejection)
- **Missing Automated Coverage:** Dedicated Age Restriction screen + persisted underage block + support link
- **Related Boundary Test IDs:** [TC-BND-001](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-001)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-011"></a>
## TC-1.011 — Community rules (`1.011`)

- **Test Case ID:** `TC-1.011`
- **Related User Story:** `1.011` — Community rules
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 5; `MeetNow_R1_User_Stories.pdf` p. 8
- **Workflow:** Eligibility
- **Test Case Name:** Verify Community rules behavior, validations, and recovery
- **Specific Test Objective:** Accept respect/consent/public-meetings/terms before media
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 3
- **Preconditions:** Eligible adult (`>= 18`) completed `1.009`.
- **Concrete Test Data:** Community rules version `r1-v1` covering respect, consent, public meetings, terms.
- **Exact Entry Point:** Community rules (`1.011`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Verify `Continue` / `Agree` requires reviewing respect, consent, public meetings, and terms. | All four rule pillars are clearly displayed. |
| 2 | Attempt to deep-link to Photo upload (`1.012`) before tapping `Agree`. | Blocked; user redirected back to `1.011`. |
| 3 | Tap `Agree`. | Proposed `POST /api/v1/profile/community-rules` records acceptance and advances to `1.012`. |

- **Expected Final UI State:** Community rules explicitly accepted; user enters `1.012`.
- **Expected Frontend Navigation:** Origin: `1.009` Basic details (`>=18`). Success (`Agree`): routes to `1.012` Photo upload. Back/Decline: returns to `1.009` or exits without unlocking `1.012`.
- **Expected Backend Behavior:** Proposed endpoint stores explicit acceptance timestamp and rules version.
- **Expected Database Changes:** Sets `User.communityRulesAcceptedAt` and `User.communityRulesVersion`.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Require explicit acceptance of respect, consent, public-meeting, and terms rules (`communityRulesAcceptedAt`) before enabling `1.012` photo upload.
- **Privacy & Consent Expectations:** Acceptance is auditable; no silent pre-checked consent.
- **Story-Specific Negative Scenarios:** Declining or exiting prevents entering `1.012` or discovery.
- **Story-Specific Cancellation Behavior:** Back returns to `1.009` without recording acceptance.
- **Story-Specific Failure & Recovery:** Network failure shows Retry (`1.093`) and does not advance.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Community rules screen + persisted acceptance
- **Related Boundary Test IDs:** [TC-BND-046](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-046)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-012"></a>
## TC-1.012 — Photo upload (`1.012`)

- **Test Case ID:** `TC-1.012`
- **Related User Story:** `1.012` — Photo upload
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 5; `MeetNow_R1_User_Stories.pdf` p. 8
- **Workflow:** Eligibility
- **Test Case Name:** Verify Photo upload behavior, validations, and recovery
- **Specific Test Objective:** Upload 1+ photo (up to 4) via camera or gallery
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 3
- **Preconditions:** Adult user accepted community rules (`1.011`); Cloudinary mock storage injected.
- **Concrete Test Data:** 1 valid JPEG (`<10MB`), 3 additional JPEGs, 1 invalid `.mp4` video, 1 oversize `12MB` PNG.
- **Exact Entry Point:** Photo upload (`1.012`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Tap `Continue` with 0 photos uploaded. | Blocked with message stating at least 1 photo is required. |
| 2 | Attempt to upload `.mp4` video and `12MB` PNG. | Rejected with plain-English file type / size error. |
| 3 | Upload 1 valid JPEG via gallery or camera and tap `Continue`. | Accepted! User advances to Camera permission (`1.013`) with 1 photo (no 4-photo block). |

- **Expected Final UI State:** 1–4 valid photos saved; advances to `1.013`.
- **Expected Frontend Navigation:** Origin: `1.011` Community rules. Success (`1`–`4` photos): routes to `1.013` Camera permission. Back: returns to `1.011`. Failure: upload error retains selected photos with Retry.
- **Expected Backend Behavior:** `POST /api/v1/profile/media/upload-signature` validates image type/size; save enforces min 1, max 4.
- **Expected Database Changes:** Saves `User.media[]` with `slotIndex 0..3`, Cloudinary `publicId`, and URL.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Enforce `1` minimum and `4` maximum valid image uploads per profile; keep optional prompts skippable and separate from mandatory photo upload.
- **Privacy & Consent Expectations:** Upload prefix scoped to `users/${userId}/onboarding/` to prevent IDOR.
- **Story-Specific Negative Scenarios:** 0 photos; 5th photo rejected; duplicate asset rejected.
- **Story-Specific Cancellation Behavior:** Back retains already uploaded photos safely.
- **Story-Specific Failure & Recovery:** Upload failure shows `1.093` Retry without losing other uploaded slots.
- **Existing Automated Test Coverage:** backend/tests/mediaPrompts.test.ts (needs update: currently asserts 4 photos)
- **Missing Automated Coverage:** Allow 1 photo minimum instead of 4
- **Related Boundary Test IDs:** [TC-BND-003](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-003); [TC-BND-004](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-004); [TC-BND-005](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-005)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-012`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
