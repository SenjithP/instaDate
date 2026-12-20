# Database Consolidation and Migration Plan

## Overview

This document describes the migration from legacy collections to the new consolidated canonical collections as defined in [05_DATABASE_ARCHITECTURE.md](./05_DATABASE_ARCHITECTURE.md).

**Baseline Commit:** `57e17f1` (Phase 1A start)

## Implementation Progress

### Phase 1A Tasks Completed <!-- TASKS 1.15-1.18 -->

#### ✅ Task 1.15: DB Consolidation - Canonical Models Created
The following canonical model files have been implemented with full Mongoose schemas, TypeScript types, and sparse unique indexes on `legacySourceId`:

| Collection | Model File | Repository File | Status |
|------------|------------|-----------------|--------|
| `dateplans` | `backend/src/modules/dates/datePlan.model.ts` | `backend/src/modules/dates/datePlan.repository.ts` | ✅ DONE |
| `datemodesessions` | `backend/src/modules/dates/dateModeSession.model.ts` | `backend/src/modules/dates/dateModeSession.repository.ts` | ✅ DONE |
| `trustedcontacts` | `backend/src/modules/safety/trustedContact.model.ts` | `backend/src/modules/safety/trustedContact.repository.ts` | ✅ DONE |
| `safetyreports` | `backend/src/modules/safety/safetyReport.model.ts` | `backend/src/modules/safety/safetyReport.repository.ts` | ✅ DONE |
| `blocks` | `backend/src/modules/safety/block.model.ts` | `backend/src/modules/safety/block.repository.ts` | ✅ DONE |
| `verificationrecords` | `backend/src/modules/kyc/verificationRecord.model.ts` | `backend/src/modules/kyc/verificationRecord.repository.ts` | ✅ DONE |

#### ✅ Task 1.16: Safety Split - Independent Block & SafetyReport
- **Legacy:** `BlockReportModel` (coupled block + report in single document)
- **New:** `BlockModel` and `SafetyReportModel` as independent collections
- Implementation: Updated `safety.repository.ts` to use new independent models
- Service layer: New `report()` and `block()` methods in `safety.service.ts`, legacy `reportAndBlock()` preserved for backward compatibility
- Routes: Added `/api/v1/safety/report` and `/api/v1/safety/block` endpoints

#### ✅ Task 1.18: Migration Document Created
This document provides the complete migration strategy with:
- Legacy-to-canonical collection mappings
- Field-by-field transformation specifications
- Idempotent migration pattern using sparse unique indexes
- Compatibility layer for dual-read/dual-write period
- Rollback procedures

#### Implementation Notes
- Legacy models preserved with `_Legacy` suffix in `safety.models.ts` for migration scripts
- Sparse unique indexes on `legacySourceId` enable idempotent re-runs
- TypeScript compilation passes with no errors (`tsc --noEmit`)

---

## Legacy Collections → Canonical Collections Mapping

---

## Legacy Collections → Canonical Collections Mapping

| Legacy Collection | Canonical Collection | Model File | Repository File |
|-------------------|---------------------|------------|-----------------|
| `dateinvites` | `dateplans` | `backend/src/modules/dates/datePlan.model.ts` | `backend/src/modules/dates/datePlan.repository.ts` |
| `meetups` | `datemodesessions` | `backend/src/modules/dates/dateModeSession.model.ts` | `backend/src/modules/dates/dateModeSession.repository.ts` |
| `emergencycontacts` + `safety.trustedcontacts` | `trustedcontacts` | `backend/src/modules/safety/trustedContact.model.ts` | `backend/src/modules/safety/trustedContact.repository.ts` |
| `safety.blockreports` | `blocks` + `safetyreports` | `backend/src/modules/safety/block.model.ts` + `backend/src/modules/safety/safetyReport.model.ts` | `backend/src/modules/safety/block.repository.ts` + `backend/src/modules/safety/safetyReport.repository.ts` |
| `kycverifications` | `verificationrecords` | `backend/src/modules/kyc/verificationRecord.model.ts` | `backend/src/modules/kyc/verificationRecord.repository.ts` |

