# MeetNow Release 1 — Acceptance Test Cases (`11_ACCEPTANCE_TEST_CASES.md`)

**Document ID:** `11_ACCEPTANCE_TEST_CASES`  
**Phase:** Phase 0.1 — Task 0.1.7 (Expanded to **143** Individual Test Cases)  
**Coverage Summary:**
- **Primary Story Test Cases:** **95** unique (`TC-1.001`–`TC-1.095`, stored individually in `acceptance-tests/01_*.md`–`24_*.md`)
- **Boundary & Regression Test Cases:** **48** unique (`TC-BND-001`–`TC-BND-048`, below)
- **Total Individually Documented Test Cases:** **143**
- **Stories Covered:** **95 / 95** (0 missing, 0 duplicates)
- **Execution Status:** `NOT_STARTED` | **Acceptance Result:** `PENDING`

---

## 1. Mandatory Boundary & Regression Scenarios (48 Critical Cases)

| TC ID | Story | Scenario | Preconditions & Input | Expected UI, Backend, DB & Real-Time Outcome | Layer / Pri |
|---|---|---|---|---|---|
| `TC-BND-001` | `1.010` | User 1 day below 18 | DOB = `(today - 18y) + 1d` | Backend returns 403/block; DB sets `isUnderageBlocked=true`; UI shows `1.010` Age Restriction (`Exit` / `support`), blocks `1.011+` | Integration / P0 |
| `TC-BND-002` | `1.009` | User turning 18 today | DOB = `today - 18y` (UTC) | Backend accepts eligibility; transitions to `1.011` Community Rules | Unit+API / P0 |
| `TC-BND-003` | `1.012` | 1 uploaded photo | 1 valid JPEG in slot 0 | Backend accepts & saves; UI enables `Continue` to verification | API+UI / P1 |
| `TC-BND-004` | `1.012`, `1.070` | 4 uploaded photos | 4 valid photos in slots 0–3 | Backend accepts & saves all 4 ordered slots | API+UI / P1 |
| `TC-BND-005` | `1.070` | 5th photo rejection | Attempt slotIndex 4 / 5th photo | Backend returns 400 validation error; UI blocks >4 photos | API+UI / P1 |
| `TC-BND-006` | `1.072`–`1.075` | All optional profile sections skipped | Tap `Skip` on About Me, Date Vibes, Lets Chat, Personal Details | Profile saves cleanly without prompts; user proceeds | E2E / P1 |
| `TC-BND-007` | `1.016` | Pending verification | Verification status = `PENDING` | `1.016` shows Pending; `GET /discovery/*` returns 403; never treated as approved | API+E2E / P0 |
| `TC-BND-008` | `1.017` | Rejected verification | Verification status = `REJECTED` | `1.017` offers Retry & alternate approved method; discovery blocked | API+E2E / P0 |
| `TC-BND-009` | `1.018` | Verification appeal | Submit appeal with reason & evidence | `VerificationRecord.appeal` saved; status = `APPEALED`; discovery remains blocked until approved | API+E2E / P1 |
| `TC-BND-010` | `1.020`, `1.056` | Discovery without trusted contact | 0 trusted contacts configured | `Go Live` & `Explore` succeed; no forced emergency-contact modal | E2E / P0 |
| `TC-BND-011` | `1.021`, `1.022` | Location denied | OS location permission denied | `1.021`/`1.022` shown; discovery blocked; `existing chats` remain accessible | Device / P0 |
| `TC-BND-012` | `1.022` | Location unavailable | GPS provider disabled/timeout | `1.022` shown with `Retry`; discovery blocked; chats accessible | Device / P0 |
| `TC-BND-013` | `1.022`, `1.088` | Stale coordinates | Last location older than freshness threshold (`>3m`) | Backend excludes user from `/nearby` & blocks Go Live until fresh GPS | API / P0 |
| `TC-BND-014` | `1.028`, `1.030` | Candidate at 2,999 m | Candidate exact distance = 2,999 m | Included in discovery/radar with coarse distance | API / P0 |
| `TC-BND-015` | `1.028`, `1.030` | Candidate at 3,000 m | Candidate exact distance = 3,000 m | Included (boundary `<= 3,000 m`) | API / P0 |
| `TC-BND-016` | `1.028`, `1.030` | Candidate at 3,001 m | Candidate exact distance = 3,001 m | Strictly excluded from discovery/radar | API / P0 |
| `TC-BND-017` | `1.081` | Paused candidate | Target user `isPaused=true` | Excluded from discovery/radar; existing chats retained | API / P0 |
| `TC-BND-018` | `1.063` | Blocked candidate | Block exists in either direction | Excluded from discovery, likes, and chat in both directions | API / P0 |
| `TC-BND-019` | `1.029`, `1.036` | Simultaneous reciprocal interests | A likes B and B likes A concurrently | Single `Match` created (no duplicate via `userPairKey`); both receive `match_created` | Integration / P0 |
| `TC-BND-020` | `1.034` | Pending interest withdrawal | Sender taps `Withdraw` before accept | `Interest.status = 'WITHDRAWN'`; removed from recipient's `1.033` Likes | API+E2E / P1 |
| `TC-BND-021` | `1.034`, `1.035` | Interest expiration at 15 min | 15m elapsed with no response | Sweep marks `EXPIRED`; emits `interest_expired`; UI shows `1.035` | Integration / P0 |
| `TC-BND-022` | `1.028`, `1.032` | Live expiration at 90 min | 90m elapsed on Live session | `DiscoverySession.isActive=false`; emits `discovery_expired`; UI shows `1.032` | Integration / P1 |
| `TC-BND-023` | `1.038` | Existing match communicating >3 km | Matched users move 50 km apart | Chat, date invite, and match remain active; no expiry | API+E2E / P0 |
| `TC-BND-024` | `1.042`, `1.043` | Pending invitation | Proposer sends `DatePlan` invite | `status = 'PROPOSED'`; NOT `CONFIRMED` | API+UI / P1 |
| `TC-BND-025` | `1.043`, `1.045` | Declined invitation | Recipient declines invite | `status = 'DECLINED'`; both see `1.045` Plan declined | E2E / P1 |
| `TC-BND-026` | `1.045` | Expired invitation | Invite past `expiresAt` | Sweep marks `EXPIRED`; UI transitions to `1.045` | Integration / P1 |
| `TC-BND-027` | `1.044` | Revised date proposal | Recipient counters time/venue | `status = 'COUNTERED'`; requires proposer approval before `CONFIRMED` | E2E / P1 |
| `TC-BND-028` | `1.043`, `1.044` | Concurrent date responses | Both users submit conflicting actions concurrently | Optimistic version/state check prevents split-brain `CONFIRMED` | Integration / P1 |
| `TC-BND-029` | `1.041` | Venue-provider failure | Places API returns 503/error | Backend returns error; UI shows `1.093` retry; **never fabricates fake venues** | API+UI / P0 |
| `TC-BND-030` | `1.046` | Both participants approve same plan | Proposer + recipient approve same `DatePlan` version | `status = 'CONFIRMED'`; `1.046` Confirmed date shown to both | E2E / P1 |
| `TC-BND-031` | `1.050` | One-sided compass consent | Only User A enables compass | `active=false`; neither receives direction/bearing | API+E2E / P0 |
| `TC-BND-032` | `1.050`, `1.051` | Compass consent revocation | User B taps `Stop sharing` | `active=false` immediately; socket `location_share_stopped`; GPS refresh does NOT re-enable | E2E / P0 |
| `TC-BND-033` | `1.052` | Explicit Date Mode start | Date confirmed (`1.046`) | Date Mode remains `INACTIVE` until user taps `Start date` (`1.052`) | E2E / P0 |
| `TC-BND-034` | `1.053` | Check-in at 20 minutes | Date Mode active for 20 min | `meetup_checkin_due` emitted; user chooses `All good` / `fake call` / `need help` | Integration / P0 |
| `TC-BND-035` | `1.053` | Unanswered check-in | User ignores 20m check-in | Status recorded as `UNANSWERED` (**never `ALL_GOOD`**) | Integration / P0 |
| `TC-BND-036` | `1.059` | SOS hold duration 2.5s | Release at 2.0s vs hold >=2.5s | Release at 2.0s cancels; >=2.5s triggers SOS | Device / P0 |
| `TC-BND-037` | `1.060` | SOS delivery failure | SMS/alert provider fails | `deliveryStatus='FAILED'`; UI shows failure + Retry / Offline SMS / Call (**never Sent**) | API+Device / P0 |
| `TC-BND-038` | `1.060` | Cancelled SMS draft | Offline `expo-sms` returns `cancelled` | UI does not report SOS as sent; retains Retry / Call options | Device / P0 |
| `TC-BND-039` | `1.061` | Expired safety link | Access `/sos/live/:token` or share-date after `expiresAt` | Returns 410/expired page; no coordinates rendered | API / P0 |
| `TC-BND-040` | `1.061` | Revoked safety link | User revokes link (`1.061`) then token fetched | Immediately stops sharing; returns 410/revoked | API / P0 |
| `TC-BND-041` | `1.055` | Ending date without reaching home | User selects `leave` / `reachedHomeSafely: false` | Date Mode ends cleanly; does not force `reachedHomeSafely: true` | E2E / P1 |
| `TC-BND-042` | `1.062`, `1.084` | Reporting after unmatch | User A unmatches User B, then reports User B | Report succeeds & creates `SafetyReport` referencing match/user | API+E2E / P0 |
| `TC-BND-043` | `1.081` | Account pause with existing chats | User enables `Pause account` | Hidden from discovery/radar; existing chats & messages remain usable | API+E2E / P1 |
| `TC-BND-044` | `1.082` | Account export identity confirmation | Request export without vs with identity confirm | Rejected without identity confirmation; queued after confirmation | API+UI / P1 |
| `TC-BND-045` | `1.083` | Account deletion identity confirmation | Delete without vs with identity confirm | Retention explained; rejected without confirmation; soft-deleted & sessions revoked after | API+UI / P0 |
| `TC-BND-046` | `1.088`, `1.093` | Network failure during submission | Airplane mode during form/chat submit | `1.093` Error/Offline shown; safe draft retained; retry succeeds without duplicate | E2E / P1 |
| `TC-BND-047` | `1.007`, `1.092` | App restart during pending workflow | Kill & reopen app mid-verification or mid-plan | Hydrates authoritative server state; pending verification stays pending | E2E / P0 |
| `TC-BND-048` | `1.091` | Premium preview without purchase | Open `1.091` Premium Preview | Displays optional research notice; **no payment/purchase flow**; core features free | E2E / P1 |

