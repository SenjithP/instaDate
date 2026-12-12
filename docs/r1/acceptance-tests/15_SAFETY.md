# Acceptance Tests — Workflow 15: Safety

*(Back to master index: [11_ACCEPTANCE_TEST_CASES.md](../11_ACCEPTANCE_TEST_CASES.md))*

<a id="tc-1-056"></a>
## TC-1.056 — Safety center (`1.056`)

- **Test Case ID:** `TC-1.056`
- **Related User Story:** `1.056` — Safety center
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 17; `MeetNow_R1_User_Stories.pdf` p. 31
- **Workflow:** Safety
- **Test Case Name:** Verify Safety center behavior, validations, and recovery
- **Specific Test Objective:** Hub for trusted contacts/report/blocked list/SOS
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 12
- **Preconditions:** Authenticated user opens Safety center from Me (`1.068`), Chat, or Date Mode.
- **Concrete Test Data:** User with 0 trusted contacts (verify optional).
- **Exact Entry Point:** Safety center (`1.056`) at `/safety-center`.

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Inspect tools on Safety center. | Unified hub displays `Trusted contacts`, `report`, `blocked list`, and `SOS` — all free. |
| 2 | Verify no duplicate split emergency-contact screen exists. | Single unified trusted-contact entry point (`1.057`). |
| 3 | Tap `Open tools` / each card. | Routes cleanly to `1.057`, `1.062`, `1.080`, and `1.059`. |

- **Expected Final UI State:** Unified free safety hub operational.
- **Expected Frontend Navigation:** Follows approved transition on `Safety center (`1.056`) at `/safety-center`.` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** Uses unified `/api/v1/safety/*` surface.
- **Expected Database Changes:** Reads `TrustedContact`, `Block`, `SosEvent` summaries.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Hub for trusted contacts/report/blocked list/SOS; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Trusted contacts clearly marked optional; no false dispatch promise.
- **Story-Specific Negative Scenarios:** Free user accesses all safety tools with zero paywall.
- **Story-Specific Cancellation Behavior:** Back returns to originating screen.
- **Story-Specific Failure & Recovery:** Partial load failure displays `1.093` Retry for failed section only.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Unified single safety center hub
- **Related Boundary Test IDs:** [TC-BND-010](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-010)
- **Related Product Decisions:** `None` | **Related Technical Risks:** `TR-007`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-057"></a>
## TC-1.057 — Trusted contacts (`1.057`)

