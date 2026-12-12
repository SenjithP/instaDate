# MeetNow Release 1 — Database Architecture (`05_DATABASE_ARCHITECTURE.md`)

**Document ID:** `05_DATABASE_ARCHITECTURE`  
**Phase:** Phase 0.1 — Task 0.1.4 (Expanded & Audited)  
**Database Engine:** MongoDB + Mongoose `^9.0.0` (L1 `LRUCache` + optional Redis L2)  
**Status:** Technical architecture proposal only — no schema files modified and no migrations executed.

---

## 1. Resolution of Unapproved Product Assumptions

| Assumption Checked | Previous Doc State | Phase 0.1 Corrected Position |
|---|---|---|
| **Live session extension** | Included `extend` as part of 90m session | R1 spec (`1.028`, `1.032`) specifies a **90-minute session with `Restart` after expiry**, NOT mid-session extend. Tracked as **`PD-025`** (unapproved). |
| **Trusted contact max count** | Assumed max `3` | Existing `safety.service.ts:13` limits to `3`, but R1 spec (`1.057`) does not specify a cap. Tracked as **`PD-026`** (unapproved). |
| **Safety tracking expiry** | `SosEvent` had token without expiry | Proposed `SosEvent.expiresAt` + `status` checked **before** rendering any coordinate or location data (`410 Gone` if `REVOKED`/`EXPIRED`/`CANCELLED`). Exact duration tracked under **`PD-015`**. |
| **Participant-specific check-ins** | Single `lastCheckinStatus` field | Replaced with per-participant array `checkIns: [{ userId, dueAt, status, respondedAt }]`. One participant's `ALL_GOOD` **never** sets the other participant's status; unanswered stays `UNANSWERED`. |
| **Optional profile prompts** | Required `about_me`, `date_vibes`, `lets_chat_about` | All three prompt groups + `personalDetails` are nullable/absent by default, independently patchable, partially completable, and skippable. |
| **Independent verification/onboarding** | Mixed flags | Separate authoritative states: `basicDetailsCompletedAt`, `communityRulesAcceptedAt`, `photoVerificationStatus`, `ageAssuranceStatus`, `reviewStatus`, and derived `onboardingComplete` (only true when all required gates pass). |
| **Privacy & exposure boundaries** | Summary only | Explicit Read/Write permissions and field-level projection exclusions defined per entity below. |

---

## 2. Existing Collections Inventory

| Existing Collection / Model | Source File | R1 Disposition |
|---|---|---|
| `User` (`users`) | `backend/src/modules/users/user.model.ts` | `REUSE_WITH_CHANGES` |
| `AuthChallenge` (`authchallenges`) | `backend/src/modules/auth/authChallenge.model.ts` | `REUSE_WITH_CHANGES` |
| `RefreshSession` (`refreshsessions`) | `backend/src/modules/auth/refreshSession.model.ts` | `REUSE_WITH_CHANGES` |
| `KycVerification` (`kycverifications`) | `backend/src/modules/kyc/kyc.model.ts` | `REFACTOR` -> `verificationrecords` |
| `DiscoverySession` (`discoverysessions`) | `backend/src/modules/discovery/discoverySession.model.ts` | `REUSE_WITH_CHANGES` |
| `AreaNotify` (`areanotifies`) | `backend/src/modules/discovery/discoverySession.model.ts` | `KEEP_AS_IS` (add TTL index) |
| `UserLiveLocation` (`userlivelocations`) | `backend/src/modules/radar/radar.model.ts` | `REUSE_WITH_CHANGES` |
| `Swipe` (`swipes`) | `backend/src/modules/discover/swipe.model.ts` | `CONSOLIDATE` / `RETIRE_FROM_R1` |
| `Interest` (`interests`) | `backend/src/modules/interests/interest.model.ts` | `REUSE_WITH_CHANGES` (`15m` TTL + `WITHDRAWN`) |
| `Match` (`matches`) | `backend/src/modules/matches/match.model.ts` | `REUSE_WITH_CHANGES` (persistent; no `EXPIRED`) |
| `Message` (`messages`) | `backend/src/modules/chat/message.model.ts` | `KEEP_AS_IS` |
| `DateInvite` (`dateinvites`) | `backend/src/modules/dates/dateInvite.model.ts` | `CONSOLIDATE` -> `dateplans` |
| `Meetup` (`meetups`) | `backend/src/modules/meetups/meetup.model.ts` | `CONSOLIDATE` -> `dateplans` + `datemodesessions` |
| `EmergencyContact` (`emergencycontacts`) | `backend/src/modules/emergencyContact/emergencyContact.model.ts` | `CONSOLIDATE` -> `trustedcontacts` |
| `TrustedContact` (`trustedcontacts`) | `backend/src/modules/safety/safety.models.ts` | `CONSOLIDATE` -> `trustedcontacts` |
| `BlockReport` (`blockreports`) | `backend/src/modules/safety/safety.models.ts` | `SPLIT` -> `blocks` + `safetyreports` |
| `SafetyEvent` (`safetyevents`) | `backend/src/modules/safety/safety.models.ts` | `CONSOLIDATE` -> `sosevents` / `dateplanshares` |
| `SosEvent` (`sosevents`) | `backend/src/modules/sos/sosEvent.model.ts` | `REUSE_WITH_CHANGES` |