---

## Migration Strategy: Idempotent with legacySource/legacySourceId

Each canonical document includes optional fields:
- `legacySource`: String identifying the source collection (e.g., "dateinvite", "meetup", "blockreport")
- `legacySourceId`: Original document `_id` from the legacy collection

**Sparse Unique Indexes** on `legacySource_1_legacySourceId_1` ensure idempotent migration — re-running the migration will skip already-migrated documents.

---

## Per-Collection Migration Details

### 1. DateInvites + Meetups → DatePlans + DateModeSessions

#### Source Collections
- `dateinvites`: Documents with status `PENDING`, `COUNTERED`, `CONFIRMED`, `DECLINED`, `EXPIRED`, `CANCELLED`
- `meetups`: Documents with status `ACTIVE`, `ENDED`

#### Target Collections
- `dateplans`: Status `PROPOSED`, `COUNTERED`, `CONFIRMED`, `DECLINED`, `EXPIRED`, `CANCELLED`, `COMPLETED`, `NO_SHOW`
- `datemodesessions`: Status `ACTIVE`, `ENDED`

#### Status Mapping
| Legacy (dateinvite) | Canonical (dateplan) |
|---------------------|----------------------|
| `PENDING` | `PROPOSED` |
| `COUNTERED` | `COUNTERED` |
| `CONFIRMED` | `CONFIRMED` |
| `DECLINED` | `DECLINED` |
| `EXPIRED` | `EXPIRED` |
| `CANCELLED` | `CANCELLED` |

| Legacy (meetup) | Canonical (datemodesession) |
|-----------------|----------------------------|
| `ACTIVE` | `ACTIVE` |
| `ENDED` | `ENDED` |

#### Field Mapping

**DateInvite → DatePlan**
```typescript
{
  // Core
  legacySource: "dateinvite",
  legacySourceId: dateinvite._id,
  
  // Direct mapping
  matchId: dateinvite.matchId,
  proposerUserId: dateinvite.proposerUserId,
  responderUserId: dateinvite.responderUserId,
  status: mappedStatus, // see table above
  proposedActivity: dateinvite.proposedActivity,
  proposedVenue: dateinvite.proposedVenue ? {
    name: dateinvite.proposedVenue.name,
    address: dateinvite.proposedVenue.address,
    coordinates: dateinvite.proposedVenue.coordinates ? {
      type: "Point",
      coordinates: dateinvite.proposedVenue.coordinates // [lng, lat]
    } : undefined
  } : undefined,
  proposedStartAt: dateinvite.proposedStartAt,
  proposedEndAt: dateinvite.proposedEndAt,
  counterProposal: dateinvite.counterProposal ? {
    activity: dateinvite.counterProposal.activity,
    venue: dateinvite.counterProposal.venue ? { ... } : undefined,
    startAt: dateinvite.counterProposal.startAt,
    endAt: dateinvite.counterProposal.endAt,
    proposedByUserId: dateinvite.counterProposal.proposedByUserId
  } : undefined,
  approvals: {
    proposer: dateinvite.approvals?.proposer ?? "PENDING",
    responder: dateinvite.approvals?.responder ?? "PENDING"
  },
  revision: dateinvite.revision ?? 1,
  expiresAt: dateinvite.expiresAt,
  
  // Legacy tracking
  legacyInviteId: dateinvite._id,
  legacyMeetupId: null // will be linked if meetup exists for same match
}
```

**Meetup → DateModeSession**
```typescript
{
  legacySource: "meetup",
  legacySourceId: meetup._id,
  
  matchId: meetup.matchId,
  datePlanId: <find matching dateplan by matchId + legacyMeetupId>,
  status: mappedStatus, // ACTIVE | ENDED
  checkIns: {
    [meetup.participants[0]]: {
      status: "PENDING",
      respondedAt: null
    },
    [meetup.participants[1]]: {
      status: "PENDING",
      respondedAt: null
    }
  },
  reachedHome: [],
  endedAt: meetup.status === "ENDED" ? meetup.endedAt : undefined,
  endedByUserId: meetup.status === "ENDED" ? meetup.endedByUserId : undefined
}
```

