# MeetNow Release 1 — Requirements Extraction (`01_RELEASE_1_REQUIREMENTS.md`)

**Document ID:** `01_RELEASE_1_REQUIREMENTS`  
**Authoritative Sources:**
1. `D:\user_stories\MeetNow_R1_Master_Screen_Flowbook.pdf` (Pages 1–26; 24 journeys; 95 screen wireframes)
2. `D:\user_stories\MeetNow_R1_User_Stories.pdf` (Pages 1–51; 95 screen stories)

**Global Release 1 Rules (Flowbook p. 1, User Stories p. 2, p. 51):**
- Adults only (`>= 18` years).
- All new-person discovery remains strictly within **3 km** (`<= 3,000 m`). Never reveal precise coordinates or silently expand the radius.
- Existing connections (mutual matches) may communicate remotely beyond 3 km.
- Mutual consent required; intention is not consent to intimacy.
- Core dating and safety are free; no forced games, AI, or purchases.
- No guaranteed match, emergency response dispatch promise, or venue booking guarantee.
- Adjacent illustrated screens may represent alternative branches rather than compulsory sequential steps; alternative states return to the originating screen, not the next step.
- Shared recovery controls (`Back / Exit / Help` footer) and shared recovery states (`1.092`–`1.095`) apply across all screens.
- Where exact validation rules, timers, pricing, or provider behavior are not specified in the PDFs, they are explicitly marked **Unspecified** and cross-referenced to [12_PRODUCT_DECISIONS.md](./12_PRODUCT_DECISIONS.md).

---

## Workflow 1: Account access (1.001–1.004)
*Flowbook p. 3 | User Stories pp. 3–4*

| Field | 1.001 Welcome | 1.002 Email sign-in | 1.003 Phone sign-in | 1.004 Code verification |
|---|---|---|---|---|
| **Objective** | Choose a sign-in method and continue when ready | Sign in / access account with email & password | Request a verification code for phone | Prove control of entered contact details |
| **Entry Conditions** | Unauthenticated or logged-out user | Selected Email from `1.001` | Selected Phone/WhatsApp from `1.001` (or `1.002` branch) | OTP requested from `1.003` (or email verification) |
| **Required Info** | Available auth providers | Email address, password | Country code, phone number, OTP channel | 6-digit OTP code |
| **Required UI** | `Google`, `email`, `phone`, `WhatsApp`, primary `Choose sign-in`, `Back / Exit / Help` | `Email address`, `password`, `forgot password`, primary `Continue`, `Back / Exit / Help` | `Country code`, `number`, `OTP channel`, primary `Send code`, `Back / Exit / Help` | `Six digits`, `resend`, `change contact`, primary `Verify`, `Back / Exit / Help` |
| **Primary Action** | `Choose sign-in` | `Continue` | `Send code` | `Verify` |
| **Secondary Actions** | Select provider; `Back / Exit / Help` | `forgot password` -> `1.005`; `Back / Exit / Help` | Select `OTP channel`; `Back / Exit / Help` | `resend`, `change contact` -> `1.003`; `Back / Exit / Help` |
| **Validations** | Valid provider selection | Valid email format; password present (exact complexity: **Unspecified**) | Valid country code + phone number + OTP channel | Exactly 6 digits; unexpired/unconsumed code |
| **Permissions / Consent** | None specified | None specified | None specified | None specified |
| **Success Transition** | `1.002` (Email), `1.003` (Phone/WhatsApp), or OAuth -> hub/eligibility | Authenticated -> hub or `1.009` (`1.003` if phone step needed) | `1.004` (Code verification) | Relevant hub (`1.020`) or originating screen / `1.009` if new user |
| **Failure / Alt Branches** | Stay on `1.001`; Google/WhatsApp OAuth branches; error `1.093` | Invalid creds -> stay on `1.002`, keep email; `forgot password` -> `1.005` | Invalid phone / rate limit -> stay on `1.003` | Wrong/expired OTP -> stay on `1.004`; `resend`; `change contact` |
| **Back/Cancel/Exit/Retry/Help** | `Back` / `Exit` / `Help` (`1.086`); retry on failure | `Back` -> `1.001`; `Exit`; `Help` | `Back` -> `1.001`; `Exit`; `Help` | `Back` -> `1.003`; `Exit`; `Help` |
| **Persistence & Privacy** | No unconfirmed auth saved | Session tokens only on verified login; never log password | Challenge hash + expiry persisted | Mark contact verified; create session; pending/failed check != approval |
| **Acceptance Criteria** | Validates selection before proceeding; plain-English errors; no false success | Validates email/password; preserves safe input; links to forgot password | Validates phone & channel; sends 6-digit OTP | Validates 6-digit code; only eligible adults enter discovery; pending/failed != approval |
| **Dependencies** | Auth providers (Google, Email, Phone/SMS, WhatsApp) | Email/password backend | Phone OTP channel provider (`PD-001`) | `AuthChallenge` + session issuance |
| **Unresolved** | Exact WhatsApp vs SMS routing (`PD-001`) | Password strength rules & registration vs login split | Supported OTP channels & resend cooldown (`PD-001`) | Max OTP attempts & lockout duration |

---

