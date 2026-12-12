# State Machines 01 — Auth, Onboarding & Verification (Lifecycles 1–8)

*(Back to index: [06_STATE_TRANSITIONS.md](../06_STATE_TRANSITIONS.md))*

```mermaid
stateDiagram-v2
    [*] --> UNAUTH
    UNAUTH --> OTP_SENT : Request OTP [1.003]
    OTP_SENT --> AUTHENTICATED : Verify 6-digit OTP [1.004]
    UNAUTH --> AUTHENTICATED : Email+Password / Google [1.001,1.002]
    AUTHENTICATED --> SESSION_EXPIRED : Token expired/revoked [1.007]
    SESSION_EXPIRED --> AUTHENTICATED : Re-auth (draft kept) [1.007]
    AUTHENTICATED --> LOGGED_OUT : Logout [1.085]
```

## 1. Authentication (`1.001`–`1.004`)
- **Owner:** `auth` service | **Initial:** `UNAUTH` | **Permitted:** `UNAUTH`, `OTP_SENT`, `AUTHENTICATED`, `LOGGED_OUT` | **Terminal:** `LOGGED_OUT` (re-enterable) | **Persistence:** `AuthChallenge`, `RefreshSession`, `expo-secure-store` | **Screens:** `1.001`–`1.004`.
- **Transitions:**
  - `SM01-T1` `UNAUTH` -> `OTP_SENT` | Trigger: Submit phone/email + channel (`1.003`) | Actor: User | Precond: Valid E.164/email, not rate-limited | DB/API: `AuthChallenge` created via `POST /auth/*/request-otp` | UI: Transition to `1.004` | Fail/Retry: Keep contact input, show error, allow retry after cooldown | Timeout: 5m OTP TTL | Restart: User re-requests if app killed.
  - `SM01-T2` `OTP_SENT` -> `UNAUTH`/`INPUT` | Trigger: Tap `Change number`/`Change email` (`1.004`) | Actor: User | UI: Return to contact entry clearing OTP code only.
  - `SM01-T3` `OTP_SENT` -> `AUTHENTICATED` | Trigger: Valid 6-digit OTP (`1.004`) | Actor: User | Precond: Unconsumed, `< maxAttempts (5)`, `< expiresAt` | DB/API: Mark `consumed=true`, create `RefreshSession`, issue JWT pair | UI: Route to hub or `1.009`.
  - `SM01-T4` `UNAUTH` -> `AUTHENTICATED` | Trigger: Email+password (`1.002`) or Google OAuth (`1.001`) | Actor: User | DB/API: Verify password hash / Firebase token, create `RefreshSession` | Fail: Plain-English error, retain email, never log password.
- **Invalid:** Expired/consumed OTP -> `AUTHENTICATED`; `maxAttempts` exceeded -> `AUTHENTICATED`.
- **Concurrency:** Concurrent OTP verifies use atomic `consumed: false -> true` update so only one succeeds.

## 2. Session Recovery (`1.005`–`1.008`, `1.085`)
- **Owner:** `auth` service + `apiClient.ts` | **Initial:** `ACTIVE` | **Permitted:** `ACTIVE`, `REFRESHING`, `EXPIRED`, `REVOKED`, `LOGGED_OUT` | **Terminal:** `REVOKED`, `LOGGED_OUT` | **Persistence:** `RefreshSession` | **Screens:** `1.005`–`1.008`, `1.085`.
- **Transitions:**
  - `SM02-T1` `ACTIVE` -> `REFRESHING` -> `ACTIVE` | Trigger: `401` access token expiry | API: `POST /auth/refresh` rotates token with 5s grace window | Fail: Transition to `EXPIRED`.
  - `SM02-T2` `ACTIVE` -> `EXPIRED` | Trigger: Refresh token expired/revoked | UI: Show `1.007` Session Expired preserving safe non-sensitive draft locally.
  - `SM02-T3` `EXPIRED` -> `ACTIVE` | Trigger: Re-authenticate (`1.007`) | UI: Return to originating screen with preserved draft.
  - `SM02-T4` `ACTIVE` -> `REVOKED` | Trigger: Revoke other device session (`1.008`) | API: Proposed `DELETE /auth/sessions/:id` marks `revoked=true`.
  - `SM02-T5` `ACTIVE` -> `LOGGED_OUT` | Trigger: Confirmed Logout (`1.085`) | API: `POST /auth/logout` revokes current session, clears secure store.
- **Invalid:** Revoked refresh token -> `ACTIVE` (reuse revokes entire token family).
- **Concurrency:** Single-flight refresh lock prevents duplicate token rotation on parallel API calls.

## 3. Onboarding (`1.009`–`1.019`)
- **Owner:** `profile` service | **Initial:** `NONE` | **Permitted:** `NONE`, `BASIC_DETAILS_DONE`, `RULES_ACCEPTED`, `PHOTO_UPLOADED`, `VERIFICATION_PENDING`, `VERIFIED`, `ONBOARDING_COMPLETE` | **Terminal:** `ONBOARDING_COMPLETE` | **Persistence:** `User.onboardingStep` + independent gate fields.
- **Transitions:**
  - `SM03-T1` `NONE` -> `BASIC_DETAILS_DONE` | Trigger: Valid `1.009` submit (`age >= 18`).
  - `SM03-T2` `BASIC_DETAILS_DONE` -> `RULES_ACCEPTED` | Trigger: Agree on `1.011`.
  - `SM03-T3` `RULES_ACCEPTED` -> `PHOTO_UPLOADED` | Trigger: Upload `>= 1` photo (max 4) on `1.012`.
  - `SM03-T4` `PHOTO_UPLOADED` -> `VERIFICATION_PENDING` | Trigger: Submit `1.014` live selfie + `1.015` age assurance.
  - `SM03-T5` `VERIFICATION_PENDING` -> `VERIFIED` | Trigger: Both selfie and age assurance authoritatively approved (`1.016`/`1.019`).
  - `SM03-T6` `VERIFIED` -> `ONBOARDING_COMPLETE` | Trigger: `Enter app` on `1.019`.
