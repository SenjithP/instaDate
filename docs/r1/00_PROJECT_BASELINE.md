# MeetNow Release 1 — Project Baseline (`00_PROJECT_BASELINE.md`)

**Document ID:** `00_PROJECT_BASELINE`  
**Phase:** Phase 0 — Project Preparation & Architecture Planning  
**Date:** 2026-12-12  
**Baseline Tag:** `meetnow-r1-pre-development`  
**Original Branch:** `feat/core-dating-app`  
**Original Commit:** `0faff3db94c0cae8c5becadaf38bf93852d5053a`  
**Active Phase 0 Branch:** `codex/release-1-development`

---

## 1. Repository Structure & Version Control

Frontend (`frontend/`) and Backend (`backend/`) reside in a **single monorepo** at `D:\instaDate` (`.git` at repository root; neither `frontend/.git` nor `backend/.git` exists).

- **Authoritative Specifications Location:** `D:\user_stories\`
  - `D:\user_stories\MeetNow_R1_Master_Screen_Flowbook.pdf` (26 pages, 24 journeys, 95 screens `1.001`–`1.095`)
  - `D:\user_stories\MeetNow_R1_User_Stories.pdf` (51 pages, 95 screen-by-screen user stories)
  - *Note:* `D:\instaDate\user_stories\` does not exist in the repository; the PDFs are stored externally at `D:\user_stories\`.
- **Git Baseline State (Pre-Phase 0):**
  - Branch: `feat/core-dating-app` (up to date with `origin/feat/core-dating-app`)
  - Working tree: Clean (no uncommitted changes or untracked files at inspection)
  - Existing local branches: `dev`, `feat/core-dating-app`, `feat/media-upload`, `feat/photo-verification`, `feat/profile-preview-permissions`, `feat/profile-setup-screen`, `feat/ui-10-of-10-polish`, `feature/authentication`, `main`, `refactor/centralize-theme-colors`
  - Existing tags at inspection: None (`git tag` returned empty)
  - Recent commits:
    - `0faff3d` `feat: enhance UI components and add new features`
    - `b865f26` `feat: improve error handling in premium subscription and reporting features`
    - `2bf5b26` `feat: enhance error handling and user notifications across various screens`
    - `d8a38a4` `feat: add background location discovery service and related APIs`
    - `2df33c6` `feat: add profile preview and permissions onboarding`
- **Project Instructions:** `frontend/AGENTS.md` (Expo SDK 58 guidance, Expo Router `src/app/` rules, EAS build rules, lint & typecheck commands).

---

## 2. Technology Stack & Dependencies

### 2.1 Frontend (`D:\instaDate\frontend\package.json`)
- **Framework:** React Native `0.88.1`, React `19.3.0`, Expo `~58.1.0`, Expo Router `~58.0.33`
- **Language:** TypeScript `~6.0.3` (`strict: true`, extends `expo/tsconfig.base`)
- **Forms & Validation:** `react-hook-form` `^7.92.0`, `@hookform/resolvers` `^7.0.12`, `zod` `^4.6.7`
- **Auth & Identity:** `firebase` `^13.4.0`, `@react-native-google-signin/google-signin` `^17.0.0`, `expo-auth-session` `~58.0.20`, `expo-secure-store` `~58.0.3`
- **Camera & Verification:** `expo-camera` `^58.0.14`, `expo-image-picker` `~58.0.10`, `@mediapipe/tasks-vision` `^1.3.0`
- **Location, Sensors & Comms:** `expo-location` `~58.0.24`, `expo-task-manager` `~58.0.15`, `expo-sensors` `~58.0.5`, `expo-notifications` `~58.1.11`, `expo-sms` `~58.0.3`, `socket.io-client` `^4.8.4`
- **UI & Animation:** `react-native-reanimated` `4.7.1`, `react-native-svg` `15.16.0`, `expo-linear-gradient` `~58.0.4`, `expo-haptics` `~58.0.8`, `@expo-google-fonts/nunito`, `@expo-google-fonts/caveat`
- **Scripts:** `start`, `android`, `ios`, `web`, `lint` (`expo lint`)
- **Native Directories:** `frontend/android/` exists (generated Android project with `com.instaDate.app`); `ios/` does not exist.

### 2.2 Backend (`D:\instaDate\backend\package.json`)
- **Runtime & Framework:** Node.js `>=20.0.0`, Express `^5.1.0`, TypeScript `^5.8.2` (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`)
- **Database & Cache:** MongoDB via `mongoose` `^9.0.0`, `ioredis` `^5.6.0`, `lru-cache` `^11.1.0`
- **Real-Time:** `socket.io` `^4.8.4`, `@socket.io/redis-adapter` `^8.3.0`
- **Auth & Security:** `jsonwebtoken` `^9.0.2`, `bcryptjs` `^3.0.2`, `firebase-admin` `^14.5.1`, `helmet` `^8.1.0`, `cors` `^2.8.5`, `express-rate-limit` `^7.5.0`, `rate-limit-redis` `^4.2.0`
- **Verification & Media:** `@vladmandic/face-api` `^1.7.15`, `@vladmandic/human` `^3.3.6`, `@tensorflow/tfjs` `^4.22.0` (+ `core`, `converter`, `backend-wasm`), `jpeg-js` `^0.4.4`, `pngjs` `^7.0.0`
- **Comms & Logging:** `nodemailer` `^10.6.3`, `pino` `^9.6.0`, `pino-http` `^10.4.0`, `zod` `^3.24.2`
- **Scripts:** `dev` (`tsx watch src/server.ts`), `build`, `start`, `typecheck` (`tsc --noEmit`), `test` (`tsx --test tests/**/*.test.ts`), `sync-indexes`