## Workflow 2: Account recovery (1.005–1.008)
*Flowbook p. 4 | User Stories pp. 5–6*

| Field | 1.005 Forgot password | 1.006 Reset password | 1.007 Session expired | 1.008 Device sessions |
|---|---|---|---|---|
| **Objective** | Request a password reset link by email | Set and save a new password | Re-authenticate after session expiry without losing safe draft | View active device sessions and revoke access |
| **Entry Conditions** | Tapped `forgot password` on `1.002` | Followed valid reset link/token from `1.005` | Access/refresh token expired or revoked | Authenticated user from Settings/Security or after `1.007` |
| **Required Info** | Account email address | New password, confirm password | Re-auth credentials; preserved draft state | Current & other active sessions |
| **Required UI** | `Enter email`, `request reset`, `Send link`, `Back / Exit / Help` | `New password`, `confirm`, `Save password`, `Back / Exit / Help` | `Sign in again`, `preserve draft`, `Sign in`, `Back / Exit / Help` | `Current device`, `other sessions`, `revoke`, `Manage sessions`, `Back / Exit / Help` |
| **Primary Action** | `Send link` | `Save password` | `Sign in` | `Manage sessions` (revoke) |
| **Secondary Actions** | `Back / Exit / Help` | `Back / Exit / Help` | `Back / Exit / Help` | Revoke individual/all other sessions; `Back / Exit / Help` |
| **Validations** | Valid email format (avoid account enumeration) | Passwords match; complexity rules (**Unspecified**) | Valid credentials | Valid session ownership |
| **Success Transition** | Confirmation + `1.006` when link opened | `1.002` / `1.007` or authenticated hub | Originating screen with preserved draft (or `1.008`) | Stay on `1.008` updated or return to hub |
| **Failure / Alt Branches** | Invalid email / rate limit -> stay on `1.005` | Mismatch / expired token -> stay on `1.006` | Failed re-auth -> stay on `1.007`, keep safe draft | Revoke failure -> error `1.093` |
| **Persistence & Privacy** | Time-limited hashed reset token | Hash new password; revoke old sessions | Preserve safe non-sensitive draft locally | Revoke `RefreshSession` records immediately |
| **Acceptance Criteria** | Validates email; plain-English error; no false success | Validates match & token; saves only confirmed change | Re-auths without losing safe draft | Lists current/other devices; revokes selected sessions |
| **Dependencies** | Email/SMTP delivery | Password reset token verification | Local draft persistence + auth | `RefreshSession` store |
| **Unresolved** | Reset link TTL & delivery method | Password complexity policy | Which screens preserve drafts (`1.088`, `1.093`) | Device metadata fields (OS, IP, last seen) |

---

## Workflow 3: Eligibility (1.009–1.012)
*Flowbook p. 5 | User Stories pp. 7–8*

| Field | 1.009 Basic details | 1.010 Age restriction | 1.011 Community rules | 1.012 Photo upload |
|---|---|---|---|---|
| **Objective** | Enter name, DOB, gender, and interested-in preferences | Understand underage block and contact support if DOB incorrect | Review and agree to MeetNow community rules | Upload at least 1 profile photo (up to 4) |
| **Entry Conditions** | Authenticated user with incomplete eligibility | User DOB indicates `< 18` years from `1.009` | Eligible adult (`>= 18`) from `1.009` | Agreed to `1.011` |
| **Required Info** | Name, DOB, gender, interested in | Eligibility status; support option | Rules summary: respect, consent, public meetings, terms | 1–4 photos via camera or gallery |
| **Required UI** | `Name`, `DOB`, `gender`, `interested in`, `Continue`, `Back / Exit / Help` | `Not eligible`, `support if incorrect`, `Exit`, `Back / Exit / Help` | `Respect`, `consent`, `public meetings`, `terms`, `Agree`, `Back / Exit / Help` | `Camera`, `gallery`, `one photo required`, `Continue`, `Back / Exit / Help` |
| **Primary Action** | `Continue` | `Exit` | `Agree` | `Continue` |
| **Secondary Actions** | `Back / Exit / Help` | `support if incorrect` -> `1.086`/`1.087`; `Back / Exit / Help` | `Back / Exit / Help` | `Camera`, `gallery`; `Back / Exit / Help` |
| **Validations** | Name non-empty; valid DOB; gender & interested-in selected; age `>= 18` | Server-enforced block for `< 18` | Explicit agreement required | Minimum **1 photo** required (max 4 per `1.070`) |
| **Consent** | None beyond input | N/A (blocked) | Explicit consent to respect, consent, public meetings, terms | Media upload consent |
| **Success Transition** | `1.011` (if `>= 18`) or `1.010` (if `< 18`) | Exit app / sign-out state (cannot proceed to `1.011`) | `1.012` (Photo upload) | `1.013` / Verification hub |
| **Failure / Alt Branches** | `< 18` -> `1.010`; invalid fields -> stay on `1.009` | Support ticket `1.087` if DOB entered in error | Decline/back -> stay on `1.011`, cannot enter discovery | Upload failure -> `1.093` retry; <1 photo -> block |
| **Persistence & Privacy** | Save confirmed basic details; do not expose DOB publicly | Record underage block; never allow discovery | Persist `communityRulesAcceptedAt` + version | Store validated image URLs; min 1, max 4 |
| **Acceptance Criteria** | Validates all fields; enforces `>= 18` | Only eligible adults enter discovery; failed check != approval | Must explicitly agree before continuing | Enforces 1 photo minimum (not 4); supports camera & gallery |
| **Dependencies** | User profile service | Support center (`1.086`/`1.087`) | Terms/rules versioning | Cloudinary signed upload |
| **Unresolved** | Gender/interested-in enum extensibility | Support verification for mistaken DOB | Exact legal text & version | Video support in R1? (Flowbook says camera/gallery photo) |

