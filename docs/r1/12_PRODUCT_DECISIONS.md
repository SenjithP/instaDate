# MeetNow Release 1 — Product Decisions Register (`12_PRODUCT_DECISIONS.md`)

**Document ID:** `12_PRODUCT_DECISIONS`  
**Phase:** Phase 0 — Section 16  
**Status:** All recommendations below are **UNAPPROVED** pending explicit user/product sign-off.

| ID | Stories | Description & Why It Matters | Current Implementation | Options | Recommended Option & Reason | Needed By | Status |
|---|---|---|---|---|---|---|---|
| `PD-001` | `1.001`, `1.003`, `1.004` | **Phone OTP channels:** Which SMS/WhatsApp providers & channel rules apply for `1.003`? | WhatsApp Cloud API (`MOCK_OTP_CODE` in mock mode); no SMS provider | A) Twilio SMS + WhatsApp; B) Firebase Phone Auth + WhatsApp; C) WhatsApp-only | **A (Twilio/MSG91 SMS + WhatsApp)** — `1.003` explicitly requires `OTP channel` choice | Phase 2 | `PENDING` |
| `PD-002` | `1.015`, `1.016` | **Approved age-assurance provider:** Mock provider is forbidden for production R1 | `DevMockKycProvider` unconditionally returns `VERIFIED` | A) Yoti / Persona / Onfido ID+Age; B) Third-party age estimation + ID fallback | **A (Persona/Onfido/Yoti)** — regulatory compliance for `18+` assurance | Phase 4 | `PENDING` |
| `PD-003` | `1.016`–`1.018` | **Accepted identity verification methods & appeal SLA:** What alternate methods & review turnaround apply? | Live gesture selfie only (`faceVerification.service.ts`) | A) Selfie + Gov ID fallback + manual review queue (24h SLA); B) Selfie-only | **A** — satisfies `1.017` `alternate approved method` & `1.018` appeal | Phase 4 | `PENDING` |
| `PD-004` | `1.014` | **Liveness acceptance criteria:** Thresholds for passive/active liveness | Web MediaPipe 1.5s hold; backend `FACE_MATCH_THRESHOLD=0.75` | A) Keep 0.75 + explicit lighting/single-face rules; B) Stricter vendor liveness | **A** for R1 launch, configurable via env | Phase 4 | `PENDING` |
| `PD-005` | `1.021`, `1.022`, `1.088` | **Location accuracy & freshness:** Max GPS age & accuracy meters before `1.022` triggers | `LOCATION_FRESHNESS_MS = 3 * 60_000` (3 min) in `radar.service.ts:18` | A) 3 min freshness & `<= 150 m` accuracy; B) 5 min freshness | **A (3 min / 150 m)** — preserves accurate 3 km boundary | Phase 5 | `PENDING` |
| `PD-006` | `1.024`, `1.025` | **Intention compatibility:** Single vs multi-select; hard filter vs display-only | Pre-Live `1.024`/`1.025` multi-select (max 3 across all 12 R1 options); display + optional filter | A) Multi-select up to 3, display + optional filter; B) Hard compatibility match | **A** — avoids empty 3 km pools while surfacing intent | Phase 6 | `APPROVED` |
| `PD-007` | `1.026` | **Relationship structure & reciprocal prefs:** Exact enum & reciprocal matching rule | Pre-Live `1.026` `Monogamous` / `Non-monogamous` / `Open to either` + mutual compatibility check | A) Monogamous / Non-monogamous / Open to either + reciprocal filter; B) Free text | **A** — structured reciprocal matching | Phase 6 | `APPROVED` |
| `PD-008` | `1.042`, `1.045` | **Date invitation expiration duration:** How long before an unanswered invite expires? | No expiry on `DateInvite` / `Meetup` | A) 2 hours for "Meet now", 24 hours for "Later"; B) Fixed 24 hours | **A** — matches instant vs scheduled dating | Phase 10 | `PENDING` |
| `PD-009` | `1.044` | **Counterproposal limitations:** Max revision rounds before decline/new plan | Unlimited `RESCHEDULE` in `dates` | A) Max 3 revisions per proposal; B) Unlimited | **A (Max 3)** — prevents infinite negotiation loops | Phase 10 | `PENDING` |
| `PD-010` | `1.041` | **Venue provider selection:** Real public venue source (no fabricated venues) | Google Places if key set, else 4 hardcoded fallback venues | A) Google Places API (fail closed with error if unavailable); B) Foursquare + Places | **A (Google Places, no fake fallback)** — satisfies `1.041` | Phase 10 | `PENDING` |
| `PD-011` | `1.050`, `1.051` | **Compass sharing duration:** Max duration before auto-stop (without silent renewal) | 60 min auto-expiry (`matches.service.ts:210`) | A) 60 min max with manual re-enable; B) 30 min max | **A (60 min, manual re-enable)** | Phase 11 | `PENDING` |
| `PD-012` | `1.057` | **Safety contact consent process:** How does a trusted contact confirm consent? | `EmergencyContact` logs `devConfirmUrl` only | A) SMS/WhatsApp opt-in link; B) In-app disclaimer without external opt-in | **A (SMS/WhatsApp opt-in link)** — matches `1.057` `consent` | Phase 12 | `PENDING` |
| `PD-013` | `1.059`, `1.060` | **Emergency delivery provider:** Real SMS/alert dispatch for SOS | `DevLogAlertDispatcher` logs only + client `expo-sms` | A) Twilio SMS to trusted contacts + client native SMS/dial fallback; B) Client-only | **A** — ensures server-side delivery status (`Sent`/`failed`) | Phase 12 | `PENDING` |
| `PD-014` | `1.059`, `1.060` | **Regional emergency options:** Dynamic local emergency number vs hardcoded `112` | Hardcoded `tel:112` in `date-mode/[meetupId].tsx` & `sos.service.ts` | A) Country-code lookup table (112/911/999/100) via ISO country; B) 112 default | **A** — required by `1.059` `"regional emergency options"` | Phase 12 | `PENDING` |
| `PD-015` | `1.061` | **Safety-link expiration:** Max lifetime of `/sos/live/:token` | Active until `CANCELLED`/`RESOLVED` | A) 4 hours auto-expiry unless renewed/cancelled; B) 24 hours | **A (4 hours)** — minimizes stale location exposure | Phase 12 | `PENDING` |
| `PD-016` | `1.058` | **Date-plan sharing expiration:** Default & selectable expiry options | Fixed 24h in Redis (`safety.service.ts:14`) | A) User chooses: End of date / 4h / 24h (revocable anytime); B) Fixed 24h | **A** — matches `1.058` `expiry` + `revoke` UI | Phase 12 | `PENDING` |
| `PD-017` | `1.053` | **Unanswered safety check-in behavior:** Escalation if user ignores 20-min check-in | `proximityJobs.ts:81-85` auto-records `ALL_GOOD` (critical bug) | A) Mark `UNANSWERED`, send 1 follow-up push at +5m, prompt SOS option; B) Auto-alert contact | **A** (no auto-SOS without consent, never auto-record `ALL_GOOD`) | Phase 13 | `PENDING` |
| `PD-018` | `1.070` | **Media changes requiring reverification:** When does editing photos reset `isPhotoVerified`? | Any `profile/edit` media change resets `isPhotoVerified: false` | A) Reset only if primary/all verified photos are removed; B) Reset on any photo change | **A** — avoids punishing users adding slot 2–4 | Phase 15 | `PENDING` |
| `PD-019` | `1.072`–`1.075` | **Exact optional prompt content:** Final copy for 10 About Me, 10 Date Vibes, 7 Let's Chat prompts | Existing prompts in `mediaPromptsSchema.ts` | A) Reuse existing prompt definitions as optional; B) Author new prompt set | **A** — preserves existing UI & translations | Phase 15 | `PENDING` |
| `PD-020` | `1.062`, `1.064`, `1.065` | **Moderation process & SLA:** Automated vs human review & appeal workflow | No moderation queue or appeal workflow | A) Admin moderation queue + automated high-severity flag + 48h appeal SLA; B) Manual email | **A** — required for `1.064` & `1.065` | Phase 14 | `PENDING` |
| `PD-021` | `1.083` | **Data retention policy:** Grace period & legal hold duration after account deletion | Immediate `softDeleteById` + Cloudinary delete | A) 30-day soft-delete grace + safety-record legal retention notice; B) Immediate purge | **A** — matches `1.083` `Explain retention` | Phase 16 | `PENDING` |
| `PD-022` | `1.082` | **Data export format & delivery:** JSON/ZIP download vs emailed link & TTL | Not implemented | A) Async JSON+media ZIP link expiring in 7 days; B) Synchronous JSON download | **A** — handles media + profile cleanly | Phase 16 | `PENDING` |
| `PD-023` | `1.087` | **Support-ticket lifecycle:** Categories, SLA, and notification channel | Not implemented | A) In-app ticket status (`OPEN`/`IN_PROGRESS`/`RESOLVED`) + email updates; B) Email-only | **A** — matches `1.087` `status` field | Phase 17 | `PENDING` |
| `PD-024` | `1.028` | **Radar min/max radius display:** `200–500 m` vs `0–3,000 m` on Radar rings | `MIN_RADAR_METERS=0` (temp) / `500 m` max; UI rings 200m & 500m | A) Support `0–3,000 m` (rings at 500 m / 1.5 km / 3 km) with coarse distance; B) 200–500 m live + 3 km explore | **A** — satisfies strict 3 km R1 specification uniformly | Phase 7 | `APPROVED` |
| `PD-025` | `1.028`, `1.032` | **Live session extension:** Allow mid-session extend or restart-only after 90m expiry? | `POST /discovery/extend` **removed** | A) Restart-only after 90m expiry (matches R1 spec text); B) Keep optional mid-session extend | **A** — **IMPLEMENTED**: `extend` endpoint removed; users must restart after 90m expiry | Phase 7 | `IMPLEMENTED` |
| `PD-026` | `1.057` | **Maximum trusted-contact count:** Should R1 cap trusted contacts (currently hardcoded at 3)? | `safety.service.ts:13` caps at `3` | A) Keep configurable limit of 3; B) Configurable limit of 5; C) Unlimited | **A** (configurable, not hardcoded as spec rule) | Phase 12 | `PENDING` |