---

## 3. Current Architecture Summary

### 3.1 Frontend Architecture (`frontend/src/`)
- **Routing (`src/app/`):** Expo Router stack with root `_layout.tsx` (`SafeAreaProvider` -> `AuthProvider` -> `DiscoveryProvider` -> `Stack`).
  - Onboarding routes: `index.tsx` (Welcome + `ProfileSetupScreen`), `profile-setup.tsx`, `media-prompts.tsx`, `photo-verification.tsx`, `profile-preview.tsx`, `permissions.tsx`, `home.tsx` (redirects to `/(tabs)`).
  - Tab routes (`src/app/(tabs)/_layout.tsx`): `index` (`HomeControlCentreScreen`), `radar` (`ProximityRadarScreen`), `chats` (`ChatsListScreen`), `profile` (`ProfileSettingsScreen`). `likes` (`LikesScreen`) is registered with `href: null` (hidden).
  - Detail/Modal routes: `chat/[matchId].tsx`, `meet-now/[matchId].tsx`, `location-share/[matchId].tsx`, `date-mode/[meetupId].tsx`, `plan-date.tsx`, `date-confirmed.tsx`, `safety-center.tsx`, `report-block.tsx`, `edit-profile.tsx`, `premium.tsx`.
  - Unmounted screen: `src/screens/DiscoverScreen.tsx` exists but has no route in `src/app/`.
- **API & Realtime:** `services/apiClient.ts` (12s timeout, Bearer + auto-refresh), `services/authApi.ts`, `services/datingApi.ts` (legacy/parallel dating API), `services/proximityApi.ts` (proximity radar/meetup/SOS API), `services/socketClient.ts`, `services/backgroundDiscovery.ts` (`expo-task-manager` 20s interval).

### 3.2 Backend Architecture (`backend/src/`)
- **Dual/Overlapping Module Topology:** `src/routes/index.ts` mounts 17 route prefixes:
  - **Core/Auth/Profile:** `/auth`, `/profile`, `/settings`
  - **Proximity Dating Stack:** `/emergency-contact`, `/discovery`, `/location`, `/nearby`, `/interest`, `/meetup`, `/sos`
  - **Legacy/Parallel Dating Stack:** `/discover`, `/matches`, `/dates`, `/chats`, `/likes`, `/premium`, `/safety`