---

## Workflow 4: Verification (1.013–1.016)
*Flowbook p. 6 | User Stories pp. 9–10*

| Field | 1.013 Camera permission | 1.014 Live selfie | 1.015 Age assurance | 1.016 Review status |
|---|---|---|---|---|
| **Objective** | Grant camera access for live identity verification | Complete a live liveness selfie check | Prove adult (`18+`) eligibility via approved method | View verification status (pending/approved/rejected/appeal) |
| **Entry Conditions** | `1.012` completed; camera permission not yet granted | Camera permission granted | Live selfie submitted | Verification submitted |
| **Required UI** | `Why needed`, `settings`, `retry`, `Allow camera`, `Back / Exit / Help` | `Follow liveness instructions`, `retry`, `Submit`, `Back / Exit / Help` | `Approved method`, `privacy notice`, `Verify age`, `Back / Exit / Help` | `Pending`, `approved`, `rejected`, `appeal`, `Check status`, `Back / Exit / Help` |
| **Primary Action** | `Allow camera` | `Submit` | `Verify age` | `Check status` |
| **Secondary Actions** | `settings` (OS settings), `retry` | `retry` capture | Review `privacy notice` | `appeal` -> `1.018` |
| **Validations** | OS camera permission granted | Valid liveness challenge + selfie image | Approved age-assurance result | Authoritative server status |
| **Permissions / Consent** | OS Camera permission | Camera active; biometric/liveness notice | Privacy notice for age assurance | None |
| **Success Transition** | `1.014` (Live selfie) | `1.015` (Age assurance) | `1.016` (Review status) | Approved -> `1.019` (Verified); Pending -> stay; Rejected -> `1.017`/`1.018` |
| **Failure / Alt Branches** | Denied -> stay on `1.013` or `1.094` with `settings` link | Liveness fail -> `1.017` or `retry` | Age fail -> `1.010` or `1.017` | Rejected -> `1.017`/`1.018`; Pending != approval |
| **Acceptance Criteria** | Explains why needed; never bypasses camera requirement | Validates liveness; pending/failed != approval | Uses approved method (`PD-002`); shows privacy notice | Pending/failed never treated as approved |
| **Unresolved** | N/A | Exact liveness criteria (`PD-004`) | Approved age-assurance provider (`PD-002`) | Review SLA & polling vs push |

---

## Workflow 5: Verification recovery (1.017–1.019)
*Flowbook p. 7 | User Stories pp. 11–12*

| Field | 1.017 Verification failed | 1.018 Appeal verification | 1.019 Verified |
|---|---|---|---|
| **Objective** | Retry verification or choose alternate approved method | Submit an appeal with reason and evidence | Understand verified badge & enter app |
| **Entry Conditions** | Verification rejected/failed from `1.014`–`1.016` | User chooses to appeal from `1.016` or `1.017` | Both identity & age checks authoritatively approved |
| **Required UI** | `Retry`, `alternate approved method`, `Try again`, `Back / Exit / Help` | `Reason`, `evidence`, `support`, `Submit appeal`, `Back / Exit / Help` | `Badge explanation`, `no safety guarantee`, `Enter app`, `Back / Exit / Help` |
| **Primary Action** | `Try again` | `Submit appeal` | `Enter app` |
| **Secondary Actions** | `alternate approved method` | `support` -> `1.086`/`1.087` | `Back / Exit / Help` |
| **Success Transition** | `1.014` / `1.015` (retry) or `1.018` | Pending review (`1.016`) -> `1.019` if approved | `1.020` (Live home) |
| **Acceptance Criteria** | Pending/failed never treated as approval | Validates reason & evidence; saves appeal | Explains badge does NOT guarantee safety |
| **Unresolved** | Alternate approved methods (`PD-003`) | Evidence file types & review SLA (`PD-003`) | N/A |

---

## Workflow 6: Home and location (1.020–1.023)
*Flowbook p. 8 | User Stories pp. 13–14*