#### Migration Logic
1. Iterate all `dateinvites`, create `dateplans` with `legacySource="dateinvite"`
2. Iterate all `meetups`, create `datemodesessions` with `legacySource="meetup"`
3. Link `datemodesession.datePlanId` by finding `dateplan` with same `matchId` and `legacyMeetupId` reference
4. For confirmed dateplans without meetups, create empty `datemodesession` on first date-mode activation

### 2. EmergencyContacts + Safety.TrustedContacts → TrustedContacts

#### Source Collections
- `emergencycontacts`: User-defined emergency contacts (name, phone, relationship)
- `safety.trustedcontacts`: Trusted contacts with consent flow (consentStatus, phoneE164, consentToken)

#### Target Collection
- `trustedcontacts`: Unified model with consent flow

#### Field Mapping

**EmergencyContact → TrustedContact**
```typescript
{
  legacySource: "emergencycontact",
  legacySourceId: emergencyContact._id,
  
  userId: emergencyContact.userId,
  name: emergencyContact.name,
  phoneE164: normalizePhone(emergencyContact.phone), // convert to E.164
  relationship: emergencyContact.relationship,
  consentStatus: "CONFIRMED", // legacy emergency contacts are pre-consented
  consentToken: null,
  consentConfirmedAt: emergencyContact.createdAt,
  // note: phoneE164 unique index per user - handle duplicates by keeping first
}
```

**Safety.TrustedContact → TrustedContact**
```typescript
{
  legacySource: "safety.trustedcontact",
  legacySourceId: trustedContact._id,
  
  userId: trustedContact.userId,
  name: trustedContact.name,
  phoneE164: trustedContact.phoneE164,
  relationship: trustedContact.relationship,
  consentStatus: trustedContact.consentStatus,
  consentToken: trustedContact.consentToken,
  consentConfirmedAt: trustedContact.consentConfirmedAt,
  consentRevokedAt: trustedContact.consentRevokedAt
}
```

#### Conflict Resolution
- If both collections have same `userId` + `phoneE164`, keep the `safety.trustedcontact` (has consent flow)
- `phoneE164` is unique per user via partial unique index (`partialFilterExpression: { phoneE164: { $type: 'string' } }`) — historical `phone`-only records are preserved and duplicates skipped with warning log

### 3. Safety.BlockReports → Blocks + SafetyReports

#### Source Collection
- `safety.blockreports`: Combined block + report documents

#### Target Collections
- `blocks`: Pure block relationship (actorUserId → targetUserId)
- `safetyreports`: Pure safety report (reporterUserId → reportedUserId)

#### Field Mapping

**BlockReport → Block** (when block action occurred)
```typescript
{
  legacySource: "blockreport",
  legacySourceId: blockReport._id,
  
  actorUserId: blockReport.blockedByUserId, // user who initiated block
  targetUserId: blockReport.blockedUserId,  // user who was blocked
  reason: blockReport.blockReason
}
```

**BlockReport → SafetyReport** (when report action occurred)
```typescript
{
  legacySource: "blockreport",
  legacySourceId: blockReport._id,
  
  reporterUserId: blockReport.reportedByUserId, // user who filed report
  reportedUserId: blockReport.reportedUserId,   // user who was reported
  matchId: blockReport.matchId,
  datePlanId: blockReport.datePlanId,
  reason: blockReport.reportReason,
  details: blockReport.reportDetails,
  evidenceUrls: blockReport.evidenceUrls ?? [],
  status: mapReportStatus(blockReport.reportStatus), // RECEIVED | UNDER_REVIEW | RESOLVED | APPEALED | APPEAL_DECIDED
  appeal: blockReport.appeal ? { ... } : undefined
}
```

#### Report Status Mapping
| Legacy | Canonical |
|--------|-----------|
| `RECEIVED` | `RECEIVED` |
| `UNDER_REVIEW` | `UNDER_REVIEW` |
| `RESOLVED` | `RESOLVED` |
| `APPEALED` | `APPEALED` |
| `APPEAL_DECIDED` | `APPEAL_DECIDED` |