---

## Phase Dependency Reconciliation (Phase 0.1)

| Decision ID | Decision | First Affected Phase | Blocking Task | Dependency Type | Can Proceed Without Approval | Required By | Status |
|---|---|---|---|---|---|---|---|
| `PD-001` | Phone OTP channels | Phase 2 | `2.3` SMS provider integration | Hard (for SMS send) | Yes (UI & interface) | Phase 2 | `PENDING` |
| `PD-002` | Age-assurance provider | Phase 4 | `4.2` Vendor integration | Hard (for prod approval) | Yes (adapter & mock removal) | Phase 4 | `PENDING` |
| `PD-003` | Alternate ID & appeal SLA | Phase 4 | `4.4` Appeal workflow | Soft | Yes (queue schema) | Phase 4 | `PENDING` |
| `PD-004` | Liveness criteria | Phase 4 | `4.2` Threshold tuning | Soft | Yes (configurable env) | Phase 4 | `PENDING` |
| `PD-005` | GPS freshness & accuracy | Phase 5 | `5.2` `1.022` stale-GPS gate | Soft (Phase 1 enforces 3 km cap independently) | **Yes for Phase 1** | Phase 5 | `PENDING` |
| `PD-006` | Intention compatibility | Phase 6 | `6.1` Filter logic | Soft | Yes | Phase 6 | `APPROVED` |
| `PD-007` | Relationship structure | Phase 6 | `6.2` Reciprocal filter | Soft | Yes | Phase 6 | `APPROVED` |
| `PD-008` | Invite expiry duration | Phase 10 | `10.2` Expiry job | Soft | Yes (interface) | Phase 10 | `PENDING` |
| `PD-009` | Counterproposal limit | Phase 10 | `10.2` Revision guard | Soft | Yes | Phase 10 | `PENDING` |
| `PD-010` | Venue provider selection | Phase 10 | `10.1` Real venue lookup | Soft (Phase 1 designs provider interface & removes fake fallback) | **Yes for Phase 1** | Phase 10 | `PENDING` |
| `PD-011` | Compass sharing duration | Phase 11 | `11.2` Auto-stop timer | Soft (Phase 1 stops silent 5s renewal) | Yes | Phase 11 | `PENDING` |
| `PD-012` | Contact consent flow | Phase 12 | `12.1` Opt-in dispatch | Hard (for SMS opt-in) | Yes (schema) | Phase 12 | `PENDING` |
| `PD-013` | Emergency delivery provider | Phase 12 | `12.3` Real SOS send | Hard (for live dispatch) | Yes (honest `FAILED` status) | Phase 12 | `PENDING` |
| `PD-014` | Regional emergency numbers | Phase 12 | `12.3` Dynamic `tel:` lookup | Soft | Yes (country lookup table) | Phase 12 | `PENDING` |
| `PD-015` | SOS link expiration | Phase 12 | `12.3` Expiry enforcement | Soft | Yes (field + `410` check) | Phase 12 | `PENDING` |
| `PD-016` | Date-plan share expiry | Phase 12 | `12.2` Expiry selector | Soft | Yes (revoke endpoint) | Phase 12 | `PENDING` |
| `PD-017` | Unanswered check-in policy | Phase 13 | `13.2` Escalation action | Soft (Phase 1 removes `ALL_GOOD` auto-write independently) | **Yes for Phase 1** | Phase 13 | `PENDING` |
| `PD-018` | Media reverification rule | Phase 15 | `15.1` Media manager | Soft | Yes | Phase 15 | `PENDING` |
| `PD-019` | Optional prompt copy | Phase 15 | `15.2` Prompt UI | Soft | Yes (existing copy) | Phase 15 | `PENDING` |
| `PD-020` | Moderation SLA & queue | Phase 14 | `14.2` Report status/appeal | Soft | Yes (schema) | Phase 14 | `PENDING` |
| `PD-021` | Data retention policy | Phase 16 | `16.2` Delete notice | Soft | Yes (persist `exitReason`) | Phase 16 | `PENDING` |
| `PD-022` | Export format & delivery | Phase 16 | `16.2` Export job | Soft | Yes | Phase 16 | `PENDING` |
| `PD-023` | Support-ticket lifecycle | Phase 17 | `17.1` Ticket status | Soft | Yes | Phase 17 | `PENDING` |
| `PD-024` | Radar min/max ring display | Phase 7 | `7.1` Radar UI rings | Soft | Yes (backend enforces `<=3km`) | Phase 7 | `APPROVED` |
| `PD-025` | Live session extension | Phase 7 | `7.4` Extend vs Restart | Soft | Yes | Phase 7 | `APPROVED` |
| `PD-026` | Trusted-contact max count | Phase 12 | `12.1` Contact cap | Soft | Yes | Phase 12 | `PENDING` |