| Field | 1.020 Live home | 1.021 Location permission | 1.022 Location unavailable | 1.023 Explore |
|---|---|---|---|---|
| **Objective** | Decide whether to Go Live now or explore | Grant precise location needed for 3 km radius | Recover when location is unavailable while keeping existing chats | Browse nearby people without broadcasting live availability |
| **Entry Conditions** | Verified adult user (`1.019`) | Tapped `Go Live` or `Explore` without location permission | Location permission denied or GPS unavailable | Location available; user chooses Explore (non-broadcasting) |
| **Required UI** | `Go Live`, `availability`, `nearby status`, `Back / Exit / Help` | `Precise location needed for radius`, `settings`, `Allow`, `Back / Exit / Help` | `Retry`, `existing chats`, `no discovery`, `Retry`, `Back / Exit / Help` | `Browse without broadcasting`, `likes`, `filters`, `Browse`, `Back / Exit / Help` |
| **Primary Action** | `Go Live` | `Allow` | `Retry` | `Browse` |
| **Secondary Actions** | `availability` -> `1.024`/`1.027`; `Explore` -> `1.023` | `settings` (OS settings) | `existing chats` -> `1.037` | `likes` -> `1.033`; `filters` -> `1.030` |
| **Validations** | Mutual eligibility, blocks, strict 3 km max | Precise OS location permission | Fresh coordinates required (no stale location) | Strict 3 km max; blocks & mutual eligibility enforced |
| **Success Transition** | `1.021` (if no perm) or `1.024`/`1.028` | `1.023` / `1.028` (or `1.022` if GPS fails) | `1.023` / `1.020` on GPS recovery | `1.029` (Nearby profile) / `1.031` |
| **Acceptance Criteria** | Never reveal precise coords or expand >3 km; trusted contact optional | Explains why precise location is needed for radius | Blocks new discovery when location unavailable; keeps existing chats | Browse without broadcasting live status; strict <=3 km |
| **Unresolved** | N/A | N/A | Exact coordinate freshness threshold (`PD-005`) | N/A |

---

## Workflow 7: Intent and availability (1.024–1.027)
*Flowbook p. 9 | User Stories pp. 15–16*

| Field | 1.024 Intentions | 1.025 More intentions | 1.026 Relationship preferences | 1.027 Availability |
|---|---|---|---|---|
| **Objective** | Select primary dating intention(s) | Select additional/extended dating intention(s) | Set relationship structure & reciprocal preferences | Choose when available (`Now`, `15`, `30`, `60 minutes`) and activity, then Go Live |
| **Required UI** | `Instant`, `casual`, `chemistry`, `FWB`, `situationship`, `friendship`, `Next`, `Back / Exit / Help` | `Adventure`, `companionship`, `romance`, `serious`, `marriage`, `open`, `Save`, `Back / Exit / Help` | `Relationship structure`, `reciprocal preferences`, `Save`, `Back / Exit / Help` | `Now`, `15`, `30`, `60 minutes`, `activity`, `Go Live`, `Back / Exit / Help` |
| **Primary Action** | `Next` | `Save` | `Save` | `Go Live` |
| **Success Transition** | `1.025` | `1.026` | `1.027` | `1.028` (Live radar) |
| **Acceptance Criteria** | Respects choice; intention is not consent to intimacy | Saves only confirmed changes | Saves relationship structure & reciprocal prefs | Starts 90-minute Live session with selected availability & activity |
| **Unresolved** | Single vs multi-select & compatibility matching (`PD-006`) | Compatibility matching (`PD-006`) | Exact structure enum & reciprocal rule (`PD-007`) | Activity list customization |

---

## Workflow 8: Discovery (1.028–1.031)
*Flowbook p. 10 | User Stories pp. 17–18*

| Field | 1.028 Live radar | 1.029 Nearby profile | 1.030 Filters | 1.031 No nearby people |
|---|---|---|---|---|
| **Objective** | View active 90-minute live session, coarse distance, and nearby people | Inspect a nearby profile and choose Like or Pass | Filter discovery by age, preferences, and distance (max 3 km) | Handle empty discovery without expanding beyond 3 km |
| **Required UI** | `90-minute session`, `coarse distance`, `stop live`, `View people`, `Back / Exit / Help` | `Photo`, `shared interests`, `intentions`, `pass`, `Like`, `Back / Exit / Help` | `Age`, `preferences`, `maximum 3 km`, `Apply`, `Back / Exit / Help` | `Adjust filters`, `local future plans`, `existing chats`, `Back`, `Back / Exit / Help` |
| **Primary Action** | `View people` | `Like` | `Apply` | `Back` |
| **Secondary Actions** | `stop live` -> `1.032` | `pass`, `report` -> `1.062`, `block` -> `1.063` | `Back / Exit / Help` | `Adjust filters` -> `1.030`, `local future plans`, `existing chats` -> `1.037` |
| **Validations** | Verified adult, fresh location, `<= 3 km`, blocks excluded | Mutual eligibility, `<= 3 km`, not blocked/paused | Age `>= 18`; distance strictly `<= 3 km` | Never expand radius `> 3 km` |
| **Success Transition** | `1.029` (Nearby profile) or `1.031` (if empty) | `1.034` (Interest sent) or `1.036` (Mutual match) or next profile | `1.028` / `1.029` (or `1.031` if empty) | `1.020` / `1.028` / `1.030` / `1.037` |
| **Acceptance Criteria** | 90-min session; coarse distance only; never reveal exact coords | Enforces mutual eligibility, blocks, `<= 3 km` | Enforces `maximum 3 km` server-side & client-side | Useful alternatives without expanding 3 km limit |

---

## Workflow 9: Discovery controls (1.032–1.035)
*Flowbook p. 11 | User Stories pp. 19–20*