- **Test Case ID:** `TC-1.057`
- **Related User Story:** `1.057` — Trusted contacts
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 17; `MeetNow_R1_User_Stories.pdf` p. 31
- **Workflow:** Safety
- **Test Case Name:** Verify Trusted contacts behavior, validations, and recovery
- **Specific Test Objective:** Add/edit/remove trusted contacts with consent
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 12
- **Preconditions:** User opened Trusted contacts (`1.057`) from `1.056`.
- **Concrete Test Data:** Contact: `Alex Rivera`, `+919876543211`, relation `Sibling`; updated phone `+919876543299`.
- **Exact Entry Point:** Trusted contacts (`1.057`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Add contact `Alex Rivera` and tap `Save`. | Saved with `consentStatus=PENDING`; opt-in consent link triggered (`PD-012`). |
| 2 | Edit contact phone number to `+919876543299`. | Consent resets to `PENDING` requiring renewed confirmation. |
| 3 | Confirm consent token via isolated test URL. | Status updates to `CONFIRMED`. |
| 4 | Remove contact. | Deleted/revoked cleanly; user can still use discovery with 0 contacts. |

- **Expected Final UI State:** Unified consented trusted contacts list updated.
- **Expected Frontend Navigation:** Follows approved transition on `Trusted contacts (`1.057`).` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** Unified CRUD endpoints enforce ownership and reset consent on phone edit; contact cap governed by `PD-026`.
- **Expected Database Changes:** Updates single `TrustedContact` collection.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Add/edit/remove trusted contacts with consent; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Unconfirmed contact cannot receive live safety tracking links.
- **Story-Specific Negative Scenarios:** Invalid phone rejected; duplicate phone for same user rejected.
- **Story-Specific Cancellation Behavior:** Back cancels unsaved edit.
- **Story-Specific Failure & Recovery:** Network failure retains form values and offers Retry.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Unified model + edit contact + real consent dispatch
- **Related Boundary Test IDs:** [TC-BND-010](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-010)
- **Related Product Decisions:** `PD-012;PD-026` | **Related Technical Risks:** `TR-007`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-058"></a>
## TC-1.058 — Share date plan (`1.058`)

- **Test Case ID:** `TC-1.058`
- **Related User Story:** `1.058` — Share date plan
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 17; `MeetNow_R1_User_Stories.pdf` p. 32
- **Workflow:** Safety
- **Test Case Name:** Verify Share date plan behavior, validations, and recovery
- **Specific Test Objective:** Select contact + set expiry + share/revoke date plan
- **Priority:** `P1` | **Test Layer:** Unit, Component, API, Integration, E2E | **Implementation Phase:** Phase 12
- **Preconditions:** Confirmed `DatePlan` (`1.046`) and at least 1 `CONFIRMED` trusted contact exist.
- **Concrete Test Data:** Expiry options (`PD-016`): `End of date`, `4 hours`, `24 hours`.
- **Exact Entry Point:** Share date plan (`1.058`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Select confirmed trusted contact and choose expiry `4 hours`. | Selection displayed cleanly. |
| 2 | Tap `Share`. | Creates revocable `DatePlanShare` link with selected `expiresAt`. |
| 3 | Open generated link while active. | Shows public venue, time, and expiry status. |
| 4 | Tap `Revoke`. | Link immediately returns `410` / revoked state. |

- **Expected Final UI State:** Share active until expiry or immediate revoke.
- **Expected Frontend Navigation:** Follows approved transition on `Share date plan (`1.058`).` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** Creates `DatePlanShare` with `shareToken`, `status=ACTIVE`, `expiresAt`; revoke sets `REVOKED`.
- **Expected Database Changes:** One `DatePlanShare` record persisted.
- **Expected Real-Time Behavior:** NOT_APPLICABLE.
- **Specific Validation Rules:** Select contact + set expiry + share/revoke date plan; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Only confirmed contacts selectable; no partner PII beyond necessary plan info.
- **Story-Specific Negative Scenarios:** Expired/revoked link returns `410`; unconfirmed contact blocked.
- **Story-Specific Cancellation Behavior:** Back cancels without sharing.
- **Story-Specific Failure & Recovery:** Offline failure shows Retry without falsely claiming plan was shared.
- **Existing Automated Test Coverage:** None (no automated test coverage yet)
- **Missing Automated Coverage:** Contact picker + configurable expiry + revoke UI/API
- **Related Boundary Test IDs:** [TC-BND-039](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-039); [TC-BND-040](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-040)
- **Related Product Decisions:** `PD-016` | **Related Technical Risks:** `None`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

<a id="tc-1-059"></a>
## TC-1.059 — SOS (`1.059`)

- **Test Case ID:** `TC-1.059`
- **Related User Story:** `1.059` — SOS
- **Specification Document & Page:** `MeetNow_R1_Master_Screen_Flowbook.pdf` p. 17; `MeetNow_R1_User_Stories.pdf` p. 32
- **Workflow:** Safety
- **Test Case Name:** Verify SOS behavior, validations, and recovery
- **Specific Test Objective:** Hold 2.5s for SOS + regional local emergency number
- **Priority:** `P0` | **Test Layer:** Unit, Component, API, Integration, E2E, Device | **Implementation Phase:** Phase 12
- **Preconditions:** Authenticated user on SOS (`1.059`) from Safety Center or Date Mode; isolated mock alert provider only.
- **Concrete Test Data:** Hold durations: `2.0s` (cancel) vs `2.5s` (trigger); GPS missing test; regional ISO code.
- **Exact Entry Point:** SOS (`1.059`).

| Step | User Action | Expected Result |
|---|---|---|
| 1 | Press and hold SOS button for `2.0s` then release. | Progress ring resets; **no SOS triggered**. |
| 2 | Inspect local emergency call option. | Shows regional emergency number (`PD-014`), not blindly hardcoded `112`. |
| 3 | Simulate missing GPS and hold for `2.5s`. | Triggers SOS attempt with explicit `"location unavailable"` flag — **must NOT substitute Bengaluru `{12.9716, 77.5946}`**. |
| 4 | With valid GPS, hold for `2.5s`. | Transitions immediately to SOS status (`1.060`). |

- **Expected Final UI State:** Cancelled (<2.5s) or routed honestly to `1.060` (>=2.5s).
- **Expected Frontend Navigation:** Follows approved transition on `SOS (`1.059`).` or returns to originating screen on Back/Cancel.
- **Expected Backend Behavior:** `POST /api/v1/sos/trigger` validates real coords or explicit unavailable flag; never fabricates coordinates.
- **Expected Database Changes:** Creates `SosEvent(status=ACTIVE, deliveryStatus=PENDING, expiresAt)`.
- **Expected Real-Time Behavior:** Logs attempt cleanly without promising emergency dispatch.
- **Specific Validation Rules:** Hold 2.5s for SOS + regional local emergency number; enforces R1 constraints (`>=18`, `<=3 km` new-person discovery, mutual consent, honest errors).
- **Privacy & Consent Expectations:** Never send real emergency alerts during tests.
- **Story-Specific Negative Scenarios:** Premature release <2.5s cancels; missing trusted contact still allows regional emergency calling.
- **Story-Specific Cancellation Behavior:** Releasing before 2.5s cancels safely.
- **Story-Specific Failure & Recovery:** Offline device hands off to `1.060` offline SMS/call recovery.
- **Existing Automated Test Coverage:** backend/tests/proximityDating.test.ts (/sos/trigger)
- **Missing Automated Coverage:** Remove Bengaluru fallback coords; dynamic regional emergency number
- **Related Boundary Test IDs:** [TC-BND-036](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-036); [TC-BND-037](../11_ACCEPTANCE_TEST_CASES.md#tc-bnd-037)
- **Related Product Decisions:** `PD-013;PD-014` | **Related Technical Risks:** `TR-002;TR-003`
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`