- **Persistence Pattern:** Every repository checks `isDatabaseEnabled()` (`Boolean(env.MONGODB_URI)`). When false (mock/local mode), repositories fall back to module-level in-memory `Map`/array stores.
- **Caching:** L1 `LRUCache` (5000 entries, 60s max TTL) + optional Redis L2 (`REDIS_URL`).
- **Background Jobs (`src/jobs/proximityJobs.ts`):** `setInterval` every 60s running 5 sweeps: `runDiscoveryExpirySweep`, `runInterestExpirySweep`, `runMatchFirstMessageExpirySweep`, `runLocationShareExpirySweep`, `runMeetupCheckinSweep`.

---

## 4. External Integrations & Environment Variables

*(Names only; no secrets or `.env` values recorded.)*

| Integration | Env Vars Referenced (`backend/src/config/env.ts` / `frontend/src/config/firebase.ts`) | Current Fallback / Mock Behavior |
|---|---|---|
| MongoDB | `MONGODB_URI`, `MONGODB_MAX_POOL_SIZE`, `MONGODB_MIN_POOL_SIZE` | In-memory `Map` stores when `AUTH_MOCK_MODE=true` and `MONGODB_URI` unset |
| Redis | `REDIS_URL` | L1 `LRUCache` + Socket.IO in-memory adapter |
| Firebase Auth | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `EXPO_PUBLIC_FIREBASE_*` | `mock-google-<suffix>` accepted when `isMockMode` |
| WhatsApp Cloud API | `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_OTP_TEMPLATE_*` | `MOCK_OTP_CODE` (`123456`) when unconfigured & `isMockMode` |
| SMTP Email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | `MOCK_OTP_CODE` (`123456`) when unconfigured & `isMockMode` |
| Cloudinary | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Returns `503 STORAGE_NOT_CONFIGURED` if placeholder/missing |
| Face Verification | `FACE_VERIFICATION_PROVIDER` (`local`\|`faceplusplus`\|`rekognition`), `FACEPLUSPLUS_*`, `AWS_*` | Defaults to `local` (`@vladmandic/face-api` WASM) |
| Google Places | `GOOGLE_PLACES_API_KEY` | Falls back to 4 hardcoded venues in `meetups.service.ts` |
| Expo Push | Push token on `User.pushToken` | HTTP POST to `https://exp.host/--/api/v2/push/send` |

---

## 5. Static Analysis & Baseline Validation Results

| Check | Command | Result | Details |
|---|---|---|---|
| Frontend TypeScript | `npx tsc --noEmit` (in `frontend/`) | **PASS** (exit 0) | 0 type errors |
| Backend TypeScript | `npx tsc --noEmit` (in `backend/`) | **PASS** (exit 0) | 0 type errors |
| Frontend ESLint | `npx eslint --no-cache .` (in `frontend/`) | **FAIL** (exit 1) | **31 problems (22 errors, 9 warnings)** — includes `react-hooks/preserve-manual-memoization`, `react/no-unescaped-entities`, `react-hooks/refs`, `react-hooks/set-state-in-effect` in `date-mode/[meetupId].tsx`, `ProximityRadarScreen.tsx`, `ProfileSettingsScreen.tsx`, `PermissionsScreen.tsx`, `datingApi.ts` |
| Backend Tests | `backend/tests/*.test.ts` | **NOT EXECUTED** (read-only inspection) | 6 test files (2,624 lines total) using in-memory repositories when `MONGODB_URI` is unset; `proximityDating.test.ts:349-352` conflicts with temporary `MIN_RADAR_METERS = 0` in `radar.service.ts:16` |