| Field | 1.032 Live session ended | 1.033 Likes | 1.034 Interest sent | 1.035 Interest expired |
|---|---|---|---|---|
| **Objective** | Restart Live session or remain offline after 90-min expiry/stop | View incoming interests (with mutual eligibility) and view profile or pass | Track 15-minute pending interest and optionally withdraw | Recover when sent interest expires after 15 minutes with no match |
| **Required UI** | `Restart`, `remain offline`, `Restart`, `Back / Exit / Help` | `Incoming interest`, `mutual eligibility`, `pass`, `View profile`, `Back / Exit / Help` | `15-minute pending timer`, `withdraw`, `Wait`, `Back / Exit / Help` | `No match`, `browse again`, `Explore`, `Back / Exit / Help` |
| **Primary Action** | `Restart` | `View profile` | `Wait` | `Explore` |
| **Secondary Actions** | `remain offline` -> `1.020` | `pass` | `withdraw` (cancels pending interest) | `Back / Exit / Help` |
| **Acceptance Criteria** | Clears live broadcast when ended; allows clean restart | Core Likes access is free (no premium gate); enforces mutual eligibility & `<= 3 km` | Enforces **15-minute** pending timer; allows withdraw | Transitions cleanly at 15 min expiry without false match |

---

## Workflow 10: Chat (1.036–1.039)
*Flowbook p. 12 | User Stories pp. 21–22*

| Field | 1.036 Mutual match | 1.037 Chats list | 1.038 Conversation | 1.039 Chat options |
|---|---|---|---|---|
| **Objective** | Celebrate mutual match and open chat or meet now | Browse matches, unread messages, and planned dates | Message match, use icebreakers, send date invite, or report | Manage conversation: mute, unmatch, block, or report |
| **Required UI** | `Shared interests`, `chat`, `meet now`, `Open chat`, `Back / Exit / Help` | `Matches`, `unread`, `planned dates`, `Open chat`, `Back / Exit / Help` | `Message`, `icebreaker`, `date invite`, `report`, `Send`, `Back / Exit / Help` | `Mute`, `unmatch`, `block`, `report`, `Manage`, `Back / Exit / Help` |
| **Primary Action** | `Open chat` | `Open chat` | `Send` | `Manage` |
| **Secondary Actions** | `meet now` -> `1.040` | Filter/select match or planned date | `icebreaker`, `date invite` -> `1.040`, `report` -> `1.062`, options -> `1.039` | `Mute`, `unmatch` -> `1.084`, `block` -> `1.063`, `report` -> `1.062` |
| **Acceptance Criteria** | Existing connections persist & communicate remotely (`> 3 km` allowed); no auto-expiry | Shows matches, unread counts, planned dates | Protects reporter privacy; immediate block; preserves report after unmatch | Mute/unmatch/block/report decoupled; report remains available after unmatch |

---

## Workflow 11: Planning (1.040–1.043)
*Flowbook p. 13 | User Stories pp. 23–24*

| Field | 1.040 Meet now or later | 1.041 Venue options | 1.042 Date proposal | 1.043 Incoming invite |
|---|---|---|---|---|
| **Objective** | Choose time, activity, and budget for a meetup | Browse and select a public venue with real hours/accessibility/directions | Review time & venue and send date invitation | Accept, counter, or decline an incoming date invite |
| **Required UI** | `Choose time`, `activity`, `budget`, `Continue`, `Back / Exit / Help` | `Public venue`, `hours`, `accessibility`, `directions`, `Select venue`, `Back / Exit / Help` | `Review time and venue`, `send`, `Send invite`, `Back / Exit / Help` | `Accept`, `counter`, `decline`, `Respond`, `Back / Exit / Help` |
| **Primary Action** | `Continue` | `Select venue` | `Send invite` | `Respond` |
| **Success Transition** | `1.041` | `1.042` | Pending invite (awaiting `1.043` from partner) | Accept -> `1.046`; Counter -> `1.044`; Decline -> `1.045` |
| **Acceptance Criteria** | Saves only confirmed choices | Shows actual provider status, price, terms; **never invent availability or booking** | Sending invite does NOT confirm date | Requires explicit recipient approval |
| **Unresolved** | N/A | Venue provider selection (`PD-010`) | Invite expiration duration (`PD-008`) | N/A |

---

## Workflow 12: Planning branches (1.044–1.047)
*Flowbook p. 14 | User Stories pp. 25–26*

| Field | 1.044 Counterproposal | 1.045 Plan declined or expired | 1.046 Confirmed date | 1.047 Upcoming dates |
|---|---|---|---|---|
| **Objective** | Propose revised time, venue, or budget | Recover from declined/expired plan by returning to chat or starting new plan | View mutually approved plan, share plan, or cancel | View planned/confirmed dates and reschedule |
| **Required UI** | `Change time`, `venue`, `budget`, `Send revision`, `Back / Exit / Help` | `Return to chat`, `new plan`, `Back`, `Back / Exit / Help` | `Both approved`, `share plan`, `cancel`, `Open plan`, `Back / Exit / Help` | `Planned`, `confirmed`, `reschedule`, `View plan`, `Back / Exit / Help` |
| **Primary Action** | `Send revision` | `Back` | `Open plan` | `View plan` |
| **Acceptance Criteria** | Revision requires partner approval; never invent venue availability | Clean return to `1.038` or `1.040` | Both parties must approve before confirmed; allows `share plan` (`1.058`) & `cancel` | Lists planned/confirmed dates; supports reschedule |
| **Unresolved** | Max counterproposal rounds (`PD-009`) | Invite expiration duration (`PD-008`) | N/A | N/A |

