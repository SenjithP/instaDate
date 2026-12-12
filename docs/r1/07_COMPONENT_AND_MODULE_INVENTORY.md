# MeetNow Release 1 — Component & Module Inventory (`07_COMPONENT_AND_MODULE_INVENTORY.md`)

**Document ID:** `07_COMPONENT_AND_MODULE_INVENTORY`  
**Phase:** Phase 0.1 — Task 0.1.6 (Expanded File-Level Inventory)  
**Complete File-Level CSV:** [07_FILE_LEVEL_INVENTORY.csv](./07_FILE_LEVEL_INVENTORY.csv) (**226** source & test files accounted for)

### File-Level Inventory Totals
| Classification | Count |
|---|---:|
| `KEEP_AS_IS` | 39 |
| `REUSE_WITH_CHANGES` | 136 |
| `REFACTOR` | 15 |
| `CONSOLIDATE` | 29 |
| `REPLACE` | 3 |
| `RETIRE_FROM_R1` | 4 |
| **TOTAL EXISTING SOURCE & TEST FILES** | **226** |

> **Excluded files:** `node_modules/`, `.expo/`, `dist/`, `build/`, `.gradle/`, `android/` generated native scaffolding, image/font assets, and `.env`/credential files.
> **Unreachable / Hidden Routes Verified:** `frontend/src/screens/DiscoverScreen.tsx` (no route in `src/app/`), `frontend/src/app/(tabs)/likes.tsx` (`href: null` in tabs layout), `frontend/src/app/profile-preview.tsx` (redirects `ONBOARDING_COMPLETED` users back to `/home`).
> **Proposed New Files (`NEW_IMPLEMENTATION_REQUIRED`):** Forgot/Reset Password screens & routes (`1.005`–`1.006`), Device Sessions (`1.008`), Age Restriction (`1.010`), Community Rules (`1.011`), Review Status & Appeal Verification (`1.016`, `1.018`), Location Unavailable (`1.022`), More Intentions & Relationship Prefs (`1.025`–`1.026`), Interest Expired (`1.035`), Plan Declined/Expired & Upcoming Dates (`1.045`, `1.047`), Arrival Status (`1.049`), Report Status & Appeal Moderation (`1.064`–`1.065`), Date History (`1.067`), Accessibility Settings (`1.079`), Data Export (`1.082`), Help Center & Support Ticket (`1.086`–`1.087`), Offline/Service Unavailable/Update Required (`1.088`–`1.090`).

---

## 1. Frontend Inventory (`D:\instaDate\frontend\src\`)