#### Key Architectural Change (Task 1.16)
**Before:** Block and Report were coupled in single `BlockReport` document
**After:** Separate `Block` and `SafetyReport` collections — fully decoupled

A single legacy `BlockReport` may produce:
- One `Block` document (if block action present)
- One `SafetyReport` document (if report action present)
- Both (if both actions present)
- Neither (edge case: log warning)

### 4. KYCVerifications → VerificationRecords

#### Source Collection
- `kycverifications`: Verification records with type `LIVE_SELFIE` | `AGE_ASSURANCE`

#### Target Collection
- `verificationrecords`: Extended with appeal flow

#### Field Mapping
```typescript
{
  legacySource: "kycverification",
  legacySourceId: kycVerification._id,
  
  userId: kycVerification.userId,
  type: kycVerification.type, // LIVE_SELFIE | AGE_ASSURANCE
  status: mapStatus(kycVerification.status), // PENDING | APPROVED | REJECTED | APPEALED
  submittedAt: kycVerification.submittedAt,
  reviewedAt: kycVerification.reviewedAt,
  decision: kycVerification.decision,
  reviewerNotes: kycVerification.reviewerNotes,
  mediaUrls: kycVerification.mediaUrls ?? [],
  meta: kycVerification.meta ?? {}
}
```

#### Status Mapping
| Legacy | Canonical |
|--------|-----------|
| `PENDING` | `PENDING` |
| `APPROVED` | `APPROVED` |
| `REJECTED` | `REJECTED` |
| `APPEALED` | `APPEALED` |

#### Appeal Handling
- Legacy `kycverifications` did not have appeal subdoc
- New `verificationrecords` support appeal — legacy records start without appeal
- If legacy status was `APPEALED`, create appeal subdoc with available data

---

## Migration Scripts

### File Locations
```
backend/scripts/migrate/
├── 01-dateplans-datemodesessions.ts
├── 02-trustedcontacts.ts
├── 03-blocks-safetyreports.ts
├── 04-verificationrecords.ts
└── run-all.ts
```

### Common Migration Pattern
```typescript
// Pseudocode for each migration script
async function migrate() {
  if (!isDatabaseEnabled()) {
    console.log("Mock DB mode - skipping migration");
    return;
  }
  
  const legacyCollection = db.collection("legacy_collection");
  const canonicalModel = CanonicalModel;
  
  const cursor = legacyCollection.find({});
  
  for await (const legacyDoc of cursor) {
    const canonicalDoc = transform(legacyDoc);
    
    try {
      await canonicalModel.create(canonicalDoc);
      console.log(`Migrated ${legacyDoc._id}`);
    } catch (err) {
      if (err.code === 11000 && err.keyPattern?.legacySource) {
        console.log(`Skipped duplicate ${legacyDoc._id}`);
      } else {
        console.error(`Failed ${legacyDoc._id}:`, err);
      }
    }
  }
}
```

---

## Compatibility Layer

### Dual-Write Period
During migration, both legacy and canonical collections accept writes. Use feature flag:
- `USE_CANONICAL_MODELS=true` — new code writes to canonical
- Legacy code continues writing to legacy collections

### Read Strategy
Repositories check both collections during transition:
```typescript
async function findById(id: string) {
  // Try canonical first
  const canonical = await CanonicalModel.findById(id);
  if (canonical) return mapDoc(canonical);
  
  // Fallback to legacy
  const legacy = await LegacyModel.findById(id);
  if (legacy) return mapLegacyDoc(legacy);
  
  return null;
}
```

### API Compatibility
- Existing REST endpoints unchanged — repositories abstract the data source
- Socket.IO events unchanged — service layer uses repositories
- No breaking changes to public API contracts

---

## Rollback Plan

1. **Disable canonical writes** — set `USE_CANONICAL_MODELS=false`
2. **Legacy collections untouched** — migration only reads, never deletes legacy data
3. **Canonical collections can be dropped** — `db.dateplans.drop()`, etc.
4. **Feature flag revert** — single config change restores legacy-only behavior