---

## Workflow 13: Arrival (1.048–1.051)
*Flowbook p. 15 | User Stories pp. 27–28*

| Field | 1.048 Directions | 1.049 Arrival status | 1.050 Compass consent | 1.051 Compass active |
|---|---|---|---|---|
| **Objective** | View public venue route and leave time | Independently update status (`En route`, `arrived`, `cancel`) | Opt in to limited mutual direction-only sharing (both must opt in) | View direction-only compass and stop sharing at any time |
| **Required UI** | `Public venue`, `route`, `leave time`, `Open directions`, `Back / Exit / Help` | `En route`, `arrived`, `cancel`, `Update`, `Back / Exit / Help` | `Both opt in`, `limited sharing`, `revoke`, `Enable`, `Back / Exit / Help` | `Direction only`, `stop sharing`, `Stop sharing`, `Back / Exit / Help` |
| **Primary Action** | `Open directions` | `Update` | `Enable` | `Stop sharing` |
| **Acceptance Criteria** | Actual provider status/directions | Independent per-user arrival state | Both opt in; accessible alternative; never track person as game target | Direction only (no exact coords); immediate revocation |
| **Unresolved** | N/A | N/A | Compass sharing duration (`PD-011`) | N/A |

---

## Workflow 14: Date Mode (1.052–1.055)
*Flowbook p. 16 | User Stories pp. 29–30*

| Field | 1.052 Date Mode | 1.053 20-minute check-in | 1.054 Fake call | 1.055 End date |
|---|---|---|---|---|
| **Objective** | Explicitly start Date Mode, access safety tools, or end date | Respond to 20-minute check-in (`All good`, `fake call`, `need help`) | Trigger or dismiss simulated incoming call | Confirm completion, optionally report, or leave |
| **Required UI** | `Start date`, `safety tools`, `end date`, `Start`, `Back / Exit / Help` | `All good`, `fake call`, `need help`, `Respond`, `Back / Exit / Help` | `Start simulated call`, `dismiss`, `Start call`, `Back / Exit / Help` | `Confirm completion`, `report`, `leave`, `End date`, `Back / Exit / Help` |
| **Primary Action** | `Start` | `Respond` | `Start call` | `End date` |
| **Acceptance Criteria** | Explicit user start (never auto-activated without user action/consent) | Unanswered check-in must NOT auto-record `ALL_GOOD` | Simulated call works offline; dismissible | Preserves report access; transitions to `1.066` / hub |
| **Unresolved** | N/A | Unanswered check-in escalation (`PD-017`) | N/A | N/A |

---

## Workflow 15: Safety (1.056–1.059)
*Flowbook p. 17 | User Stories pp. 31–32*

| Field | 1.056 Safety center | 1.057 Trusted contacts | 1.058 Share date plan | 1.059 SOS |
|---|---|---|---|---|
| **Objective** | Access trusted contacts, report, blocked list, and SOS | Add, edit, remove, and manage consent for trusted contacts | Select trusted contact, set expiry, share or revoke date plan | Hold 2.5s to trigger SOS or call local emergency number |
| **Required UI** | `Trusted contacts`, `report`, `blocked list`, `SOS`, `Open tools`, `Back / Exit / Help` | `Add`, `edit`, `remove`, `consent`, `Save`, `Back / Exit / Help` | `Select contact`, `expiry`, `revoke`, `Share`, `Back / Exit / Help` | `Hold 2.5 seconds`, `local emergency number`, `Hold for help`, `Back / Exit / Help` |
| **Primary Action** | `Open tools` | `Save` | `Share` | `Hold for help` |
| **Acceptance Criteria** | Core safety is free; trusted contact is optional | Unified trusted-contact system; explicit consent | Configurable expiry & immediate revocation | 2.5s hold; regional emergency number (`PD-014`); never promise dispatch |
| **Unresolved** | N/A | Contact consent flow (`PD-012`) | Date-plan share expiry (`PD-016`) | Emergency delivery & regional numbers (`PD-013`, `PD-014`) |

---

## Workflow 16: Safety recovery (1.060–1.063)
*Flowbook p. 18 | User Stories pp. 33–34*

| Field | 1.060 SOS status | 1.061 Live safety link | 1.062 Report | 1.063 Block confirmation |
|---|---|---|---|---|
| **Objective** | See actual SOS delivery status (`Sent`/`failed`), offline SMS fallback, or call | View safety link expiry, delivery status, and revoke sharing | Submit safety report (including after unmatch) | Confirm blocking a user (with optional report) |
| **Required UI** | `Sent`, `failed`, `offline SMS if supported`, `call`, `Retry or call`, `Back / Exit / Help` | `Expiry`, `revoke`, `delivery status`, `Stop sharing`, `Back / Exit / Help` | `Reason`, `evidence`, `report after unmatch`, `Submit`, `Back / Exit / Help` | `Stop contact`, `hide discovery`, `optional report`, `Block`, `Back / Exit / Help` |
| **Primary Action** | `Retry or call` | `Stop sharing` | `Submit` | `Block` |
| **Acceptance Criteria** | Never show fake success on failed SOS; honest status + offline SMS/call fallback | Revoked/cancelled link immediately stops access | Protects reporter privacy; works after unmatching; decoupled from block | Immediate contact/discovery hide; report is optional |
| **Unresolved** | N/A | Safety-link expiration (`PD-015`) | Moderation SLA (`PD-020`) | N/A |