---

## 3. Proposed Consolidated Entity Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ AUTH_CHALLENGE : "verifies via"
    USER ||--o{ REFRESH_SESSION : "holds"
    USER ||--o{ VERIFICATION_RECORD : "submits"
    USER ||--o{ DISCOVERY_SESSION : "starts"
    USER ||--o| USER_LIVE_LOCATION : "updates"
    USER ||--o{ INTEREST : "sends/receives"
    USER ||--o{ MATCH : "participates in"
    MATCH ||--o{ MESSAGE : "contains"
    MATCH ||--o{ DATE_PLAN : "schedules"
    DATE_PLAN ||--o| DATE_MODE_SESSION : "activates"
    DATE_PLAN ||--o{ DATE_PLAN_SHARE : "shared via"
    DATE_PLAN ||--o{ PRIVATE_FEEDBACK : "receives"
    USER ||--o{ TRUSTED_CONTACT : "designates"
    USER ||--o{ SOS_EVENT : "triggers"
    USER ||--o{ SAFETY_REPORT : "files"
    USER ||--o{ BLOCK : "blocks"
    USER ||--o{ SUPPORT_TICKET : "opens"
    USER ||--o{ DATA_EXPORT_REQUEST : "requests"
```

---

## 4. Detailed Entity Specifications (Proposed)

| Entity (`collection`) | Existing Model | Stories | Key Fields, Types, Enums & Defaults | Ownership / Read / Write / Privacy | Indexes, Expiration & Retention |
|---|---|---|---|---|---|
| **User** (`users`) | `User` | `1.001`–`1.004`, `1.009`–`1.012`, `1.019`, `1.024`–`1.027`, `1.068`–`1.083` | `email?`, `emailVerified(false)`, `passwordHash?(select:false)`, `googleId?`, `phoneE164?`, `phoneVerified(false)`, `providers[]`, `displayName`, `dateOfBirth`, `isUnderageBlocked(false)`, `gender`, `interestedIn`, `communityRulesAcceptedAt?`, `communityRulesVersion?`, `photoVerificationStatus('NONE'\|'PENDING'\|'APPROVED'\|'REJECTED'\|'APPEALED')`, `ageAssuranceStatus('NONE'\|'PENDING'\|'ASSURED'\|'FAILED')`, `media[{slotIndex 0..3, publicId, url, type:'image', mimeType, sizeBytes}]` (**1–4**), `prompts?` (optional/nullable), `intentions[]`, `relationshipStructure?`, `reciprocalPreferences[]`, `discoveryFilters{maxDistanceKm:3 (<=3), minAge:18, maxAge, verifiedOnly}`, `privacy{visibility, showLastActive, coarseDistanceOnly, invisibleMode}`, `notifications{matches, messages, dateInvites, promotions, quietHoursEnabled, quietHoursStart, quietHoursEnd}`, `accessibility{reducedMotion, textScale, highContrast, hapticsEnabled}`, `isPaused(false)`, `deletedAt?`, `exitReason?` | Owner: self; Read: public projection omits `email`, `phoneE164`, `dateOfBirth`, `passwordHash`, `pushToken`, exact coords; Write: self via validated endpoints (verification flags server/provider only). Privacy: **HIGH (PII)** | Unique sparse: `email`, `googleId`, `phoneE164`; `2dsphere` on `geoLocation`; compound `{isActive, isPaused, photoVerificationStatus, ageAssuranceStatus}`. Retention: `PD-021`. |
| **AuthChallenge** (`authchallenges`) | `AuthChallenge` | `1.003`–`1.006` | `channel('whatsapp'\|'phone_sms'\|'email'\|'password_reset')`, `target`, `codeHash`, `attempts(0)`, `maxAttempts(5)`, `consumed(false)`, `expiresAt` | Owner: server auth service; Read/Write: server only (never expose `codeHash`). Privacy: **SENSITIVE** | TTL `{expiresAt: 1}, expireAfterSeconds: 0`; `{channel, target, consumed}`. |
| **RefreshSession** (`refreshsessions`) | `RefreshSession` | `1.007`, `1.008`, `1.085` | `userId(ref User)`, `tokenHash(unique)`, `familyId`, `deviceName?`, `platform?`, `userAgent?`, `ipAddress?`, `lastUsedAt`, `revoked(false)`, `revokedAt?`, `expiresAt` | Owner: `userId`; Read: self (omit `tokenHash`); Write: server auth/revoke. Privacy: **SENSITIVE** | Unique `tokenHash`; TTL `{expiresAt: 1}, expireAfterSeconds: 0`; `{userId, revoked}`. |
| **VerificationRecord** (`verificationrecords`) | `KycVerification` | `1.014`–`1.018` | `userId(ref User)`, `type('LIVE_SELFIE'\|'AGE_ASSURANCE')`, `provider`, `status('PENDING'\|'APPROVED'\|'REJECTED'\|'APPEALED')`, `confidence?`, `failureReason?`, `appeal?{reason, evidenceUrls[], submittedAt, reviewedAt, decision, reviewerNotes}`, `reviewedAt?` | Owner: `userId`; Read: self (summary status only) & moderator; Write: server/provider/moderator only. Privacy: **CRITICAL (Biometric/ID)** | `{userId, type, createdAt:-1}`. Retention: `PD-021` (never retain raw selfie longer than required). |
| **DiscoverySession** (`discoverysessions`) | `DiscoverySession` | `1.020`, `1.027`, `1.028`, `1.032` | `userId`, `vibe`, `activity?`, `availabilityWindow('NOW'\|'15M'\|'30M'\|'60M')`, `isActive(true)`, `expiresAt` (**90m from start**), `warned10Min(false)`, `stoppedAt?` | Owner: `userId`; Read: self; Write: self (`start`/`stop`/`restart`) & sweep job. Privacy: **INTERNAL** | `{userId, isActive, expiresAt}`; expires after 90m (`extend` pending `PD-025`). |
| **UserLiveLocation** (`userlivelocations`) | `UserLiveLocation` | `1.021`, `1.022`, `1.028` | `userId(unique)`, `fuzzedLat`, `fuzzedLng`, `exactLat(select:false)`, `exactLng(select:false)`, `accuracyMeters?`, `geohash`, `capturedAt`, `updatedAt` | Owner: `userId`; Read: server only (`exactLat/Lng` NEVER returned to other users); Write: self. Privacy: **CRITICAL (Precise Geo)** | Unique `userId`; `geohash`; freshness check (`PD-005`). |
| **Interest** (`interests`) | `Interest` | `1.029`, `1.033`–`1.035` | `fromUserId`, `toUserId`, `status('PENDING'\|'ACCEPTED'\|'SKIPPED'\|'WITHDRAWN'\|'EXPIRED')`, `expiresAt` (**15m**), `respondedAt?` | Owner: `fromUserId` (send/withdraw) & `toUserId` (accept/skip); Read: both parties only. Privacy: **PRIVATE** | `{fromUserId, toUserId, status}`; `{status, expiresAt}`. |
| **Match** (`matches`) | `Match` | `1.036`–`1.039`, `1.050`–`1.051`, `1.084` | `users[2]`, `userPairKey(unique)`, `status('ACTIVE'\|'UNMATCHED')`, `unmatchedBy?`, `unmatchedAt?`, `unmatchReason?`, `mutedBy[]`, `compassConsent: Map<userId, {enabled, consentedAt, expiresAt}>` | Owner: participants in `users[]`; Read/Write: participants only. **No `EXPIRED` status** (matches persist remotely). Privacy: **PRIVATE** | Unique `userPairKey`; `{users, status}`. |
| **Message** (`messages`) | `Message` | `1.038` | `matchId`, `senderId`, `text`, `readBy[]`, `safetyWarning(false)`, `safetyReason?`, `createdAt` | Owner: match participants; Read: participants (plus reporter-scoped excerpt on report); Write: sender while match `ACTIVE` & unblocked. Privacy: **PRIVATE** | `{matchId, createdAt:-1}`. |
| **DatePlan** (`dateplans`) | `DateInvite` + `Meetup` | `1.040`–`1.049`, `1.067` | `matchId`, `users[2]`, `proposerId`, `status('PROPOSED'\|'COUNTERED'\|'CONFIRMED'\|'DECLINED'\|'EXPIRED'\|'CANCELLED'\|'COMPLETED'\|'NO_SHOW')`, `version(Number)`, `scheduledFor`, `activity`, `budgetTier?`, `venue{provider, externalId, name, address, lat, lng, hours?, accessibility?, verifiedStatus}`, `approvals: Map<userId,{approved, version, approvedAt}>`, `revisionCount`, `arrivalStatus: Map<userId,{status:'NONE'\|'EN_ROUTE'\|'ARRIVED'\|'CANCELLED', updatedAt}>`, `expiresAt` | Owner: `users[]`; Read/Write: participants only; optimistic lock on `version` prevents concurrent split-brain. Privacy: **PRIVATE** | `{matchId, status, scheduledFor}`; `{users, status, scheduledFor:-1}`; expiry per `PD-008`. |
| **DateModeSession** (`datemodesessions`) | `Meetup` (active fields) | `1.052`–`1.055` | `datePlanId(unique)`, `matchId`, `users[2]`, `startedByUserId`, `startedAt`, `status('ACTIVE'\|'ENDED')`, `checkIns[{userId, dueAt, status:'PENDING'\|'ALL_GOOD'\|'NEED_HELP'\|'UNANSWERED', respondedAt?}]`, `endedByUserId?`, `endedAt?`, `reachedHomeSafely?` | Owner: `users[]` (each participant owns their own `checkIns` entry & `reachedHomeSafely`); Write: **explicit start/end only**. Privacy: **HIGH (Safety)** | Unique `datePlanId`; `{status, 'checkIns.dueAt'}`. |
| **PrivateFeedback** (`privatefeedbacks`) | `DateInvite.feedbacks` | `1.066` | `datePlanId`, `userId`, `meetAgain?`, `respectful?`, `skipped(false)`, `createdAt` | Owner: `userId`; Read: self & aggregate internal safety only (**never shown to partner**). Privacy: **CONFIDENTIAL** | Unique `{datePlanId, userId}`. |
| **TrustedContact** (`trustedcontacts`) | `EmergencyContact` + `TrustedContact` | `1.056`–`1.058` | `userId`, `name`, `phoneE164`, `relation?`, `consentStatus('PENDING'\|'CONFIRMED'\|'DECLINED'\|'REVOKED')`, `consentToken?`, `confirmedAt?` | Owner: `userId`; Read/Write: self (token confirm public one-time). Cap unspecified (`PD-026`). Optional for discovery. Privacy: **HIGH (PII)** | `{userId, consentStatus}`; unique sparse `consentToken`. |
| **DatePlanShare** (`dateplanshares`) | Redis key `safety:share:*` | `1.058`, `1.061` | `datePlanId`, `userId`, `contactId`, `shareToken(unique)`, `status('ACTIVE'\|'REVOKED'\|'EXPIRED')`, `expiresAt`, `revokedAt?` | Owner: `userId`; Read: token holder **only while `ACTIVE` & `< expiresAt`** (`410` otherwise). Privacy: **HIGH (Safety)** | Unique `shareToken`; `{userId, status, expiresAt}` (`PD-016`). |
| **SosEvent** (`sosevents`) | `SosEvent` + `SafetyEvent` | `1.059`–`1.061` | `userId`, `dateModeSessionId?`, `trackingToken(unique)`, `status('ACTIVE'\|'CANCELLED'\|'RESOLVED'\|'EXPIRED')`, `deliveryStatus('PENDING'\|'SENT'\|'FAILED'\|'OFFLINE_SMS')`, `deliveryAttempts[{channel, status, error?, at}]`, `latestLat`, `latestLng`, `locationHistory[]`, `expiresAt`, `cancelledAt?` | Owner: `userId`; Read: token holder **only while `ACTIVE` & `< expiresAt`** (`410` otherwise); no hardcoded fallback coords. Privacy: **CRITICAL (Emergency)** | Unique `trackingToken`; `{userId, status}`; expiry `PD-015`. |
| **Block** (`blocks`) | `BlockReport` (split) | `1.063`, `1.080` | `actorUserId`, `targetUserId`, `createdAt` | Owner: `actorUserId`; Read: self (list) & server guard (both directions); Write: self. **Decoupled from `SafetyReport`.** Privacy: **PRIVATE** | Unique `{actorUserId, targetUserId}`; `{targetUserId}`. |
| **SafetyReport** (`safetyreports`) | `BlockReport` (split) | `1.062`, `1.064`, `1.065`, `1.084` | `reporterUserId`, `reportedUserId`, `matchId?`, `datePlanId?`, `reason`, `details?`, `evidenceUrls[]`, `status('RECEIVED'\|'UNDER_REVIEW'\|'RESOLVED'\|'APPEALED')`, `appeal?{reason, evidenceUrls[], decision?, submittedAt}` | Owner: `reporterUserId` & moderation; **reported user never sees reporter identity**. Works post-unmatch. Privacy: **CRITICAL (Safety)** | `{reporterUserId, createdAt:-1}`; `{status, createdAt:-1}`. |
| **SupportTicket** (`supporttickets`) | None (`NEW`) | `1.086`, `1.087`, `1.010` | `userId?`, `category`, `details`, `status('OPEN'\|'IN_PROGRESS'\|'RESOLVED'\|'CLOSED')`, `createdAt`, `updatedAt` | Owner: `userId` & support agents. Privacy: **PRIVATE** | `{userId, status, createdAt:-1}`. |
| **DataExportRequest** (`dataexportrequests`) | None (`NEW`) | `1.082` | `userId`, `status('REQUESTED'\|'PROCESSING'\|'READY'\|'EXPIRED'\|'FAILED')`, `identityConfirmedAt`, `downloadUrl?`, `expiresAt?` | Owner: `userId`; requires fresh identity confirmation before queueing. Privacy: **HIGH (PII)** | `{userId, status, createdAt:-1}` (`PD-022`). |

---

## 5. Detailed Collection Consolidation & Migration Strategy (Proposal Only)

*(Do NOT execute migrations or create executable scripts during Phase 0.1.)*

### 5.1 Field-Level Mapping
1. **`users`:** Map `isPhotoVerified` -> `photoVerificationStatus='APPROVED'` (if `true`) else `'NONE'`; clamp `discoveryFilters.maxDistanceKm = Math.min(val, 3)`; preserve existing `media` (`1..4` slots) and `prompts` (nullable); initialize `communityRulesAcceptedAt=null` and `ageAssuranceStatus='NONE'` (existing mock KYC records must **not** auto-grant `ageAssuranceStatus='ASSURED'`).
2. **`interests`:** Clamp `expiresAt` of active `PENDING` interests to `min(existing.expiresAt, createdAt + 15m)`; map legacy `Swipe(LIKE)` only if R1 Explore wants backfill, else archive.
3. **`matches`:** Map `PENDING_DATE`/`INVITE_SENT`/`CONFIRMED` -> `ACTIVE`; keep `UNMATCHED` -> `UNMATCHED`; archive legacy `EXPIRED` matches separately (do not silently drop history); unset `firstMessageExpiresAt`.
4. **`dateinvites` + `meetups` -> `dateplans` + `datemodesessions`:**
   - `DateInvite` (`PENDING` -> `PROPOSED`, `ACCEPTED` -> `CONFIRMED`, `DECLINED` -> `DECLINED`, `RESCHEDULED` -> `COUNTERED`).
   - `Meetup` (`PENDING_CONFIRMATION` -> `PROPOSED`, `DATE_MODE_ACTIVE` -> `CONFIRMED` + `DateModeSession(ACTIVE)`, `COMPLETED` -> `COMPLETED` + `DateModeSession(ENDED)`, `CANCELLED` -> `CANCELLED`).
   - Conflicting active `DateInvite` and `Meetup` for the same `matchId` preserve both as separate `DatePlan` documents tagged with `legacySource`.
5. **`emergencycontacts` + `safety.trustedcontacts` -> `trustedcontacts`:** Deduplicate by `(userId, normalized phoneE164)`; preserve `consentConfirmed=true` -> `consentStatus='CONFIRMED'`, else `'PENDING'`.
6. **`safety.blockreports` -> `blocks` + `safetyreports`:** Insert `Block` whenever `isBlocked=true`; insert `SafetyReport` whenever `reason` is non-empty (`status='RECEIVED'`).
7. **`sosevents` + `safety.safetyevents` -> `sosevents`:** Copy `SOS` records with `deliveryStatus='UNKNOWN_LEGACY'` (never fabricate `'SENT'`); set explicit `expiresAt` for any stale `ACTIVE` legacy SOS events.

### 5.2 Migration Ordering, Idempotency & Reconciliation
1. **Order:** (1) Additive `users` fields & indexes -> (2) `verificationrecords` -> (3) `trustedcontacts` -> (4) `blocks` + `safetyreports` -> (5) `interests` & `matches` -> (6) `dateplans` + `datemodesessions` + `privatefeedbacks` -> (7) `sosevents` + `dateplanshares`.
2. **Idempotency:** Every backfill uses deterministic upsert keys (`legacySourceId` unique sparse index) so re-running never duplicates records.
3. **Pre-/Post-Migration Reconciliation:** Compare row counts, orphaned foreign keys, active match counts, and block counts before and after; halt rollout on any discrepancy `> 0`.
4. **Unknown / Incomplete Records:** Quarantine malformed legacy records with `migrationWarnings[]` rather than silently dropping or fabricating defaults.
5. **Rollback Plan:** Legacy collections remain read-only/intact through Phase 19. Rollback decision points: any count mismatch, >0% block/eligibility bypass, or API 5xx spike -> revert app to dual-read legacy flag & verify via pre-migration snapshot.
6. **Legacy Module Retirement Prerequisites:** All frontend callers migrated, 0 traffic on legacy routes (`/api/v1/discover`, `/api/v1/dates`, `/api/v1/emergency-contact`, `/api/v1/premium` paid endpoints) for full QA regression cycle, and Phase 19 test suite green.