- **Invalid:** Completing permissions (`1.021`) cannot bypass `RULES_ACCEPTED`, `PHOTO_UPLOADED`, or `VERIFIED`.

## 4. Adult Eligibility (`1.009`–`1.010`)
- **Owner:** `profile` service | **Initial:** `UNCHECKED` | **Permitted:** `UNCHECKED`, `ELIGIBLE`, `UNDERAGE_BLOCKED` | **Terminal:** `UNDERAGE_BLOCKED` (reversible only by support verification) | **Persistence:** `User.dateOfBirth`, `User.isUnderageBlocked`.
- **Transitions:**
  - `SM04-T1` `UNCHECKED` -> `ELIGIBLE` | Trigger: `1.009` DOB `>= 18` years (UTC).
  - `SM04-T2` `UNCHECKED` -> `UNDERAGE_BLOCKED` | Trigger: `1.009` DOB `< 18` years | UI: Route to `1.010` Age Restriction (`Exit` / `support if incorrect` -> `1.087`).
- **Invalid:** `UNDERAGE_BLOCKED` -> `RULES_ACCEPTED` or any discovery/chat endpoint (server returns `403`).

## 5. Photo Verification (`1.013`, `1.014`, `1.016`, `1.017`)
- **Owner:** `profile` / `faceVerification.service.ts` | **Initial:** `NONE` | **Permitted:** `NONE`, `CHALLENGE_ACTIVE`, `PENDING`, `APPROVED`, `REJECTED` | **Persistence:** `VerificationRecord(LIVE_SELFIE)`.
- **Transitions:**
  - `SM05-T1` `NONE` -> `CHALLENGE_ACTIVE` | Trigger: `POST /profile/verification/challenge` after camera permission (`1.013`). TTL: 5m.
  - `SM05-T2` `CHALLENGE_ACTIVE` -> `PENDING` / `APPROVED` / `REJECTED` | Trigger: `POST /profile/verification/submit` (`1.014`) | Rate limit: 5/hr.
  - `SM05-T3` `REJECTED` -> `CHALLENGE_ACTIVE` | Trigger: `Try again` (`1.017`).
- **Invalid:** `PENDING`/`REJECTED` -> `APPROVED` without authoritative verifier result; replaying consumed challenge.

## 6. Age Assurance (`1.015`, `1.016`, `1.017`)
- **Owner:** `kyc` / approved provider (`PD-002`) | **Initial:** `NONE` | **Permitted:** `NONE`, `PENDING`, `ASSURED`, `FAILED` | **Persistence:** `VerificationRecord(AGE_ASSURANCE)`.
- **Transitions:**
  - `SM06-T1` `NONE` -> `PENDING` | Trigger: User accepts privacy notice & taps `Verify age` (`1.015`).
  - `SM06-T2` `PENDING` -> `ASSURED` | Trigger: Authoritative provider webhook/result = pass.
  - `SM06-T3` `PENDING` -> `FAILED` | Trigger: Authoritative provider result = fail | UI: `1.017` retry/alternate method or `1.010` if underage.
- **Invalid:** Mock auto-approval (`DevMockKycProvider`) in R1 production; `PENDING` entering discovery.

## 7. Verification Appeals (`1.016`, `1.018`, `1.019`)
- **Owner:** `kyc` / moderation | **Initial:** `NONE` | **Permitted:** `NONE`, `APPEALED`, `APPROVED`, `DENIED` | **Persistence:** `VerificationRecord.appeal`.
- **Transitions:**
  - `SM07-T1` `REJECTED`/`FAILED` -> `APPEALED` | Trigger: Submit reason + evidence (`1.018`) | API: Proposed `POST /profile/verification/appeal`.
  - `SM07-T2` `APPEALED` -> `APPROVED` | Trigger: Moderator approves -> unlocks `1.019`.
  - `SM07-T3` `APPEALED` -> `DENIED` | Trigger: Moderator denies -> returns to `1.016`/`1.017` with support link.
- **Invalid:** Submitting appeal auto-setting `VERIFIED`; duplicate open appeals for same record.

## 8. Community-Rule Acceptance (`1.011`)
- **Owner:** `profile` service | **Initial:** `NOT_ACCEPTED` | **Permitted:** `NOT_ACCEPTED`, `ACCEPTED` | **Persistence:** `User.communityRulesAcceptedAt`, `User.communityRulesVersion`.
- **Transitions:**
  - `SM08-T1` `NOT_ACCEPTED` -> `ACCEPTED` | Trigger: Tap `Agree` (`1.011`) | API: Proposed `POST /profile/community-rules`.
- **Invalid:** Advancing to `1.012` without explicit `ACCEPTED` timestamp for current rules version.