---

## Workflow 17: Moderation and feedback (1.064–1.067)
*Flowbook p. 19 | User Stories pp. 35–36*

| Field | 1.064 Report status | 1.065 Appeal moderation | 1.066 Private date feedback | 1.067 Date history |
|---|---|---|---|---|
| **Objective** | Track submitted report status (`Received`, `review`, `support`) | Appeal a moderation decision with reason & evidence | Submit private post-date feedback (`Meet again?`, `respectful?`) or skip | View past dates (`Completed`, `cancelled`, `no-show`) and report if needed |
| **Required UI** | `Received`, `review`, `support`, `View status`, `Back / Exit / Help` | `Reason`, `evidence`, `decision`, `Submit`, `Back / Exit / Help` | `Meet again?`, `respectful?`, `skip`, `Submit or skip`, `Back / Exit / Help` | `Completed`, `cancelled`, `no-show`, `report`, `View date`, `Back / Exit / Help` |
| **Primary Action** | `View status` | `Submit` | `Submit or skip` | `View date` |
| **Acceptance Criteria** | Protects reporter privacy | Allows appeal submission & displays decision | Private to platform/user; skippable | Shows date outcomes; preserves post-date reporting |
| **Unresolved** | Moderation workflow (`PD-020`) | Moderation appeal SLA (`PD-020`) | N/A | N/A |

---

## Workflow 18: Profile (1.068–1.071)
*Flowbook p. 20 | User Stories pp. 37–38*

| Field | 1.068 Me | 1.069 Edit essentials | 1.070 Media manager | 1.071 Profile preview |
|---|---|---|---|---|
| **Objective** | Profile hub: access profile, settings, safety, and preview | Edit essential fields (`Name`, `photo`, `gender`, `preferences`) | Add, reorder, delete photos (1 min, up to 4 slots) | Preview profile as others see it |
| **Required UI** | `Profile`, `settings`, `safety`, `preview`, `Edit profile`, `Back / Exit / Help` | `Name`, `photo`, `gender`, `preferences`, `Save`, `Back / Exit / Help` | `Add`, `reorder`, `delete`, `up to four slots`, `Save`, `Back / Exit / Help` | `How others see you`, `edit`, `Done`, `Back / Exit / Help` |
| **Primary Action** | `Edit profile` | `Save` | `Save` | `Done` |
| **Acceptance Criteria** | Hub links to edit, settings, safety, preview | Validates essentials; saves confirmed changes | Enforces min 1, max 4 slots; post-onboarding media management | Accurate representation of public profile |
| **Unresolved** | N/A | N/A | Which media changes require reverification (`PD-018`) | N/A |

---

## Workflow 19: Optional profile (1.072–1.075)
*Flowbook p. 21 | User Stories pp. 39–40*

| Field | 1.072 About Me | 1.073 Date Vibes | 1.074 Lets Chat | 1.075 Personal details |
|---|---|---|---|---|
| **Objective** | Optionally answer up to 10 About Me prompts or skip | Optionally answer up to 10 Date Vibes prompts or skip | Optionally answer up to 7 Let's Chat prompts or skip | Optionally set occupation, city, language, lifestyle |
| **Required UI** | `Ten optional prompts`, `skip`, `Save`, `Back / Exit / Help` | `Ten optional prompts`, `skip`, `Save`, `Back / Exit / Help` | `Seven optional prompts`, `skip`, `Save`, `Back / Exit / Help` | `Occupation`, `city`, `language`, `lifestyle`, `Save`, `Back / Exit / Help` |
| **Primary Action** | `Save` | `Save` | `Save` | `Save` |
| **Secondary Actions** | `skip` | `skip` | `skip` | `Back / Exit / Help` |
| **Acceptance Criteria** | **All prompts optional & skippable** | **All prompts optional & skippable** | **All prompts optional & skippable** | Optional personal details saved only when confirmed |
| **Unresolved** | Exact prompt copy (`PD-019`) | Exact prompt copy (`PD-019`) | Exact prompt copy (`PD-019`) | Exact lifestyle options (`PD-019`) |

---

## Workflow 20: Settings (1.076–1.079)
*Flowbook p. 22 | User Stories pp. 41–42*

| Field | 1.076 Settings | 1.077 Privacy | 1.078 Notifications | 1.079 Accessibility |
|---|---|---|---|---|
| **Objective** | Settings hub for Privacy, notifications, accessibility, account | Configure visibility, last active, coarse distance, invisible mode | Configure notification categories & quiet hours | Configure reduced motion, text size, contrast, haptics |
| **Required UI** | `Privacy`, `notifications`, `accessibility`, `account`, `Open settings`, `Back / Exit / Help` | `Visibility`, `last active`, `coarse distance`, `invisible mode`, `Save`, `Back / Exit / Help` | `Matches`, `messages`, `date invites`, `promotions`, `quiet hours`, `Save`, `Back / Exit / Help` | `Reduced motion`, `text`, `contrast`, `haptics`, `Save`, `Back / Exit / Help` |
| **Primary Action** | `Open settings` | `Save` | `Save` | `Save` |
| **Acceptance Criteria** | Navigates to sub-settings | Saves privacy prefs; enforces coarse distance | Respects quiet hours & opt-outs | Persists and applies accessibility prefs |

