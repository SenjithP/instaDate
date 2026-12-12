# MeetNow Release 1 — Independent Gap Analysis (`02_GAP_ANALYSIS.md`)

**Document ID:** `02_GAP_ANALYSIS`  
**Phase:** Phase 0 — Task 0.3  
**Scope:** All 95 Release 1 User Stories (`1.001`–`1.095`) compared against `D:\instaDate\frontend\` and `D:\instaDate\backend\`.

---

## 1. Executive Summary & Reconciliation

| Classification | Phase 0 | Phase 0.1 | Phase 0.2 (Final) | Percentage |
|---|---:|---:|---:|---:|
| **ALIGNED** | 10 | 3 | **0** | 0.0% |
| **PARTIALLY_ALIGNED** | 30 | 36 | **39** | 41.1% |
| **DRIFTED** | 31 | 32 | **32** | 33.7% |
| **MISSING** | 24 | 24 | **24** | 25.3% |
| **UNVERIFIED** | 0 | 0 | **0** | 0.0% |
| **TOTAL** | **95** | **95** | **95** | **100.0%** |

> **Phase 0.2 Reclassification Summary (Remaining 3 `ALIGNED` Stories Reviewed):**
> - **`1.009` Basic details (`ALIGNED -> PARTIALLY_ALIGNED`):** [profileSetupSchema.ts](file:///D:/instaDate/frontend/src/schemas/profileSetupSchema.ts#L124-L142) enforces an unapproved mandatory `showGender` (`Yes`/`No`) selection and a `MAX_AGE_YEARS=100` cap, and routes `<18` to an inline error instead of `1.010`.
> - **`1.014` Live selfie (`ALIGNED -> PARTIALLY_ALIGNED`):** [useWebMediaPipeVerifier.web.ts](file:///D:/instaDate/frontend/src/components/verification/useWebMediaPipeVerifier.web.ts#L127-L138) silently bypasses liveness checks (`hasSingleFace: true, hasMatchingGesture: true, gestureConfidence: 0.65`) if MediaPipe CDN models fail to load; `PD-004` liveness criteria remain unapproved.
> - **`1.054` Fake call (`ALIGNED -> PARTIALLY_ALIGNED`):** Direct Date Mode fake call (`date-mode/[meetupId].tsx:313-321,367-395`) works, **but** the secondary check-in path (`QuickCheckInModal.tsx:69-77`) displays `"Your fake call / alert has been triggered."` **without actually opening any simulated call UI**.

> **Phase 0.1 Reclassification Summary (Evidence-Based Audit):**
> - **Kept `ALIGNED` (3):** `1.009` Basic details, `1.014` Live selfie, `1.054` Fake call *(runtime verification still `UNVERIFIED` until Phase 19)*.
> - **`ALIGNED -> PARTIALLY_ALIGNED` (6):** `1.029` (swallows swipe errors & omits R1 intentions), `1.037` (countdown timer on chats list & silent fetch failure), `1.068` (no working post-onboarding preview link), `1.071` (`profile-preview.tsx:29-31` redirects completed users to `/home`), `1.076` (missing Accessibility/Export/Help navigation), `1.081` (`discovery.service.ts:23-73` does not block paused users & toggle reverts silently).
> - **`ALIGNED -> DRIFTED` (1):** `1.051` (`location-share/[matchId].tsx:184-202` calls `updateLocationConsent(true)` every 5s, silently renewing the 60m expiry in `matches.service.ts:210`; displays placeholder `300 m`/`N` fallback and distance).
> - **Correction inside `PARTIALLY_ALIGNED` (`1.004`):** Removed false claim that change-contact controls were missing; `Change email` (`AuthSheetModal.tsx:686`) and `Change number` (`AuthSheetModal.tsx:762`) already exist. Only phone SMS channel verification remains missing.

### Priority Definitions
- **P0:** Safety, identity, privacy, eligibility, data integrity, or release-blocking issues.
- **P1:** Required Release 1 functionality that is missing or incorrect.
- **P2:** Non-blocking consistency, maintainability, and polish issues.
- **P3:** Future-release opportunities outside R1 scope.

---

## 2. Independent Verification of Prior Audit Items

Every item from the prior audit list was independently verified against the current repository:

| Audit Item | Verified Status | Exact Evidence (`file:line`) |
|---|---|---|
| Duplicate `discover` & `discovery` | **CONFIRMED** | `backend/src/routes/index.ts:33,39`; `modules/discover/` vs `modules/discovery/` |
| Duplicate `dates` & `meetups` | **CONFIRMED** | `backend/src/routes/index.ts:37,41`; `modules/dates/` vs `modules/meetups/`; `plan-date.tsx` vs `meet-now/[matchId].tsx` |
| Duplicate `safety` & `sos` | **CONFIRMED** | `backend/src/routes/index.ts:38,45`; `modules/safety/` vs `modules/sos/` |
| Separate trusted-contact & emergency-contact | **CONFIRMED** | `modules/emergencyContact/` vs `modules/safety/safety.models.ts` (`TrustedContact`) |
| Four mandatory profile photographs | **CONFIRMED** | `frontend/src/schemas/mediaPromptsSchema.ts:542-558` & `backend/src/modules/profile/profile.schemas.ts:488` (`.length(4)`) |
| Mandatory optional-profile prompts | **CONFIRMED** | `mediaPromptsSchema.ts:393-563` & `profile.schemas.ts:485-531` require `about_me`, `date_vibes`, `lets_chat_about` |
| Missing independent phone auth | **CONFIRMED** | `AuthSheetModal.tsx:693-767` only supports WhatsApp OTP; no SMS phone auth |
| Email OTP replacing email/password | **CONFIRMED** | `AuthSheetModal.tsx:629-691` uses email OTP only; `authApi.ts:130-151` & `auth.routes.ts:23-35` have unused email/password |
| Missing password recovery | **CONFIRMED** | No forgot/reset password in `auth.routes.ts` or `AuthSheetModal.tsx` |
| Missing community rules acceptance | **CONFIRMED** | No community rules screen or DB field in `user.model.ts` |
| Mock age assurance | **CONFIRMED** | `backend/src/modules/kyc/kyc.service.ts:24-40` (`DevMockKycProvider` unconditionally returns `VERIFIED`) |
| Missing verification review & appeal | **CONFIRMED** | `profile.service.ts:357-445` is synchronous pass/fail only; no appeal model/UI |
| Onboarding completion without prerequisite enforcement | **PARTIALLY CONFIRMED** | `TabsLayout` & `profile.service.ts` enforce `onboardingStep`, but `kyc` & `communityRules` are bypassed |
| Mandatory emergency contact before discovery | **CONFIRMED** | `HomeControlCentreScreen.tsx:97-113` & `discovery.service.ts:33-43` block Start Discovery without emergency contact |
| Discovery radius > 3 km | **CONFIRMED** | `FiltersModal.tsx:28` & `user.model.ts:104` allow up to `100 km` |
| Inconsistent 200–500 m Radar behavior | **CONFIRMED** | `radar.service.ts:16` has `MIN_RADAR_METERS = 0` override (comments say 200–500 m); `ProximityRadarScreen.tsx:52-63` clamps 200–500 m |
| Missing location freshness enforcement | **PARTIALLY CONFIRMED** | `radar.service.ts:18` enforces `LOCATION_FRESHNESS_MS = 3 * 60_000`, but `offline` stale-location guard & `Location unavailable` screen are missing |
| Missing dating intention selection | **CONFIRMED** | `AboutMeStepGoal.tsx` has 6 relationship goals; missing R1 `1.024`/`1.025` intentions |
| Missing availability selection | **CONFIRMED** | `HomeControlCentreScreen.tsx:33-38` has vibe pills only; missing `Now`/`15`/`30`/`60 min` |
| 30-min pending-interest timer vs 15 min | **CONFIRMED** | `interests.service.ts:17` sets `INTEREST_TTL_MS = 30 * 60 * 1000` (30 min) instead of 15 min |
| Unrequested first-message timeout | **CONFIRMED** | `interests.service.ts:18` (`FIRST_MESSAGE_TTL_MS = 15 * 60 * 1000`), `MatchModal.tsx:50` (30 min), `proximityJobs.ts:48-57` |
| Automatic match expiration | **CONFIRMED** | `proximityJobs.ts:48-57` (`runMatchFirstMessageExpirySweep` emits `FIRST_MESSAGE_TIMEOUT`) |
| Premium-gated Likes | **CONFIRMED** | `premium.service.ts:23-72` blurs Likes for non-premium; `LikesScreen` hidden via `href: null` |
| Premium subscription & boost | **CONFIRMED** | `app/premium.tsx` & `modules/premium/` implement paid `1m`/`3m`/`6m` & 30-min boost |
| Premature date confirmation | **CONFIRMED** | `dates.service.ts` vs `meetups.service.ts`; `meetups` auto-activates Date Mode on second venue confirmation |
| Fabricated venue availability | **CONFIRMED** | `dates.service.ts:44-80` & `meetups.service.ts:41-100` return hardcoded fallback venues |
| Automatic Date Mode activation | **CONFIRMED** | `meet-now/[matchId].tsx:80-99,141-145` & `meetups.service.ts:210-225` auto-activate `DATE_MODE_ACTIVE` |
| Missing arrival status workflow | **CONFIRMED** | No `En route` / `arrived` / `cancel` model or UI (`1.049`) |
| Repeated renewal of location-sharing consent | **PARTIALLY CONFIRMED** | `location-share/[matchId].tsx:184-202` polls GPS/consent every 5s; `proximityJobs.ts:59-68` expires at 60m |
| Automatic recording of positive safety check-ins | **CONFIRMED** | `proximityJobs.ts:81-85` records `meetup.lastCheckinStatus ?? 'ALL_GOOD'` when snoozing due check-ins! |
| False SOS delivery confirmations | **CONFIRMED** | `sos.service.ts:34-68` `DevLogAlertDispatcher` only logs warnings and returns `ACTIVE` |
| Incorrect fallback emergency coordinates | **CONFIRMED** | `date-mode/[meetupId].tsx:96-97` & `meetups.service.ts:166-167` fall back to `{ lat: 12.9716, lng: 77.5946 }` |
| Safety links accessible after cancellation | **PARTIALLY CONFIRMED** | `/sos/live/:token` checks `CANCELLED`, but `safety/share-date` (`safety.service.ts:59-105`) has no revoke |
| Reporting and blocking coupled | **CONFIRMED** | `report-block.tsx` & `safety.service.ts:146-196` (`blockUser` defaults `true`) |
| Missing moderation & appeal workflows | **CONFIRMED** | No report status (`1.064`) or moderation appeal (`1.065`) |
| Missing date history | **CONFIRMED** | No date history screen or endpoint (`1.067`) |
| Missing post-onboarding media management | **CONFIRMED** | `edit-profile.tsx` only edits prompts; no photo add/reorder/delete (`1.070`) |
| Missing accessibility settings | **CONFIRMED** | No reduced motion, text size, contrast, or haptics settings (`1.079`) |
| Missing data export | **CONFIRMED** | No data export endpoint or UI (`1.082`) |
| Missing support-ticket workflows | **CONFIRMED** | No Help Center (`1.086`) or Support Ticket (`1.087`) |
| Missing shared recovery states | **CONFIRMED** | No standardized `1.088`–`1.095` recovery components |

---

## 3. Story-by-Story Discrepancy Register (All 95 Stories)

*(P = Phase, Pri = Priority. ALIGNED stories are listed with their verified files; DRIFTED/PARTIAL/MISSING stories detail exact gaps.)*

### Workflow 1: Account access (1.001–1.004)
- **1.001 Welcome (`PARTIALLY_ALIGNED`, P1, Phase 2):** `WelcomeScreen.tsx:423-449`, `AuthSheetModal.tsx:31`. Has Google, Email, WhatsApp; missing independent Phone SMS option. Remediation: Add Phone SMS option to `AuthSheetModal` & `WelcomeScreen`.
- **1.002 Email sign-in (`DRIFTED`, P1, Phase 2):** `AuthSheetModal.tsx:629-691` implements Email OTP instead of Email+Password; `authApi.ts:130-151` & `auth.routes.ts:23-35` implement `/email/register` and `/email/login` unused by UI; missing `forgot password` link. Remediation: Wire Email+Password UI in `AuthSheetModal` and link to `1.005`.
- **1.003 Phone sign-in (`DRIFTED`, P1, Phase 2):** `AuthSheetModal.tsx:693-767` only supports WhatsApp OTP; missing SMS channel selector (`OTP channel`) and phone SMS backend (`PD-001`).
- **1.004 Code verification (`PARTIALLY_ALIGNED`, P1, Phase 2):** `AuthSheetModal.tsx:458-519,664-689,737-765` implements 6-digit OTP, 30s resend, `Change email` (`L686`), and `Change number` (`L762`). Remaining gap: phone SMS channel verification (`PD-001`).

### Workflow 2: Account recovery (1.005–1.008)
- **1.005 Forgot password (`MISSING`, P1, Phase 2):** No UI or backend endpoint. Add `POST /api/v1/auth/password/forgot` + screen.
- **1.006 Reset password (`MISSING`, P1, Phase 2):** No UI or backend endpoint. Add `POST /api/v1/auth/password/reset` + screen.
- **1.007 Session expired (`PARTIALLY_ALIGNED`, P1, Phase 2):** `apiClient.ts:31-70` refreshes or clears tokens silently; add Session Expired modal/screen preserving safe draft.
- **1.008 Device sessions (`MISSING`, P2, Phase 2):** `RefreshSession` model exists (`refreshSession.model.ts:3-51`), but no `GET/DELETE /api/v1/auth/sessions` or UI.

### Workflow 3: Eligibility (1.009–1.012)
- **1.009 Basic details (`ALIGNED`, P1, Phase 3):** `ProfileSetupScreen.tsx`, `profileSetupSchema.ts:85-150`, `profile.service.ts:145-189`.
- **1.010 Age restriction (`DRIFTED`, P0, Phase 3):** `profile.schemas.ts:209-223` rejects `<18` with generic validation error; missing dedicated `Age restriction` block screen (`1.010`) with support escalation (`1.087`) and persisted underage lock.
- **1.011 Community rules (`MISSING`, P0, Phase 3):** No screen, API, or `communityRulesAcceptedAt` field in `user.model.ts`.
- **1.012 Photo upload (`DRIFTED`, P1, Phase 3):** `MediaPromptsScreen.tsx`, `mediaPromptsSchema.ts:542-558`, `profile.schemas.ts:488`, and `user.repository.ts:716` enforce **4** mandatory photos instead of **1 minimum (up to 4)**.

### Workflow 4: Verification (1.013–1.016)
- **1.013 Camera permission (`PARTIALLY_ALIGNED`, P1, Phase 4):** `PermissionsScreen.tsx` & `LiveCameraViewfinder.tsx` handle camera permission, but `PermissionsScreen` is post-verification instead of pre-selfie (`1.013` before `1.014`).
- **1.014 Live selfie (`ALIGNED`, P0, Phase 4):** `PhotoVerificationScreen.tsx`, `LiveCameraViewfinder.tsx`, `profile.service.ts:308-445`, `faceVerification.service.ts`.
- **1.015 Age assurance (`DRIFTED`, P0, Phase 4):** `kyc.service.ts:24-40` uses `DevMockKycProvider` returning `VERIFIED` unconditionally and is not enforced in onboarding (`PD-002`).
- **1.016 Review status (`MISSING`, P0, Phase 4):** Synchronous verification only; no `PENDING` / `APPROVED` / `REJECTED` review status screen or persistence.

### Workflow 5: Verification recovery (1.017–1.019)
- **1.017 Verification failed (`PARTIALLY_ALIGNED`, P1, Phase 4):** `PhotoVerificationScreen.tsx` supports retry; lacks alternate approved method (`PD-003`).
- **1.018 Appeal verification (`MISSING`, P1, Phase 4):** No appeal UI, endpoint, or `VerificationAppeal` entity.
- **1.019 Verified (`PARTIALLY_ALIGNED`, P1, Phase 4):** `ProfilePreviewScreen.tsx` shows Verified badge; lacks explicit `"no safety guarantee"` notice screen.

### Workflow 6: Home and location (1.020–1.023)
- **1.020 Live home (`PARTIALLY_ALIGNED`, P0, Phase 5):** `HomeControlCentreScreen.tsx:97-113` & `discovery.service.ts:33-43` block Go Live without an emergency contact (violates R1 "trusted contact is optional").
- **1.021 Location permission (`PARTIALLY_ALIGNED`, P1, Phase 5):** `PermissionsScreen.tsx` handles OS prompt during onboarding, not as a live-home/explore gate with settings recovery.
- **1.022 Location unavailable (`MISSING`, P0, Phase 5):** No dedicated screen blocking discovery when GPS is unavailable while preserving `existing chats`.
- **1.023 Explore (`DRIFTED`, P0, Phase 5):** `DiscoverScreen.tsx` is unmounted from `src/app/` and uses `maxDistanceKm` up to 100 km (`discover.schemas.ts:4`) instead of `<= 3 km` without broadcasting live status.

### Workflow 7: Intent and availability (1.024–1.027)
- **1.024 Intentions (`DRIFTED`, P1, Phase 6):** `AboutMeStepGoal.tsx` & `user.model.ts:184-191` use 6 relationship goals instead of `Instant`, `casual`, `chemistry`, `FWB`, `situationship`, `friendship`.
- **1.025 More intentions (`MISSING`, P1, Phase 6):** Missing `Adventure`, `companionship`, `romance`, `serious`, `marriage`, `open`.
- **1.026 Relationship preferences (`MISSING`, P1, Phase 6):** Missing `Relationship structure` & `reciprocal preferences` (`PD-007`).
- **1.027 Availability (`DRIFTED`, P1, Phase 6):** `HomeControlCentreScreen.tsx:33-38` has 4 vibe pills only; missing `Now`, `15`, `30`, `60 minutes` availability window.

### Workflow 8: Discovery (1.028–1.031)
- **1.028 Live radar (`DRIFTED`, P0, Phase 7):** `radar.service.ts:16-18` has temporary `MIN_RADAR_METERS = 0` & `MAX_RADAR_METERS = 500`, and `ProximityRadarScreen.tsx:305-354` is hardcoded to 200–500 m rings instead of supporting up to 3,000 m.
- **1.029 Nearby profile (`PARTIALLY_ALIGNED`, P1, Phase 7):** `NearbyProfileModal.tsx:101-115` displays photo & shared interests with swipe/like/pass, but omits R1 dating-intention options (`1.024`/`1.025`) and swallows swipe errors silently (`.catch(() => {})`).
- **1.030 Filters (`DRIFTED`, P0, Phase 7):** `FiltersModal.tsx:28` & `user.model.ts:104` allow `5–100 km` instead of strictly `<= 3 km`.
- **1.031 No nearby people (`PARTIALLY_ALIGNED`, P1, Phase 7):** `ProximityRadarScreen.tsx:457-477` has notify-me & area count; missing `Adjust filters`, `local future plans`, `existing chats` actions.

### Workflow 9: Discovery controls (1.032–1.035)
- **1.032 Live session ended (`PARTIALLY_ALIGNED`, P1, Phase 7):** `DiscoveryContext.tsx:158-179` clears session on expiry; no dedicated ended screen with `Restart` / `remain offline`.
- **1.033 Likes (`DRIFTED`, P0, Phase 8):** `LikesScreen.tsx` is hidden (`href: null` in `(tabs)/_layout.tsx:112-117`) and `premium.service.ts:23-72` gates Likes behind `isPremium`.
- **1.034 Interest sent (`DRIFTED`, P0, Phase 8):** `interests.service.ts:17` uses **30 min** (`30 * 60 * 1000`) instead of **15 min**, and lacks `withdraw` endpoint/UI.
- **1.035 Interest expired (`MISSING`, P1, Phase 8):** `proximityJobs.ts:33-46` emits `interest_expired`, no UI screen `1.035`.

### Workflow 10: Chat (1.036–1.039)
- **1.036 Mutual match (`DRIFTED`, P1, Phase 9):** `ProximityMatchModal.tsx:67` & `MatchModal.tsx:50` show unrequested 15-min / 30-min first-message countdowns.
- **1.037 Chats list (`PARTIALLY_ALIGNED`, P1, Phase 9):** `ChatsListScreen.tsx:24-28,42-52,177-183` lists matches and unread counts, but shows unrequested `formatShortTimer(conv.remainingSeconds)` countdowns, lacks a dedicated planned-dates view/filter, and swallows fetch errors silently.
- **1.038 Conversation (`DRIFTED`, P0, Phase 9):** `proximityJobs.ts:48-57` & `app/chat/[matchId].tsx:129` auto-expire unmessaged matches (`FIRST_MESSAGE_TIMEOUT`), violating R1 persistent connections.
- **1.039 Chat options (`PARTIALLY_ALIGNED`, P2, Phase 9):** `app/chat/[matchId].tsx` has Unmatch & Report/Block, missing `Mute`.

### Workflow 11: Planning (1.040–1.043)
- **1.040 Meet now or later (`PARTIALLY_ALIGNED`, P1, Phase 10):** Split between `plan-date.tsx` and `meet-now/[matchId].tsx`; missing budget & unified time/activity selector.
- **1.041 Venue options (`DRIFTED`, P0, Phase 10):** `dates.service.ts:44-80` & `meetups.service.ts:41-100` fabricate hardcoded fallback venues; missing real hours/accessibility/provider status.
- **1.042 Date proposal (`DRIFTED`, P1, Phase 10):** Split between `dates` and `meetups`; `meetups` skips explicit proposal review.
- **1.043 Incoming invite (`PARTIALLY_ALIGNED`, P1, Phase 10):** `dates.service.ts:119-197` handles `ACCEPT`/`DECLINE`/`RESCHEDULE`, no dedicated incoming-invite UI.

### Workflow 12: Planning branches (1.044–1.047)
- **1.044 Counterproposal (`PARTIALLY_ALIGNED`, P1, Phase 10):** `dates.service.ts` supports `RESCHEDULE` time only, no venue/budget revision UI.
- **1.045 Plan declined or expired (`MISSING`, P1, Phase 10):** No dedicated recovery screen.
- **1.046 Confirmed date (`PARTIALLY_ALIGNED`, P1, Phase 10):** `date-confirmed.tsx` exists for `dates`; `meet-now` jumps straight to `date-mode`.
- **1.047 Upcoming dates (`MISSING`, P1, Phase 10):** No upcoming dates list screen/endpoint.

### Workflow 13: Arrival (1.048–1.051)
- **1.048 Directions (`PARTIALLY_ALIGNED`, P2, Phase 11):** `meet-now/[matchId].tsx:256-274` has "Open in Maps", lacks `leave time` & route summary.
- **1.049 Arrival status (`MISSING`, P1, Phase 11):** No `En route` / `arrived` / `cancel` state or UI.
- **1.050 Compass consent (`DRIFTED`, P0, Phase 11):** `location-share/[matchId].tsx:184-202` polls every 5s; `proximityJobs.ts:59-68` hard-expires at 60m without configurable consent rules.
- **1.051 Compass active (`DRIFTED`, P0, Phase 11):** `location-share/[matchId].tsx:184-202,294-300` & `matches.service.ts:203-217`. Every 5s the client calls `POST updateLocationConsent(matchId, true)`, which silently resets `shareExpiresAt` to +60m. UI also displays distance alongside direction and falls back to placeholder `300 m` / `N` values when unavailable.

### Workflow 14: Date Mode (1.052–1.055)
- **1.052 Date Mode (`DRIFTED`, P0, Phase 13):** `meetups.service.ts:210-225` & `meet-now/[matchId].tsx:80-99` auto-activate `DATE_MODE_ACTIVE` on venue confirmation instead of explicit `Start date`.
- **1.053 20-minute check-in (`DRIFTED`, P0, Phase 13):** `proximityJobs.ts:81-85` auto-records `ALL_GOOD` when snoozing unanswered check-ins!
- **1.054 Fake call (`ALIGNED`, P1, Phase 13):** `date-mode/[meetupId].tsx:313-321, 367-395`.
- **1.055 End date (`PARTIALLY_ALIGNED`, P1, Phase 13):** `date-mode/[meetupId].tsx:197-214,398-437` hardcodes `reachedHomeSafely: true` instead of explicit confirmation/leave choice.

### Workflow 15: Safety (1.056–1.059)
- **1.056 Safety center (`DRIFTED`, P0, Phase 12):** Split between `safety-center.tsx` (`/api/v1/safety/*`) and `EmergencyContactModal` (`/api/v1/emergency-contact`).
- **1.057 Trusted contacts (`DRIFTED`, P0, Phase 12):** Split models (`EmergencyContact` with consent vs `TrustedContact` max 3 without consent); no edit UI in `safety-center.tsx`.
- **1.058 Share date plan (`PARTIALLY_ALIGNED`, P1, Phase 12):** `date-confirmed.tsx:41-45` calls `/safety/share-date` (24h cache), lacks contact selection, configurable expiry, and revoke.
- **1.059 SOS (`DRIFTED`, P0, Phase 12):** `date-mode/[meetupId].tsx:39,96-97` has 2.5s hold, but falls back to hardcoded Bengaluru `{ lat: 12.9716, lng: 77.5946 }` and `tel:112`.

### Workflow 16: Safety recovery (1.060–1.063)
- **1.060 SOS status (`DRIFTED`, P0, Phase 12):** `sos.service.ts:34-68` `DevLogAlertDispatcher` only logs and returns `ACTIVE` without real delivery confirmation.
- **1.061 Live safety link (`DRIFTED`, P0, Phase 12):** `/sos/live/:token` checks `CANCELLED`, but `safety/share-date` lacks revoke and `sos.service.ts` hardcodes `tel:112`.
- **1.062 Report (`DRIFTED`, P0, Phase 14):** `report-block.tsx` & `safety.service.ts:146-196` couple report with block (`blockUser: true`) and lack post-unmatch reporting.
- **1.063 Block confirmation (`DRIFTED`, P0, Phase 14):** Coupled with report; no standalone block confirmation with optional report.

### Workflow 17: Moderation and feedback (1.064–1.067)
- **1.064 Report status (`MISSING`, P1, Phase 14):** No report status tracking UI or endpoint.
- **1.065 Appeal moderation (`MISSING`, P1, Phase 14):** No moderation appeal UI, endpoint, or model.
- **1.066 Private date feedback (`PARTIALLY_ALIGNED`, P2, Phase 14):** `DateFeedbackModal.tsx` exists; not wired cleanly to End Date / Date History with skip option.
- **1.067 Date history (`MISSING`, P1, Phase 14):** No date history screen or endpoint.

### Workflow 18: Profile (1.068–1.071)
- **1.068 Me (`PARTIALLY_ALIGNED`, P2, Phase 15):** `ProfileSettingsScreen.tsx:145-182` links to Edit Profile & Safety Center, but lacks a working post-onboarding Profile Preview link (`profile-preview.tsx:29-31` redirects completed users to `/home`).
- **1.069 Edit essentials (`MISSING`, P1, Phase 15):** `edit-profile.tsx` only edits prompts, not Name/photo/gender/preferences.
- **1.070 Media manager (`DRIFTED`, P1, Phase 15):** `ProfileSettingsScreen.tsx:152` says `"Photos and prompts"`, but `edit-profile.tsx` has no photo add/reorder/delete.
- **1.071 Profile preview (`PARTIALLY_ALIGNED`, P2, Phase 15):** `ProfilePreviewScreen.tsx` & `app/profile-preview.tsx:29-44`. Route redirects `ONBOARDING_COMPLETED` users back to `/home` and routes `onLooksGood` to `/permissions`; lacks post-onboarding `Edit` and `Done` return flow.

### Workflow 19: Optional profile (1.072–1.075)
- **1.072 About Me (`DRIFTED`, P1, Phase 15):** `AboutMeFlowModal.tsx` exists, forced mandatory in `mediaPromptsSchema.ts:393-438`.
- **1.073 Date Vibes (`DRIFTED`, P1, Phase 15):** `DateVibesFlowModal.tsx` exists, forced mandatory in `mediaPromptsSchema.ts:440-489`.
- **1.074 Lets Chat (`DRIFTED`, P1, Phase 15):** `LetsChatFlowModal.tsx` exists, forced mandatory in `mediaPromptsSchema.ts:491-539`.
- **1.075 Personal details (`PARTIALLY_ALIGNED`, P2, Phase 15):** Embedded in `AboutMeFlowModal` rather than dedicated optional screen.

### Workflow 20: Settings (1.076–1.079)
- **1.076 Settings (`PARTIALLY_ALIGNED`, P2, Phase 16):** `ProfileSettingsScreen.tsx:145-250`, `settings.routes.ts`. Missing Accessibility settings entry, dedicated Privacy/Notifications/Account navigation, Export Data, and Help links.
- **1.077 Privacy (`PARTIALLY_ALIGNED`, P1, Phase 16):** Has `incognito`/`hideDistance`/`hideAge`; missing `Visibility` & `last active`.
- **1.078 Notifications (`PARTIALLY_ALIGNED`, P1, Phase 16):** Has `matches`/`invites`/`messages`; missing `promotions` & `quiet hours`.
- **1.079 Accessibility (`MISSING`, P1, Phase 16):** No reduced motion, text size, contrast, or haptics settings.

### Workflow 21: Account controls (1.080–1.083)
- **1.080 Blocked list (`PARTIALLY_ALIGNED`, P1, Phase 16):** `safety-center.tsx` lists & unblocks without confirmation dialog.
- **1.081 Pause account (`PARTIALLY_ALIGNED`, P1, Phase 16):** `ProfileSettingsScreen.tsx:73-80` & `settings.service.ts:69-72` persist `isPaused` and hide from `findDiscoverCandidates`, but `discovery.service.ts:23-73` does NOT reject paused users on `start()`, does NOT stop active `DiscoverySession` when pausing, and UI reverts silently on error.
- **1.082 Export data (`MISSING`, P1, Phase 16):** No data export UI, endpoint, or identity confirmation.
- **1.083 Delete account (`PARTIALLY_ALIGNED`, P0, Phase 16):** `settings.service.ts:86-116` deletes account without retention explanation, identity re-confirmation, or persisting `exitReason`.

### Workflow 22: Exit and support (1.084–1.087)
- **1.084 Unmatch (`PARTIALLY_ALIGNED`, P1, Phase 14):** `app/chat/[matchId].tsx:238` unmatches without optional reason or post-unmatch report link.
- **1.085 Log out (`PARTIALLY_ALIGNED`, P2, Phase 16):** `ProfileSettingsScreen.tsx` logs out without confirmation modal.
- **1.086 Help center (`MISSING`, P1, Phase 17):** No FAQ / contact support / safety help screen.
- **1.087 Support ticket (`MISSING`, P1, Phase 17):** No support ticket UI, endpoint, or model.

### Workflow 23: Recovery and service (1.088–1.091)
- **1.088 Offline (`MISSING`, P0, Phase 17):** No global offline banner/screen preserving drafts and blocking stale-location discovery.
- **1.089 Service unavailable (`MISSING`, P1, Phase 17):** No 5xx outage recovery screen.
- **1.090 Update required (`MISSING`, P1, Phase 17):** No forced-update version gate.
- **1.091 Premium preview (`DRIFTED`, P1, Phase 17):** `app/premium.tsx` & `modules/premium/` implement paid subscriptions & boosts instead of R1 no-purchase preview.

### Workflow 24: Shared recovery states (1.092–1.095)
- **1.092 Loading / pending (`PARTIALLY_ALIGNED`, P2, Phase 18):** Ad-hoc spinners; no standardized idempotent/cancelable wrapper.
- **1.093 Error / offline (`PARTIALLY_ALIGNED`, P1, Phase 18):** Ad-hoc alerts/toasts; no standardized draft-preserving retry component.
- **1.094 Empty / denied (`PARTIALLY_ALIGNED`, P2, Phase 18):** Partial empty states; inconsistent permission-denied recovery.
- **1.095 Success / exit (`PARTIALLY_ALIGNED`, P2, Phase 18):** Ad-hoc feedback; no standardized undo-where-possible pattern.