| File Path | Existing Responsibility | Related Stories | Classification | Reason / Proposed Action | Phase | Risk |
|---|---|---|---|---|---|---|
| `screens/WelcomeScreen.tsx` | Auth provider selection | `1.001` | `REUSE_WITH_CHANGES` | Add independent Phone SMS option alongside Google/Email/WhatsApp | 2 | Low |
| `components/AuthSheetModal.tsx` | Auth modal (Email OTP, WhatsApp OTP, Google) | `1.001`–`1.006` | `REFACTOR` | Switch Email to Email+Password + Forgot Password; add Phone SMS channel selector & `change contact` | 2 | Med |
| `context/AuthContext.tsx` | Token/session/onboarding state | `1.001`–`1.019`, `1.085` | `REUSE_WITH_CHANGES` | Add `communityRulesAccepted`, `isAgeAssured`, `verificationStatus`, session-expired draft preservation | 2–4 | High |
| `screens/ProfileSetupScreen.tsx` | Basic details (`Name`, `DOB`, `gender`, `interestedIn`) | `1.009`–`1.010` | `REUSE_WITH_CHANGES` | Route `<18` to dedicated `1.010` Age Restriction screen | 3 | Med |
| `screens/MediaPromptsScreen.tsx` | 4 photos + 3 mandatory prompt groups | `1.012`, `1.072`–`1.074` | `REFACTOR` | Enforce **1 photo minimum** (up to 4) and make all 3 prompt groups **optional/skippable** | 3, 15 | Med |
| `screens/PhotoVerificationScreen.tsx` | Live gesture selfie challenge | `1.014`, `1.016`–`1.018` | `REUSE_WITH_CHANGES` | Wire `1.013` camera permission before selfie, `1.015` age assurance, `1.016` status, `1.018` appeal | 4 | Med |
| `screens/ProfilePreviewScreen.tsx` | Profile preview + Verified badge | `1.019`, `1.071` | `REUSE_WITH_CHANGES` | Add explicit `"no safety guarantee"` explanation (`1.019`) | 4, 15 | Low |
| `screens/PermissionsScreen.tsx` | OS location, notifications, camera permissions | `1.013`, `1.021`, `1.022` | `REFACTOR` | Move camera perm to `1.013` pre-selfie; split location perm/unavailable (`1.021`–`1.022`) | 4, 5 | Med |
| `screens/HomeControlCentreScreen.tsx` | Live home hub, 90m timer, vibe pills | `1.020`, `1.027`, `1.032` | `REUSE_WITH_CHANGES` | Remove mandatory emergency-contact gate; add `1.024`–`1.027` intent/availability & `1.023` Explore entry | 5, 6 | Med |
| `screens/ProximityRadarScreen.tsx` | 200–500 m radar & list + NearbyProfileModal | `1.028`–`1.035` | `REFACTOR` | Expand radar/list up to **3 km**, add Filters (`1.030`), 15m interest sent (`1.034`), ended (`1.032`) | 7, 8 | High |
| `screens/DiscoverScreen.tsx` | Unmounted swipe card feed (`5–100 km`) | `1.023`, `1.030` | `CONSOLIDATE` | Merge non-broadcasting Explore (`1.023`) into `discovery`/`radar` with strict `<= 3 km` cap | 5, 7 | Med |
| `screens/LikesScreen.tsx` | Hidden tab (`href: null`), premium-blurred Likes | `1.033` | `REUSE_WITH_CHANGES` | Unhide tab/entry, remove premium blur gate, enforce mutual eligibility & `<= 3 km` | 8 | Med |
| `screens/ChatsListScreen.tsx` | Matches & conversations list | `1.037` | `KEEP_AS_IS` | Aligned; add planned-dates badge/section | 9 | Low |
| `app/chat/[matchId].tsx` | Chat conversation, icebreakers, safety banner | `1.038`, `1.039`, `1.084` | `REUSE_WITH_CHANGES` | Remove 15m/30m match-expiry alert; add `Mute` (`1.039`) & post-unmatch report (`1.084`) | 9, 14 | Med |
| `app/plan-date.tsx` & `app/date-confirmed.tsx` | Legacy date invite & confirmed screen | `1.040`–`1.047` | `CONSOLIDATE` | Unify with `meet-now/[matchId].tsx` into R1 Planning + Branches (`1.040`–`1.047`) | 10 | High |
| `app/meet-now/[matchId].tsx` | Venue suggest & mutual confirm -> Date Mode | `1.040`–`1.048`, `1.052` | `REFACTOR` | Remove auto-Date-Mode activation; add proposal/counter/arrival (`1.042`–`1.049`) | 10–13 | High |
| `app/location-share/[matchId].tsx` | Mutual compass consent & direction view | `1.050`, `1.051` | `REUSE_WITH_CHANGES` | Keep direction-only UI; align consent expiry/renewal rules (`PD-011`) | 11 | Med |
| `app/date-mode/[meetupId].tsx` | Active Date Mode, 20m check-in, 2.5s SOS, Fake call | `1.052`–`1.055`, `1.059`, `1.060` | `REUSE_WITH_CHANGES` | Remove hardcoded `{12.9716,77.5946}` SOS fallback; honest SOS status; explicit End Date confirmation | 12, 13 | High |
| `app/safety-center.tsx` | Trusted contacts (max 3), blocked list, SOS | `1.056`–`1.061`, `1.080` | `REFACTOR` | Unify with `EmergencyContactModal`; add contact edit/consent, share-date revoke, unblock confirm | 12, 16 | High |
| `app/report-block.tsx` | Coupled report + block form | `1.062`, `1.063` | `REFACTOR` | Decouple Report (`1.062`) and Block (`1.063`); support post-unmatch reporting | 14 | Med |
| `screens/ProfileSettingsScreen.tsx` | Me hub + Settings + Pause + Delete | `1.068`, `1.076`–`1.085` | `REUSE_WITH_CHANGES` | Add Accessibility (`1.079`), Export (`1.082`), Help (`1.086`), Device Sessions (`1.008`), confirm modals | 15–17 | Med |
| `app/edit-profile.tsx` | Edits 3 prompt groups only | `1.069`–`1.075` | `REUSE_WITH_CHANGES` | Add Edit Essentials (`1.069`) and Media Manager (`1.070`, 1–4 photos) | 15 | Med |
| `app/premium.tsx` | Paid subscriptions (`1m`/`3m`/`6m`) & Boost | `1.091` | `REPLACE` | Replace with R1 `Premium preview` (`1.091`: optional research, no purchase, core free) | 17 | Low |
| `context/DiscoveryContext.tsx` | Discovery timer, background GPS, socket notifications | `1.028`, `1.032` | `REUSE_WITH_CHANGES` | Remove mandatory emergency-contact assumption; align 15m interest & offline no-stale-location | 5–8 | High |
| `services/datingApi.ts` | Legacy REST client (`/discover`, `/dates`, `/safety`, `/premium`) | `1.023`, `1.033`, `1.037`–`1.047` | `CONSOLIDATE` | Consolidate overlapping endpoints with `proximityApi.ts` after Phase 1 backend unification | 1, 10 | Med |
| `services/proximityApi.ts` | Proximity REST client (`/discovery`, `/nearby`, `/interest`, `/meetup`, `/sos`) | `1.020`–`1.061` | `REUSE_WITH_CHANGES` | Add withdraw interest, arrival status, explicit Date Mode start, unified safety/report endpoints | 1, 7–13 | Med |
| `theme/tokens.ts` & `components/ui/*` | Lavender/purple design system & UI primitives | All | `KEEP_AS_IS` | Preserve visual identity across all R1 screens | All | Low |