---

## Validation Checklist

### Pre-Migration
- [ ] Baseline commit tagged: `pre-consolidation-migration`
- [ ] Backup all legacy collections: `mongodump --collection=dateinvites,meetups,...`
- [ ] Verify sparse unique indexes created on canonical collections

### During Migration
- [ ] Run each migration script in order (01 → 04)
- [ ] Log counts: legacy vs canonical document counts match
- [ ] Verify `legacySource` + `legacySourceId` populated correctly
- [ ] Check for duplicate key errors (should be idempotent skips)

### Post-Migration
- [ ] Enable `USE_CANONICAL_MODELS=true` in staging
- [ ] Run full test suite: `npm test`
- [ ] Verify API endpoints return expected data
- [ ] Spot-check 10+ documents per collection for field accuracy
- [ ] Verify unique indexes working (attempt duplicate insert → error)

### Rollback Verification
- [ ] Disable canonical flag
- [ ] Confirm legacy endpoints work
- [ ] No data loss in legacy collections

---

## Timeline

| Phase | Duration | Tasks |
|-------|----------|-------|
| Prep | 1 day | Create migration scripts, test in dev |
| Staging Migration | 2 hours | Run scripts, validate counts |
| Staging Validation | 1 day | Run tests, spot-check data |
| Production Migration | 2 hours | Run scripts during maintenance window |
| Production Validation | 4 hours | Monitor, verify, smoke tests |
| Dual-Write Period | 1 week | Both systems active, monitor for issues |
| Legacy Cleanup | 1 day | Drop legacy collections after confirmation |

---

## Risk Mitigation

| Risk | Mitigation |
|------|------------|
| Data loss | Migration only reads legacy, never deletes; full backups before start |
| Duplicate migration | Sparse unique indexes on `legacySource` + `legacySourceId` |
| Status mapping errors | Unit tests for each mapping function; spot-check post-migration |
| Performance impact | Run during low-traffic; use cursor batching (100 docs/batch) |
| API breakage | Repository abstraction layer hides collection changes |
| Incomplete migration | Post-migration count validation; legacy fallback reads |

---

## Related Documents
- [05_DATABASE_ARCHITECTURE.md](./05_DATABASE_ARCHITECTURE.md) — Canonical schema definitions
- [09_MASTER_DEVELOPMENT_CHECKLIST.md](./09_MASTER_DEVELOPMENT_CHECKLIST.md) — Tasks 1.15, 1.16, 1.18
- [state-machines/04_SAFETY_MODERATION_ACCOUNT_RECOVERY.md](./state-machines/04_SAFETY_MODERATION_ACCOUNT_RECOVERY.md) — State machine definitions

---

## Historical Interest `pairKey` Compatibility & Index Migration (`P1-R1`)

### Root Cause
`InterestModel` (`backend/src/modules/interests/interest.model.ts`) enforces one active `PENDING` interest per canonical user pair (`[fromUserId, toUserId].sort().join(':')`). Historical `PENDING` documents inserted without `pairKey` previously caused MongoDB `E11000 duplicate key error { pairKey: null }` when running `syncIndexes()`.

### Safe Migration & Index Strategy
1. **Partial Index Guard:** `InterestModel` defines `{ pairKey: 1 }` with `{ unique: true, partialFilterExpression: { status: 'PENDING', pairKey: { $type: 'string' } } }`.
2. **Three-Phase Idempotent Backfill & Reconciliation (`migrateHistoricalInterests` in `backend/src/scripts/migrateR1Collections.ts`):**
   - Supports `--dry-run` (computes exact counts without modifying data).
   - **Phase 1 (Conflict Resolution First):** Expires all `PENDING` records with `expiresAt <= now`, all `PENDING` records for pairs with an active match (`status` not in `EXPIRED` / `UNMATCHED`), and all non-keeper duplicate/reciprocal `PENDING` conflicts (`status: 'EXPIRED'`, backfilling canonical `pairKey`).
   - **Phase 1.5 (Staged Rekeying / Vacate Invalid Existing Keys):** Unsets `pairKey` (`$unset: { pairKey: 1 }`) on surviving `PENDING` keepers that currently hold an invalid/swapped/cyclic existing `pairKey` (e.g. `"k:l"` <-> `"m:n"` or 3-way cycles), removing them from `pairKey_1` (`pairKey: { $type: 'string' }`) without dropping the index or expiring valid interests.
   - **Phase 2 (Keeper & Terminal Backfill):** Backfills canonical `pairKey` on surviving `PENDING` keepers (`pairKey: { $exists: false }`) and terminal records (`ACCEPTED`, `SKIPPED`, `EXPIRED`, `WITHDRAWN`) without deleting historical documents or fabricating `ACCEPTED` consent/matches.
   - **Optimistic Concurrency & Resume Safety:** Every `updateOne` filters by `_id`, `status`, and the observed `pairKey` state (`$exists: false` or exact `rawPairKey`) so concurrent changes are never overwritten and an interrupted run can be safely resumed.
