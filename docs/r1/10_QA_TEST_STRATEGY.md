# MeetNow Release 1 — QA Test Strategy (`10_QA_TEST_STRATEGY.md`)

**Document ID:** `10_QA_TEST_STRATEGY`  
**Phase:** Phase 0.3F — Finalized (**148** Acceptance & Boundary Test Cases: `95` primary + `53` boundary)

---

## 1. Existing Test Suite Audit

All 6 existing test files (`D:\instaDate\backend\tests\`, 2,624 lines total) run via `tsx --test` against `createApp()` in **in-memory mock mode** (when `MONGODB_URI` is unset).

| Test File | Lines | Current Coverage | R1 Validity & Required Revision |
|---|---|---|---|
| `profileOnboarding.test.ts` | 277 | Email register/login, `18+` DOB validation, `/profile/onboarding` | **VALID** — keep and add `1.010` underage lock & `1.011` community rules cases |
| `mediaPrompts.test.ts` | 509 | Cloudinary upload signatures, 4 mandatory photos, 3 mandatory prompts | **NEEDS REVISION** — update assertions from 4 mandatory photos to **1 min / 4 max** and optional prompts |
| `photoVerification.test.ts` | 392 | Gesture challenge, single-use replay, 5/hr rate limit, mock face verifier | **VALID** — keep; add `1.015` age assurance & `1.016`–`1.018` pending/appeal cases |
| `profilePreviewPermissions.test.ts` | 316 | UTC age calc, `/profile/preview`, `/permissions-complete` | **VALID** — keep; align `1.013` camera permission sequencing |
| `coreDatingApp.test.ts` | 508 | Legacy `/discover` (100 km), blurred `/likes`, 30m match expiry, `/dates`, `/premium` | **OBSOLETE / REVISE** — replace retired swipe/premium/match-expiry assertions with R1 Explore (`<=3 km`), free Likes, persistent matches |
| `proximityDating.test.ts` | 622 | `/discovery`, `/nearby`, `/interest`, `/meetup`, `/sos`, `runAllProximityJobs` | **NEEDS REVISION** — line 349–352 fails against `MIN_RADAR_METERS=0`; update 30m interest -> 15m, remove `ALL_GOOD` snooze & auto Date Mode |

---

## 2. Multi-Layer Testing Matrix

| Test Layer | Tooling / Approach | Scope & Isolation |
|---|---|---|
| **Unit Testing** | `tsx --test` (BE) / Jest (FE) | Pure domain logic: age boundary, Haversine `<=3,000 m`, interest 15m TTL, state-machine guards |
| **API Integration Testing** | `tsx --test` + `createApp()` + MongoDB test instance | All `/api/v1/*` routes, Zod schemas, rate limiters, auth guards, error codes |
| **Database Integrity Testing** | Dedicated test MongoDB (`MONGODB_URI_TEST`) | Unique indexes, TTL indexes, 2dsphere geo queries, migration idempotency |
| **Frontend Component & Nav Testing** | React Native Testing Library + Expo Router | Form validation, draft preservation, conditional redirects, accessibility props |
| **End-to-End & Two-User Testing** | Maestro / Detox (2 simultaneous sessions) | Mutual interest, chat, date proposal/counter, compass opt-in, SOS |
| **Real-Time Socket Testing** | `socket.io-client` pairs | `match_created`, `new_message`, `interest_expired`, `location_consent_updated`, `meetup_checkin_due` |
| **Permission & Offline Testing** | Airplane mode + OS permission toggles | `1.021`, `1.022`, `1.013`, `1.088` (no stale location, retained safe drafts) |
| **Background Execution Testing** | Android/iOS physical devices | `MEETNOW_DISCOVERY_LOCATION_TASK` 20s updates, 90m expiry, push quiet hours |
| **Accessibility Testing** | Screen reader (TalkBack/VoiceOver) + `1.079` settings | Reduced motion, font scaling, high contrast, haptic toggles |
| **Privacy & Defensive Security** | Automated API probes | No exact coords leaked in `/nearby` or `/location-consent`; IDOR checks; post-unmatch report privacy |
| **Performance & Regression** | Load test geo queries & full regression suite | `<300 ms` p95 on `/nearby` with 10k indexed users; zero P0/P1 regressions |
| **Physical Device Testing** | Android & iOS physical handsets | Camera liveness, GPS accuracy, native SMS fallback (`expo-sms`), `tel:` dialer |

---

## 3. Environment Isolation Rules

- Never run automated tests against production MongoDB, Redis, Cloudinary, or live SMS/emergency providers.
- Use `setFaceVerificationService()` and `setStorageService()` dependency injection in unit tests, and dedicated local/containerized MongoDB for DB integration tests.
