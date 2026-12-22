# Phase 18 — Complete 95-Story Screen Recovery Audit

This audit maps all **95 Release 1 user stories** (`1.001`–`1.095`) to their recovery states (`1.092` Loading/Pending, `1.093` Error/Offline, `1.094` Empty/Denied, `1.095` Success/Exit), shared components/hooks, and automated verification evidence.

## Shared Recovery Building Blocks
- `frontend/src/components/recovery/LoadingState.tsx` (1.092)
- `frontend/src/components/recovery/ErrorState.tsx` with `sanitizeRecoveryErrorMessage` (1.093)
- `frontend/src/components/recovery/EmptyState.tsx` (1.094)
- `frontend/src/components/recovery/PermissionDeniedState.tsx` (1.094)
- `frontend/src/components/recovery/SuccessState.tsx` (1.095)
- `frontend/src/hooks/useSafeSubmission.ts` (`useSafeSubmission` & `useKeyedSafeSubmission`, 1.092)
- `frontend/src/hooks/useRecoverableDraft.ts` (1.093 recursive sensitive-key sanitization, dirty-edit precedence, user-scoped cleanup on logout/deletion, write failure warning)

## Complete 95-Story Matrix (`1.001`–`1.095`)

| Story | Screen / Feature | Primary Route / Component | Applicable States | Recovery Implementation | Verification Evidence |
|---|---|---|---|---|---|
| 1.001 | Welcome | `frontend/src/screens/WelcomeScreen.tsx` | 1.092, 1.093, 1.095 | useSafeSubmission / inline auth retry | `frontend/e2e/welcome-auth.spec.ts` |
| 1.002 | Email sign-in | `frontend/src/screens/WelcomeScreen.tsx` | 1.092, 1.093, 1.095 | inline loading/retry + PasswordInput | `frontend/e2e/welcome-auth.spec.ts` |
| 1.003 | Phone sign-in | `frontend/src/screens/WelcomeScreen.tsx` | 1.092, 1.093, 1.095 | inline loading/cooldown + retry | `frontend/e2e/otp-verification.spec.ts` |
| 1.004 | Code verification | `frontend/src/screens/CodeVerificationScreen.tsx` | 1.092, 1.093, 1.095 | OTP cooldown + retry + change contact | `frontend/__tests__/auth/CodeVerificationFlow.test.tsx` |
| 1.005 | Forgot password | `frontend/src/app/index.tsx` | 1.092, 1.093, 1.095 | loading/error/success return | `frontend/e2e/password-recovery.spec.ts` |
| 1.006 | Reset password | `frontend/src/app/reset-password.tsx` | 1.092, 1.093, 1.095 | loading/error/success return | `frontend/e2e/password-recovery.spec.ts` |
| 1.007 | Session expired | `frontend/src/screens/SessionExpiryScreen.tsx` | 1.093, 1.095 | re-auth + draft preservation | `frontend/e2e/session-recovery.spec.ts` |
| 1.008 | Device sessions | `frontend/src/screens/DeviceSessionsScreen.tsx` | 1.092, 1.093, 1.094, 1.095 | loading/error/empty/revoke confirmation | `frontend/e2e/device-sessions.spec.ts` |
| 1.009 | Basic details | `frontend/src/screens/ProfileSetupScreen.tsx` | 1.092, 1.093, 1.095 | inline validation + submit lock | `frontend/e2e/phase3-onboarding.spec.ts` |
| 1.010 | Age restriction | `frontend/src/app/age-restriction.tsx` | 1.092, 1.093, 1.095 | useSafeSubmission + useRecoverableDraft({userId}) + clientSubmissionId | `frontend/e2e/phase3-onboarding.spec.ts` |
| 1.011 | Community rules | `frontend/src/screens/CommunityRulesScreen.tsx` | 1.092, 1.093, 1.095 | submit lock + error retry | `frontend/e2e/phase3-onboarding.spec.ts` |
| 1.012 | Photo upload | `frontend/src/screens/MediaPromptsScreen.tsx` | 1.092, 1.093, 1.094, 1.095 | upload progress/retry/permission fallback | `frontend/e2e/phase3-onboarding.spec.ts` |
| 1.013 | Camera permission | `frontend/src/screens/CameraPermissionScreen.tsx` | 1.094, 1.095 | PermissionDeniedState / settings fallback | `frontend/e2e/phase4-verification.spec.ts` |
| 1.014 | Live selfie | `frontend/src/screens/PhotoVerificationScreen.tsx` | 1.092, 1.093, 1.095 | capture progress + retry | `frontend/e2e/phase4-verification.spec.ts` |
| 1.015 | Age assurance | `frontend/src/screens/AgeAssuranceScreen.tsx` | 1.092, 1.093, 1.095 | loading + retry + fallback | `frontend/e2e/phase4-verification.spec.ts` |
| 1.016 | Review status | `frontend/src/screens/VerificationStatusScreen.tsx` | 1.092, 1.093, 1.095 | status poll + retry | `frontend/e2e/phase4-verification.spec.ts` |
| 1.017 | Verification failed | `frontend/src/screens/VerificationFailedScreen.tsx` | 1.093, 1.094, 1.095 | plain-English failure + retry/alt method | `frontend/e2e/phase4-verification.spec.ts` |
| 1.018 | Appeal verification | `frontend/src/screens/VerificationAppealScreen.tsx` | 1.092, 1.093, 1.095 | useRecoverableDraft + submit lock | `frontend/e2e/phase4-verification.spec.ts` |
| 1.019 | Verified | `frontend/src/screens/VerifiedScreen.tsx` | 1.095 | clean confirmation exit | `frontend/e2e/phase4-verification.spec.ts` |
| 1.020 | Live home | `frontend/src/screens/HomeControlCentreScreen.tsx` | 1.092, 1.093, 1.094 | loading/error/permission fallback | `frontend/e2e/phase5-home-location.spec.ts` |
| 1.021 | Location permission | `frontend/src/screens/LocationPermissionScreen.tsx` | 1.094, 1.095 | permission explanation + settings | `frontend/e2e/phase5-home-location.spec.ts` |
| 1.022 | Location unavailable | `frontend/src/screens/LocationUnavailableScreen.tsx` | 1.094, 1.095 | PermissionDeniedState (denied/approx) + chats link | `frontend/__tests__/phase18SharedRecovery.test.tsx` |
| 1.023 | Explore | `frontend/src/screens/DiscoverScreen.tsx` | 1.092, 1.093, 1.094 | fresh GPS gate + loading/error/empty | `frontend/e2e/phase5-home-location.spec.ts` |
| 1.024 | Intentions | `frontend/src/screens/GoLiveIntentionsScreen.tsx` | 1.092, 1.093, 1.095 | submit lock + error retry | `frontend/e2e/phase6-intent-availability.spec.ts` |
| 1.025 | More intentions | `frontend/src/screens/GoLiveMoreIntentionsScreen.tsx` | 1.092, 1.093, 1.095 | submit lock + error retry | `frontend/e2e/phase6-intent-availability.spec.ts` |
| 1.026 | Relationship preferences | `frontend/src/screens/GoLivePreferencesScreen.tsx` | 1.092, 1.093, 1.095 | submit lock + error retry | `frontend/e2e/phase6-intent-availability.spec.ts` |
| 1.027 | Availability | `frontend/src/screens/GoLiveAvailabilityScreen.tsx` | 1.092, 1.093, 1.095 | submit lock + error retry | `frontend/e2e/phase6-intent-availability.spec.ts` |
| 1.028 | Live radar | `frontend/src/screens/ProximityRadarScreen.tsx` | 1.092, 1.093, 1.094 | fresh GPS gate + stale pin clear + retry | `frontend/e2e/phase7-discovery-radar.spec.ts` |
| 1.029 | Nearby profile | `frontend/src/screens/ExploreProfileScreen.tsx` | 1.092, 1.093, 1.095 | like/pass submit lock + error retry | `frontend/e2e/phase7-discovery-radar.spec.ts` |
| 1.030 | Filters | `frontend/src/screens/ProximityRadarScreen.tsx` | 1.092, 1.093, 1.095 | filter save lock + reset | `frontend/e2e/phase7-discovery-radar.spec.ts` |
| 1.031 | No nearby people | `frontend/src/screens/ProximityRadarScreen.tsx` | 1.094 | EmptyState actions (filters/chats) | `frontend/e2e/phase7-discovery-radar.spec.ts` |
| 1.032 | Live session ended | `frontend/src/screens/LiveSessionEndedScreen.tsx` | 1.094, 1.095 | restart live or stay offline | `frontend/e2e/phase8-likes-interests.spec.ts` |
| 1.033 | Likes | `frontend/src/screens/LikesScreen.tsx` | 1.092, 1.093, 1.094 | loading/error/empty likes | `frontend/e2e/phase8-likes-interests.spec.ts` |
| 1.034 | Interest sent | `frontend/src/screens/InterestSentScreen.tsx` | 1.092, 1.093, 1.095 | withdraw confirmation + error retry | `frontend/e2e/phase8-likes-interests.spec.ts` |
| 1.035 | Interest expired | `frontend/src/screens/InterestExpiredScreen.tsx` | 1.094, 1.095 | expiry notice + browse return | `frontend/e2e/phase8-likes-interests.spec.ts` |
| 1.036 | Mutual match | `frontend/src/app/meet-now/[matchId].tsx` | 1.095 | match confirmation + chat/meet nav | `frontend/e2e/phase9-chat-communication.spec.ts` |
| 1.037 | Chats list | `frontend/src/screens/ChatsListScreen.tsx` | 1.092, 1.093, 1.094 | cached list + retry + empty state | `frontend/e2e/phase9-chat-communication.spec.ts` |
| 1.038 | Conversation | `frontend/src/app/chat/[matchId].tsx` | 1.092, 1.093, 1.094, 1.095 | clientMessageId idempotency + retry + draft | `backend/tests/phase18SharedRecovery.test.ts` |
| 1.039 | Chat options | `frontend/src/app/chat-options.tsx` | 1.092, 1.093, 1.095 | SuccessState (Undo + Done -> router.back()) + useRecoverableDraft({userId}) + draftSaveError | `frontend/e2e/phase18-shared-recovery.spec.ts` |
| 1.040 | Meet now or later | `frontend/src/app/plan-date.tsx` | 1.092, 1.093, 1.095 | draft + submit lock + retry | `frontend/e2e/phase10-date-planning.spec.ts` |
| 1.041 | Venue options | `frontend/src/app/plan-date.tsx` | 1.092, 1.093, 1.094 | loading/error/empty venues | `frontend/e2e/phase10-date-planning.spec.ts` |
| 1.042 | Date proposal | `frontend/src/app/plan-date.tsx` | 1.092, 1.093, 1.095 | submit lock + confirmation | `frontend/e2e/phase10-date-planning.spec.ts` |
| 1.043 | Incoming invite | `frontend/src/app/counter-proposal.tsx` | 1.092, 1.093, 1.095 | accept/counter/decline lock + retry | `frontend/e2e/phase10-date-planning.spec.ts` |
| 1.044 | Counterproposal | `frontend/src/app/counter-proposal.tsx` | 1.092, 1.093, 1.095 | submit lock + retry | `frontend/e2e/phase10-date-planning.spec.ts` |
| 1.045 | Plan declined or expired | `frontend/src/app/date-outcome.tsx` | 1.094, 1.095 | recover to chat or new plan | `frontend/e2e/phase10-date-planning.spec.ts` |
| 1.046 | Confirmed date | `frontend/src/app/date-confirmed.tsx` | 1.092, 1.093, 1.095 | share/cancel confirmation + retry | `frontend/e2e/phase10-date-planning.spec.ts` |
| 1.047 | Upcoming dates | `frontend/src/app/upcoming-dates.tsx` | 1.092, 1.093, 1.094 | loading/error/empty dates | `frontend/e2e/phase10-date-planning.spec.ts` |
| 1.048 | Directions | `frontend/src/app/directions.tsx` | 1.092, 1.093, 1.094 | GPS denied fallback + retry + copy address | `frontend/e2e/phase11-navigation-arrival-compass.spec.ts` |
| 1.049 | Arrival status | `frontend/src/app/arrival-status.tsx` | 1.092, 1.093, 1.095 | offline queue + duplicate prevention | `frontend/e2e/phase11-navigation-arrival-compass.spec.ts` |
| 1.050 | Compass consent | `frontend/src/app/location-share/[matchId].tsx` | 1.092, 1.093, 1.095 | opt-in/revoke lock + offline retry | `frontend/e2e/phase11-navigation-arrival-compass.spec.ts` |
| 1.051 | Compass active | `frontend/src/app/location-share/[matchId].tsx` | 1.092, 1.093, 1.094, 1.095 | GPS freshness + stop sharing recovery | `frontend/e2e/phase11-navigation-arrival-compass.spec.ts` |
| 1.052 | Date Mode | `frontend/src/app/date-mode/[meetupId].tsx` | 1.092, 1.093, 1.095 | explicit start/end + restore on restart | `frontend/e2e/phase13-date-mode.spec.ts` |
| 1.053 | 20-minute check-in | `frontend/src/app/date-mode/[meetupId].tsx` | 1.092, 1.093, 1.095 | 20m check-in submit lock + retry | `frontend/e2e/phase13-date-mode.spec.ts` |
| 1.054 | Fake call | `frontend/src/app/date-mode/[meetupId].tsx` | 1.095 | trigger/dismiss clean return | `frontend/e2e/phase13-date-mode.spec.ts` |
| 1.055 | End date | `frontend/src/app/date-mode/[meetupId].tsx` | 1.092, 1.093, 1.095 | confirm end + report access | `frontend/e2e/phase13-date-mode.spec.ts` |
| 1.056 | Safety center | `frontend/src/app/safety-center.tsx` | 1.092, 1.093, 1.094, 1.095 | useRecoverableDraft({userId}) + draftSaveError + hub recovery | `frontend/e2e/phase14-safety-feedback-history.spec.ts` |
| 1.057 | Trusted contacts | `frontend/src/app/safety-center.tsx` | 1.092, 1.093, 1.094, 1.095 | loading/error/empty + verified cache | `frontend/e2e/phase12-safety-infrastructure.spec.ts` |
| 1.058 | Share date plan | `frontend/src/app/shared-plan.tsx` | 1.092, 1.093, 1.095 | share/revoke lock + expiry status | `frontend/e2e/phase12-safety-infrastructure.spec.ts` |
| 1.059 | SOS | `frontend/src/app/date-mode/[meetupId].tsx` | 1.092, 1.093, 1.095 | 2.5s hold + real status + SMS fallback | `frontend/e2e/phase12-safety-infrastructure.spec.ts` |
| 1.060 | SOS status | `frontend/src/app/date-mode/[meetupId].tsx` | 1.092, 1.093, 1.095 | Sent/Pending/Failed + offline SMS/call | `frontend/e2e/phase12-safety-infrastructure.spec.ts` |
| 1.061 | Live safety link | `frontend/src/app/shared-plan.tsx` | 1.092, 1.093, 1.095 | expiry/delivery status + revoke | `frontend/e2e/phase12-safety-infrastructure.spec.ts` |
| 1.062 | Report | `frontend/src/app/report-block.tsx` | 1.092, 1.093, 1.095 | useRecoverableDraft({userId}) + draftSaveError | `frontend/e2e/phase14-safety-feedback-history.spec.ts` |
| 1.063 | Block confirmation | `frontend/src/app/report-block.tsx` | 1.092, 1.093, 1.095 | block confirmation + optional report | `frontend/e2e/phase14-safety-feedback-history.spec.ts` |
| 1.064 | Report status | `frontend/src/app/report-status.tsx` | 1.092, 1.093, 1.094 | loading/error/empty report timeline | `frontend/e2e/phase14-safety-feedback-history.spec.ts` |
| 1.065 | Appeal moderation | `frontend/src/app/moderation-appeal.tsx` | 1.092, 1.093, 1.095 | useRecoverableDraft({userId}) + draftSaveError | `frontend/e2e/phase14-safety-feedback-history.spec.ts` |
| 1.066 | Private date feedback | `frontend/src/app/date-feedback.tsx` | 1.092, 1.093, 1.095 | useRecoverableDraft({userId}) + draftSaveError + submit lock | `frontend/e2e/phase14-safety-feedback-history.spec.ts` |
| 1.067 | Date history | `frontend/src/app/date-history.tsx` | 1.092, 1.093, 1.094 | loading/error/empty date history | `frontend/e2e/phase14-safety-feedback-history.spec.ts` |
| 1.068 | Me | `frontend/src/app/(tabs)/profile.tsx` | 1.092, 1.093 | profile hub loading + retry | `frontend/e2e/phase15-profile-management.spec.ts` |
| 1.069 | Edit essentials | `frontend/src/app/edit-profile.tsx` | 1.092, 1.093, 1.095 | field-level dirty state + save lock | `frontend/e2e/phase15-profile-management.spec.ts` |
| 1.070 | Media manager | `frontend/src/app/manage-photos.tsx` | 1.092, 1.093, 1.094, 1.095 | upload/cleanup retry queue + min-1 guard | `frontend/e2e/phase15-profile-management.spec.ts` |
| 1.071 | Profile preview | `frontend/src/app/profile-preview.tsx` | 1.092, 1.093 | loading/retry + edit nav | `frontend/e2e/phase15-profile-management.spec.ts` |
| 1.072 | About Me | `frontend/src/app/edit-profile.tsx` | 1.092, 1.093, 1.095 | save lock + skip return | `frontend/e2e/phase15-profile-management.spec.ts` |
| 1.073 | Date Vibes | `frontend/src/app/edit-profile.tsx` | 1.092, 1.093, 1.095 | save lock + skip return | `frontend/e2e/phase15-profile-management.spec.ts` |
| 1.074 | Lets Chat | `frontend/src/app/edit-profile.tsx` | 1.092, 1.093, 1.095 | save lock + skip return | `frontend/e2e/phase15-profile-management.spec.ts` |
| 1.075 | Personal details | `frontend/src/app/personal-details.tsx` | 1.092, 1.093, 1.095 | save lock + non-destructive merge | `frontend/e2e/phase15-profile-management.spec.ts` |
| 1.076 | Settings | `frontend/src/app/settings.tsx` | 1.092, 1.093 | cached settings + retry | `frontend/e2e/phase16-settings-account-controls.spec.ts` |
| 1.077 | Privacy | `frontend/src/app/privacy-settings.tsx` | 1.092, 1.093, 1.095 | useKeyedSafeSubmission + ErrorState (retry failed patch) | `frontend/__tests__/phase18SharedRecovery.test.tsx` |
| 1.078 | Notifications | `frontend/src/app/notification-settings.tsx` | 1.092, 1.093, 1.095 | useKeyedSafeSubmission + ErrorState (shared quietHours lock) | `frontend/e2e/phase18-shared-recovery.spec.ts` |
| 1.079 | Accessibility | `frontend/src/app/accessibility.tsx` | 1.092, 1.093, 1.095 | save lock + immediate apply + retry | `frontend/e2e/phase16-settings-account-controls.spec.ts` |
| 1.080 | Blocked list | `frontend/src/app/blocked-users.tsx` | 1.092, 1.093, 1.094, 1.095 | LoadingState / ErrorState / EmptyState (mutually exclusive) | `frontend/e2e/phase18-shared-recovery.spec.ts` |
| 1.081 | Pause account | `frontend/src/app/account-settings.tsx` | 1.092, 1.093, 1.095 | submit lock + confirmation | `frontend/e2e/phase16-settings-account-controls.spec.ts` |
| 1.082 | Export data | `frontend/src/app/export-data.tsx` | 1.092, 1.093, 1.095 | password confirm + submit lock + retry | `frontend/e2e/phase16-settings-account-controls.spec.ts` |
| 1.083 | Delete account | `frontend/src/app/delete-account.tsx` | 1.092, 1.093, 1.095 | clearUserLocalCache + submit lock + confirm | `frontend/e2e/phase16-settings-account-controls.spec.ts` |
| 1.084 | Unmatch | `frontend/src/app/chat-options.tsx` | 1.092, 1.093, 1.095 | confirm unmatch + clean exit | `frontend/e2e/phase14-safety-feedback-history.spec.ts` |
| 1.085 | Log out | `frontend/src/app/settings.tsx` | 1.092, 1.095 | clearUserLocalCache + cancel/confirm | `frontend/e2e/phase16-settings-account-controls.spec.ts` |
| 1.086 | Help center | `frontend/src/app/help-center.tsx` | 1.092, 1.093, 1.095 | inline eligibility support + FAQ + offline help | `frontend/e2e/phase17-help-recovery.spec.ts` |
| 1.087 | Support ticket | `frontend/src/app/support-ticket.tsx` | 1.092, 1.093, 1.094, 1.095 | Loading/Error/Empty + useSafeSubmission + useRecoverableDraft({userId}) | `frontend/e2e/phase18-shared-recovery.spec.ts` |
| 1.088 | Offline | `frontend/src/providers/NetworkProvider.tsx` | 1.093, 1.094 | draft retention + fresh GPS gate on reconnect | `frontend/e2e/phase17-help-recovery.spec.ts` |
| 1.089 | Service unavailable | `frontend/src/app/service-unavailable.tsx` | 1.093 | 5xx outage recovery + /api/v1/auth/ scoped inline retry | `frontend/e2e/phase17-help-recovery.spec.ts` |
| 1.090 | Update required | `frontend/src/app/update-required.tsx` | 1.092, 1.093, 1.094 | version check retry + app store link | `frontend/e2e/phase17-help-recovery.spec.ts` |
| 1.091 | Premium preview | `frontend/src/app/premium.tsx` | 1.092, 1.093, 1.095 | research preview opt-in (zero purchase) | `frontend/e2e/phase17-help-recovery.spec.ts` |
| 1.092 | Loading / pending | `frontend/src/components/recovery/LoadingState.tsx` | 1.092 | shared progress + cancel + useKeyedSafeSubmission | `frontend/__tests__/phase18SharedRecovery.test.tsx` |
| 1.093 | Error / offline | `frontend/src/components/recovery/ErrorState.tsx` | 1.093 | plain-English error + retry + recursive draft sanitize | `frontend/__tests__/phase18SharedRecovery.test.tsx` |
| 1.094 | Empty / denied | `frontend/src/components/recovery/EmptyState.tsx` | 1.094 | clear explanation + Settings/Retry/alt actions | `frontend/__tests__/phase18SharedRecovery.test.tsx` |
| 1.095 | Success / exit | `frontend/src/components/recovery/SuccessState.tsx` | 1.095 | confirmation + Undo + Done clean return | `frontend/__tests__/phase18SharedRecovery.test.tsx` |