3. **Execution Sequence & Recovery:**
   1. Preflight dry-run (`runR1Migration({ dryRun: true })` / `migrateHistoricalInterests({ dryRun: true })`)
   2. Execute two-phase backfill & conflict resolution (`migrateHistoricalInterests({ dryRun: false })`)
   3. Synchronize indexes (`npm run sync-indexes`, which runs `migrateHistoricalInterests` preflight before `InterestModel.syncIndexes()`)
   4. Re-run `migrateHistoricalInterests({ dryRun: false })` to confirm `wouldModify === 0` and `modified === 0` (if interrupted, re-run steps 2–4).

---

## Durable Shared Date-Plan Links (`P1-R2`, `1.14`)
- **Model:** `SharedDateLinkModel` (`backend/src/modules/safety/sharedDateLink.model.ts`, collection `shareddatelinks`)
- **Fields:** `shareId` (unique index), `matchId` (indexed), `ownerUserId` (indexed), `ownerFirstName`, `matchFirstName`, `spotName`, `scheduledTime`, `expiresAt` (indexed, **no** MongoDB TTL deletion so expired links remain distinguishable from `404` and return `410 Gone`), `revokedAt` (`Date | null`).
- **Index Sync:** Registered `SharedDateLinkModel.syncIndexes()` in `backend/src/scripts/syncIndexes.ts`.

---

## Historical SOS Link Expiry Backfill (`P1-R2`, `1.14`)
- **Runtime Read/Update Boundary (`backend/src/modules/sos/sos.service.ts`):** `resolveEffectiveSosExpiresAt()` uses `event.expiresAt` if valid, else `createdAt + 24h` (`SOS_LINK_TTL_MS`), else `null` (fail-closed). Both `updateLocation()` and `renderLiveTrackingHtml()` reject expired or unresolvable records with `410 Gone` and render zero coordinates.
- **Idempotent Migration (`migrateHistoricalSosEvents` in `backend/src/scripts/migrateR1Collections.ts`):**
  - Targets `sosevents` missing a valid `Date` `expiresAt`.
  - Sets `expiresAt = new Date(createdAt.getTime() + 24h)` when `createdAt` is present, or `new Date(0)` (fail-closed expired) when `createdAt` is missing.
  - Preserves all SOS evidence documents (zero deletions), supports `--dry-run`, and uses optimistic filters (`expiresAt: { $exists: false }` / `null` / non-date) so re-runs report `wouldModify === 0` and `modified === 0`.

---

## Atomic Mutual Compass Consent (`P1-R2 Final Closure`, `1.10`)
- **Model (`backend/src/modules/matches/match.model.ts`):** Added `consentVersion: { type: Number, default: 0 }` (backwards-compatible with legacy documents missing `consentVersion`).
- **Compare-And-Swap (`matchesRepository.updateLocationConsent`, `expireLocationShares`):** Conditional `findOneAndUpdate` filters by `{ _id, status: { $ne: 'UNMATCHED' }, consentVersion }` and atomically increments `consentVersion`, ensuring concurrent participant grants, revocations, and expiry sweeps never drop `locationShareExpiresAt` or revive stale consent.