---

## 2. Backend Inventory (`D:\instaDate\backend\src\`)

| Module / File | Existing Responsibility | Related Stories | Classification | Reason / Proposed Action | Phase | Risk |
|---|---|---|---|---|---|---|
| `modules/auth/` | Email/Google/WhatsApp auth, JWT, RefreshSession | `1.001`–`1.008` | `REUSE_WITH_CHANGES` | Add Phone SMS OTP (`PD-001`), Forgot/Reset password (`1.005`–`1.006`), Device sessions (`1.008`) | 2 | High |
| `modules/users/` | `User` model & repository | All | `REUSE_WITH_CHANGES` | Add community rules, age assurance, intentions, availability, accessibility, `1..4` photo rule | 1, 3 | High |
| `modules/profile/` | Onboarding, Cloudinary media, selfie verification | `1.009`–`1.019`, `1.069`–`1.075` | `REUSE_WITH_CHANGES` | Min 1 photo, optional prompts, community rules endpoint, media manager, essentials edit | 3, 4, 15 | High |
| `modules/kyc/` | `DevMockKycProvider` returning `VERIFIED` | `1.015`–`1.018` | `REPLACE` | Replace mock with approved age assurance (`PD-002`) + review status & appeal (`1.016`–`1.018`) | 4 | High |
| `modules/discover/` | Legacy swipe feed (`1–100 km`, 20 likes/day) | `1.023`, `1.030` | `CONSOLIDATE` | Merge Explore (`1.023`) into `discovery`/`radar` with strict `<= 3 km`; retire >3 km swipe | 1, 7 | High |
| `modules/discovery/` | 90-min Live session & area notify | `1.020`, `1.027`, `1.028`, `1.032` | `REUSE_WITH_CHANGES` | Remove emergency-contact prerequisite; add availability window & intentions | 1, 5, 6 | Med |
| `modules/radar/` | Geohash + 25–40 m fuzzed nearby lookup | `1.021`, `1.028`, `1.030` | `REUSE_WITH_CHANGES` | Enforce `<= 3,000 m` max (remove `MIN_RADAR_METERS=0` test hack or parameterize via env) | 1, 7 | High |
| `modules/interests/` | Interest send/respond (`30m` TTL, `15m` first-msg) | `1.029`, `1.033`–`1.035` | `REUSE_WITH_CHANGES` | Change interest TTL to **15 min**, add `withdraw`, remove `FIRST_MESSAGE_TTL_MS` | 1, 8 | High |
| `modules/matches/` | Match CRUD, unmatch, compass consent | `1.036`, `1.050`, `1.051`, `1.084` | `REUSE_WITH_CHANGES` | Remove match auto-expiry; add `mute`, `unmatchReason`; refine compass consent | 1, 9, 11 | High |
| `modules/chat/` | Messages, read receipts, safety regex warnings | `1.037`–`1.039` | `KEEP_AS_IS` | Aligned; keep regex safety warnings & Expo push | 9 | Low |
| `modules/dates/` | Scheduled date invites, hardcoded 3 spots | `1.040`–`1.047` | `CONSOLIDATE` | Consolidate with `meetups` into unified `DatePlan` module | 1, 10 | High |
| `modules/meetups/` | Live venue suggest, mutual confirm, Date Mode | `1.040`–`1.055` | `CONSOLIDATE` | Consolidate with `dates`; remove Bengaluru fallback & auto Date Mode activation | 1, 10–13 | High |
| `modules/emergencyContact/` | Single emergency contact + consent token | `1.057` | `CONSOLIDATE` | Merge into unified `TrustedContact` inside `safety` | 1, 12 | High |
| `modules/safety/` | Trusted contacts (max 3), report-block, share-date, SOS | `1.056`–`1.065`, `1.080` | `REFACTOR` | Split `Block` & `SafetyReport`; add report status/appeal, date-plan share revoke | 1, 12, 14 | High |
| `modules/sos/` | Live SOS trigger, 30s location, `/sos/live/:token` | `1.059`–`1.061` | `REUSE_WITH_CHANGES` | Replace `DevLogAlertDispatcher` with real delivery status tracking & regional emergency numbers | 12 | High |
| `modules/premium/` | Blurred likes, `1m`/`3m`/`6m` sub, 30m boost | `1.033`, `1.091` | `RETIRE_FROM_R1` | Unhide free Likes (`1.033`); replace paid endpoints with no-purchase preview (`1.091`) | 1, 8, 17 | Med |
| `modules/settings/` | Privacy, notifications, pause, delete account | `1.076`–`1.083` | `REUSE_WITH_CHANGES` | Add accessibility, quiet hours, data export (`1.082`), retention/identity check on delete, persist `exitReason` | 16 | Med |
| `jobs/proximityJobs.ts` | 60s background sweeps | `1.028`, `1.034`, `1.038`, `1.053` | `REFACTOR` | Remove `runMatchFirstMessageExpirySweep`; **stop auto-recording `ALL_GOOD` on snooze**; set 15m interest expiry | 1, 8, 9, 13 | High |
| `realtime/socket.ts` | Socket.IO auth, rooms, typing, read receipts, messages | `1.036`–`1.053` | `KEEP_AS_IS` | Solid foundation; add events for date-plan revisions, arrival status, and check-in prompts | 9–13 | Low |
| `services/faceVerification.service.ts` | Local FaceNet WASM / Face++ / Rekognition | `1.014` | `KEEP_AS_IS` | Solid implementation | 4 | Low |
| `services/storage.service.ts` | Cloudinary signed upload & asset deletion | `1.012`, `1.070` | `KEEP_AS_IS` | Solid implementation | 3, 15 | Low |
| `services/pushNotifications.ts` | Expo Push HTTP sender | `1.078` | `REUSE_WITH_CHANGES` | Enforce `quietHours` before sending pushes | 16 | Low |