---

## Workflow 21: Account controls (1.080–1.083)
*Flowbook p. 23 | User Stories pp. 43–44*

| Field | 1.080 Blocked list | 1.081 Pause account | 1.082 Export data | 1.083 Delete account |
|---|---|---|---|---|
| **Objective** | View blocked users and unblock with confirmation | Pause account (hide from discovery while retaining existing chats) | Request personal data export after identity confirmation | Understand retention, confirm identity, and delete account (or cancel) |
| **Required UI** | `View`, `unblock with confirmation`, `Manage`, `Back / Exit / Help` | `Hide discovery`, `retain chats`, `Pause`, `Back / Exit / Help` | `Request export`, `identity confirmation`, `Request`, `Back / Exit / Help` | `Explain retention`, `confirm identity`, `cancel`, `Delete`, `Back / Exit / Help` |
| **Primary Action** | `Manage` | `Pause` | `Request` | `Delete` |
| **Acceptance Criteria** | Requires confirmation to unblock | Hides from discovery; retains existing chats | Requires identity confirmation before export | Explains retention; requires identity confirmation; revokes sessions |
| **Unresolved** | N/A | N/A | Export format & delivery (`PD-022`) | Retention policy (`PD-021`) |

---

## Workflow 22: Exit and support (1.084–1.087)
*Flowbook p. 24 | User Stories pp. 45–46*

| Field | 1.084 Unmatch | 1.085 Log out | 1.086 Help center | 1.087 Support ticket |
|---|---|---|---|---|
| **Objective** | Unmatch with optional reason while keeping report available | Confirm or cancel log out | Browse FAQ, contact support, or access safety help | Submit support ticket (category, details) and view status |
| **Required UI** | `Optional reason`, `report remains available`, `Unmatch`, `Back / Exit / Help` | `Confirm`, `cancel`, `Log out`, `Back / Exit / Help` | `FAQ`, `contact support`, `safety help`, `Contact`, `Back / Exit / Help` | `Category`, `details`, `status`, `Submit`, `Back / Exit / Help` |
| **Primary Action** | `Unmatch` | `Log out` | `Contact` | `Submit` |
| **Acceptance Criteria** | Reason optional; reporting remains accessible post-unmatch | Clears local tokens & revokes current refresh session | Provides FAQ, support & safety help | Persists ticket & tracks status |
| **Unresolved** | N/A | N/A | N/A | Support ticket lifecycle/SLA (`PD-023`) |

---

## Workflow 23: Recovery and service (1.088–1.091)
*Flowbook p. 25 | User Stories pp. 47–48*

| Field | 1.088 Offline | 1.089 Service unavailable | 1.090 Update required | 1.091 Premium preview |
|---|---|---|---|---|
| **Objective** | Handle offline state: retry, preserve draft, never use stale location | Handle 5xx/outage: retry, view status, contact support | Prompt forced app update with version notice & store link | View optional research/preview for future paid features (no purchase in R1) |
| **Required UI** | `Retry`, `saved draft`, `no stale location`, `Reconnect`, `Back / Exit / Help` | `Retry`, `status`, `support`, `Retry`, `Back / Exit / Help` | `Version notice`, `store link`, `Update`, `Back / Exit / Help` | `Optional research`, `no purchase`, `core free`, `Back`, `Back / Exit / Help` |
| **Primary Action** | `Reconnect` | `Retry` | `Update` | `Back` |
| **Acceptance Criteria** | Retains safe draft; **no stale location** for discovery | Plain-English outage message; retry & support | Directs to store link when version unsupported | **No purchase in R1**; core dating & safety remain free |

---

## Workflow 24: Shared recovery states (1.092–1.095)
*Flowbook p. 26 | User Stories pp. 49–50*

| Field | 1.092 Loading / pending | 1.093 Error / offline | 1.094 Empty / denied | 1.095 Success / exit |
|---|---|---|---|---|
| **Objective** | Show progress, allow safe cancel, prevent duplicate submissions | Explain failure in plain English, offer retry, retain safe draft | Explain missing data or denied permission and offer alternative | Show confirmation, undo where possible, and clean return |
| **Required UI** | `Progress`, `cancel where safe`, `no duplicate action`, `Wait`, `Back / Exit / Help` | `Explain failure`, `retry`, `retain safe draft`, `Retry`, `Back / Exit / Help` | `Explain missing data or permission`, `alternative`, `Back`, `Back / Exit / Help` | `Confirmation`, `undo where possible`, `return`, `Done`, `Back / Exit / Help` |
| **Primary Action** | `Wait` | `Retry` | `Back` | `Done` |
| **Acceptance Criteria** | Idempotent / no duplicate action on tap | Never show success for failed action; retains safe draft | Never bypasses eligibility/permission; offers alternative | Only shown after confirmed server success |