---

## 2. Full 95-Story Individual Primary Acceptance Test Cases (`TC-1.001`–`TC-1.095`)

Each workflow file below contains **individually structured** primary acceptance test cases (`TC-1.001` through `TC-1.095` — no collapsed ranges) with full preconditions, actions, expected UI/backend/DB/real-time outcomes, validations, privacy/consent, negative cases, recovery, existing automated coverage, and status (`NOT_STARTED` / `PENDING`).

| # | Workflow | Individual Test Cases File | Primary Cases | Status |
|---|---|---|---|---|
| 01 | Account access (`1.001`–`1.004`) | [acceptance-tests/01_ACCOUNT_ACCESS.md](./acceptance-tests/01_ACCOUNT_ACCESS.md) | `TC-1.001`, `TC-1.002`, `TC-1.003`, `TC-1.004` | `NOT_STARTED` |
| 02 | Account recovery (`1.005`–`1.008`) | [acceptance-tests/02_ACCOUNT_RECOVERY.md](./acceptance-tests/02_ACCOUNT_RECOVERY.md) | `TC-1.005`, `TC-1.006`, `TC-1.007`, `TC-1.008` | `NOT_STARTED` |
| 03 | Eligibility (`1.009`–`1.012`) | [acceptance-tests/03_ELIGIBILITY.md](./acceptance-tests/03_ELIGIBILITY.md) | `TC-1.009`, `TC-1.010`, `TC-1.011`, `TC-1.012` | `NOT_STARTED` |
| 04 | Verification (`1.013`–`1.016`) | [acceptance-tests/04_VERIFICATION.md](./acceptance-tests/04_VERIFICATION.md) | `TC-1.013`, `TC-1.014`, `TC-1.015`, `TC-1.016` | `NOT_STARTED` |
| 05 | Verification recovery (`1.017`–`1.019`) | [acceptance-tests/05_VERIFICATION_RECOVERY.md](./acceptance-tests/05_VERIFICATION_RECOVERY.md) | `TC-1.017`, `TC-1.018`, `TC-1.019` | `NOT_STARTED` |
| 06 | Home and location (`1.020`–`1.023`) | [acceptance-tests/06_HOME_AND_LOCATION.md](./acceptance-tests/06_HOME_AND_LOCATION.md) | `TC-1.020`, `TC-1.021`, `TC-1.022`, `TC-1.023` | `NOT_STARTED` |
| 07 | Intent and availability (`1.024`–`1.027`) | [acceptance-tests/07_INTENT_AND_AVAILABILITY.md](./acceptance-tests/07_INTENT_AND_AVAILABILITY.md) | `TC-1.024`, `TC-1.025`, `TC-1.026`, `TC-1.027` | `NOT_STARTED` |
| 08 | Discovery (`1.028`–`1.031`) | [acceptance-tests/08_DISCOVERY.md](./acceptance-tests/08_DISCOVERY.md) | `TC-1.028`, `TC-1.029`, `TC-1.030`, `TC-1.031` | `NOT_STARTED` |
| 09 | Discovery controls (`1.032`–`1.035`) | [acceptance-tests/09_DISCOVERY_CONTROLS.md](./acceptance-tests/09_DISCOVERY_CONTROLS.md) | `TC-1.032`, `TC-1.033`, `TC-1.034`, `TC-1.035` | `NOT_STARTED` |
| 10 | Chat (`1.036`–`1.039`) | [acceptance-tests/10_CHAT.md](./acceptance-tests/10_CHAT.md) | `TC-1.036`, `TC-1.037`, `TC-1.038`, `TC-1.039` | `NOT_STARTED` |
| 11 | Planning (`1.040`–`1.043`) | [acceptance-tests/11_PLANNING.md](./acceptance-tests/11_PLANNING.md) | `TC-1.040`, `TC-1.041`, `TC-1.042`, `TC-1.043` | `NOT_STARTED` |
| 12 | Planning branches (`1.044`–`1.047`) | [acceptance-tests/12_PLANNING_BRANCHES.md](./acceptance-tests/12_PLANNING_BRANCHES.md) | `TC-1.044`, `TC-1.045`, `TC-1.046`, `TC-1.047` | `NOT_STARTED` |
| 13 | Arrival (`1.048`–`1.051`) | [acceptance-tests/13_ARRIVAL.md](./acceptance-tests/13_ARRIVAL.md) | `TC-1.048`, `TC-1.049`, `TC-1.050`, `TC-1.051` | `NOT_STARTED` |
| 14 | Date Mode (`1.052`–`1.055`) | [acceptance-tests/14_DATE_MODE.md](./acceptance-tests/14_DATE_MODE.md) | `TC-1.052`, `TC-1.053`, `TC-1.054`, `TC-1.055` | `NOT_STARTED` |
| 15 | Safety (`1.056`–`1.059`) | [acceptance-tests/15_SAFETY.md](./acceptance-tests/15_SAFETY.md) | `TC-1.056`, `TC-1.057`, `TC-1.058`, `TC-1.059` | `NOT_STARTED` |
| 16 | Safety recovery (`1.060`–`1.063`) | [acceptance-tests/16_SAFETY_RECOVERY.md](./acceptance-tests/16_SAFETY_RECOVERY.md) | `TC-1.060`, `TC-1.061`, `TC-1.062`, `TC-1.063` | `NOT_STARTED` |
| 17 | Moderation and feedback (`1.064`–`1.067`) | [acceptance-tests/17_MODERATION_AND_FEEDBACK.md](./acceptance-tests/17_MODERATION_AND_FEEDBACK.md) | `TC-1.064`, `TC-1.065`, `TC-1.066`, `TC-1.067` | `NOT_STARTED` |
| 18 | Profile (`1.068`–`1.071`) | [acceptance-tests/18_PROFILE.md](./acceptance-tests/18_PROFILE.md) | `TC-1.068`, `TC-1.069`, `TC-1.070`, `TC-1.071` | `NOT_STARTED` |
| 19 | Optional profile (`1.072`–`1.075`) | [acceptance-tests/19_OPTIONAL_PROFILE.md](./acceptance-tests/19_OPTIONAL_PROFILE.md) | `TC-1.072`, `TC-1.073`, `TC-1.074`, `TC-1.075` | `NOT_STARTED` |
| 20 | Settings (`1.076`–`1.079`) | [acceptance-tests/20_SETTINGS.md](./acceptance-tests/20_SETTINGS.md) | `TC-1.076`, `TC-1.077`, `TC-1.078`, `TC-1.079` | `NOT_STARTED` |
| 21 | Account controls (`1.080`–`1.083`) | [acceptance-tests/21_ACCOUNT_CONTROLS.md](./acceptance-tests/21_ACCOUNT_CONTROLS.md) | `TC-1.080`, `TC-1.081`, `TC-1.082`, `TC-1.083` | `NOT_STARTED` |
| 22 | Exit and support (`1.084`–`1.087`) | [acceptance-tests/22_EXIT_AND_SUPPORT.md](./acceptance-tests/22_EXIT_AND_SUPPORT.md) | `TC-1.084`, `TC-1.085`, `TC-1.086`, `TC-1.087` | `NOT_STARTED` |
| 23 | Recovery and service (`1.088`–`1.091`) | [acceptance-tests/23_RECOVERY_AND_SERVICE.md](./acceptance-tests/23_RECOVERY_AND_SERVICE.md) | `TC-1.088`, `TC-1.089`, `TC-1.090`, `TC-1.091` | `NOT_STARTED` |
| 24 | Shared recovery states (`1.092`–`1.095`) | [acceptance-tests/24_SHARED_RECOVERY_STATES.md](./acceptance-tests/24_SHARED_RECOVERY_STATES.md) | `TC-1.092`, `TC-1.093`, `TC-1.094`, `TC-1.095` | `NOT_STARTED` |