---

## 3. Duplicate Module Consolidation Plan

1. **`discover` + `discovery` + `radar`:** Retain `discovery` (90-min Live) and `radar` (fuzzed geospatial query); add non-broadcasting `Explore` (`1.023`) query mode to `discovery`/`radar` capped at `<= 3 km`; retire `discover` (`1–100 km`) and `Swipe` model once `DiscoverScreen.tsx` and `coreDatingApp.test.ts` are updated.
2. **`dates` + `meetups`:** Retain `meetups`'s mutual-confirmation & Date Mode concepts and `dates`'s scheduled/counterproposal flow in one unified `DatePlan` + `DateModeSession` domain. Migrate API consumers (`plan-date.tsx`, `meet-now/[matchId].tsx`, `date-mode/[meetupId].tsx`) before retiring `/api/v1/dates` and `/api/v1/meetup` aliases.
3. **`emergencyContact` + `safety` + `sos`:** Retain `emergencyContact`'s consent-token workflow inside `safety.TrustedContact`, retain `sos`'s `/sos/live/:token` tracking inside unified `SosEvent`, and split `BlockReport` into `Block` + `SafetyReport` so reporting works independently and post-unmatch.
4. **Tests to Revise:** `coreDatingApp.test.ts` (covers retired swipe/premium/30m match expiry) and `proximityDating.test.ts:349-352` (asserts 200 m minimum while `MIN_RADAR_METERS=0`).
