import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase, isDatabaseEnabled } from '../config/database.js';
import { logger } from '../config/logger.js';
import { DatePlanModel, type DatePlanStatus } from '../modules/dates/datePlan.model.js';
import { DateModeSessionModel } from '../modules/dates/dateModeSession.model.js';
import { VerificationRecordModel } from '../modules/kyc/verificationRecord.model.js';
import { BlockModel } from '../modules/safety/block.model.js';
import { SafetyReportModel } from '../modules/safety/safetyReport.model.js';
import { TrustedContactModel } from '../modules/safety/trustedContact.model.js';

export interface HistoricalInterestsMigrationResult {
  scanned: number;
  missingOrInvalidPairKey: number;
  expiredUpdated: number;
  matchedPairExpired: number;
  duplicateSameDirectionExpired: number;
  reciprocalConflictsResolved: number;
  backfilledPending: number;
  backfilledTerminal: number;
  wouldModify: number;
  modified: number;
}

export interface MigrationCounts {
  datePlans: { scanned: number; inserted: number; skipped: number };
  dateModeSessions: {
    scanned: number;
    inserted: number;
    skipped: number;
    repaired: number;
    ambiguous: number;
    orphanSkipped: number;
    notActivatedSkipped: number;
    conflictRejected: number;
    manualReviewIds: string[];
  };
  trustedContacts: { scanned: number; inserted: number; skipped: number };
  blocks: { scanned: number; inserted: number; skipped: number };
  safetyReports: { scanned: number; inserted: number; skipped: number };
  verificationRecords: { scanned: number; inserted: number; skipped: number };
  interests: HistoricalInterestsMigrationResult;
}

const DATE_STATUS_MAP: Record<string, DatePlanStatus> = {
  PENDING: 'PROPOSED',
  PROPOSED: 'PROPOSED',
  RESCHEDULED: 'COUNTERED',
  COUNTERED: 'COUNTERED',
  ACCEPTED: 'CONFIRMED',
  CONFIRMED: 'CONFIRMED',
  DECLINED: 'DECLINED',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED',
  NO_SHOW: 'NO_SHOW',
};

export function transformDateInviteDoc(doc: any) {
  const idStr = doc._id.toString();
  const status: DatePlanStatus = DATE_STATUS_MAP[doc.status] ?? 'PROPOSED';
  const venue: {
    provider: string;
    externalId: string;
    name: string;
    address?: string;
    lat?: number;
    lng?: number;
  } = {
    provider: 'legacy',
    externalId: idStr,
    name: doc.spotName || doc.venueName || `Date Invite ${idStr}`,
  };
  if (typeof doc.spotAddress === 'string' && doc.spotAddress.trim().length > 0) {
    venue.address = doc.spotAddress.trim();
  }
  if (typeof doc.lat === 'number' && Number.isFinite(doc.lat)) {
    venue.lat = doc.lat;
  }
  if (typeof doc.lng === 'number' && Number.isFinite(doc.lng)) {
    venue.lng = doc.lng;
  }
  return {
    matchId: doc.matchId,
    users: [doc.proposerId, doc.recipientId],
    proposerId: doc.proposerId,
    status,
    version: 1,
    scheduledFor: doc.scheduledTime ? new Date(doc.scheduledTime) : (doc.createdAt ?? new Date()),
    activity: doc.spotCategory || 'Date',
    venue,
    legacySource: 'dateinvites',
    legacySourceId: idStr,
  };
}

function parseValidDate(value: unknown): Date | undefined {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return new Date(parsed);
    }
  }
  return undefined;
}

function hasDistinctTwoParticipants(users: unknown): users is [string, string] {
  if (!Array.isArray(users) || users.length !== 2) return false;
  const a = typeof users[0] === 'string' ? users[0].trim() : '';
  const b = typeof users[1] === 'string' ? users[1].trim() : '';
  return a.length > 0 && b.length > 0 && a !== b;
}

export function isContradictoryPreActivationMeetup(doc: any): boolean {
  if (!doc) return false;
  if (doc.status !== 'PENDING_CONFIRMATION' && doc.status !== 'CONFIRMED') {
    return false;
  }
  const hasTimestamp = doc.activatedAt !== undefined && doc.activatedAt !== null;
  const hasSessionRef =
    typeof doc.dateModeSessionId === 'string' && doc.dateModeSessionId.trim().length > 0;
  const hasStarter =
    typeof doc.startedByUserId === 'string' && doc.startedByUserId.trim().length > 0;
  return hasTimestamp || hasSessionRef || hasStarter;
}

export function hasMeetupActivationEvidence(
  doc: any,
  options?: { validatedSession?: boolean }
): boolean {
  if (!doc) return false;
  // Never silently convert PENDING_CONFIRMATION or CONFIRMED meetups into ENDED DateModeSessions
  if (doc.status === 'PENDING_CONFIRMATION' || doc.status === 'CONFIRMED') {
    return false;
  }
  if (!hasDistinctTwoParticipants(doc.users)) {
    return false;
  }
  if (
    typeof doc.startedByUserId !== 'string' ||
    doc.startedByUserId.trim().length === 0 ||
    !doc.users.map(String).includes(doc.startedByUserId.trim())
  ) {
    return false;
  }
  const startedAt = parseValidDate(doc.activatedAt);
  const endedAt = doc.endedAt !== undefined && doc.endedAt !== null ? parseValidDate(doc.endedAt) : undefined;
  if (doc.endedAt !== undefined && doc.endedAt !== null && !endedAt) {
    return false;
  }
  if (startedAt && endedAt && endedAt.getTime() < startedAt.getTime()) {
    return false;
  }
  if (doc.status === 'DATE_MODE_ACTIVE' && Boolean(startedAt)) return true;
  if (Boolean(startedAt)) return true;
  if (options?.validatedSession === true && Boolean(startedAt)) return true;
  return false;
}

export function transformMeetupToDateModeSession(doc: any, datePlanId: string) {
  const startedAt = parseValidDate(doc.activatedAt);
  const endedAt = parseValidDate(doc.endedAt);
  const startedByUserId =
    typeof doc.startedByUserId === 'string' && doc.startedByUserId.trim().length > 0
      ? doc.startedByUserId.trim()
      : undefined;
  return {
    datePlanId,
    matchId: doc.matchId,
    users: doc.users,
    ...(startedByUserId ? { startedByUserId } : {}),
    ...(startedAt ? { startedAt } : {}),
    status: doc.status === 'DATE_MODE_ACTIVE' ? 'ACTIVE' : 'ENDED',
    ...(endedAt ? { endedAt } : {}),
    legacySource: 'meetups',
    ...(doc._id ? { legacySourceId: doc._id.toString() } : {}),
  };
}

export function transformBlockReportDoc(doc: any) {
  const idStr = doc._id.toString();
  const shouldBlock = doc.isBlocked !== false;
  const block = shouldBlock
    ? {
        actorUserId: doc.actorUserId,
        targetUserId: doc.targetUserId,
        reason: doc.reason,
        legacySource: 'blockreports',
        legacySourceId: idStr,
      }
    : null;
  const report = doc.reason
    ? {
        reporterUserId: doc.actorUserId,
        reportedUserId: doc.targetUserId,
        reason: doc.reason,
        details: doc.details,
        evidenceUrls: [],
        status: 'RECEIVED' as const,
        legacySource: 'blockreports',
        legacySourceId: idStr,
      }
    : null;
  return { block, report };
}

export function transformLegacyTrustedContactDoc(doc: any, source: 'emergencycontacts' | 'trustedcontacts') {
  const idStr = doc._id.toString();
  const phone = (doc.phoneE164 ?? doc.phone ?? '').trim();
  return {
    userId: doc.userId,
    name: doc.name,
    ...(phone ? { phoneE164: phone, phone } : {}),
    relation: doc.relation,
    consentStatus: doc.consentConfirmed ? 'CONFIRMED' : (doc.consentStatus ?? 'PENDING'),
    consentToken: doc.consentToken,
    confirmedAt: doc.confirmedAt,
    legacySource: source,
    legacySourceId: idStr,
  };
}

export function transformKycDoc(doc: any) {
  const idStr = doc._id.toString();
  const status =
    doc.result === 'VERIFIED'
      ? 'APPROVED'
      : doc.result === 'REJECTED'
        ? 'REJECTED'
        : 'PENDING';
  return {
    userId: doc.userId,
    type: 'AGE_ASSURANCE' as const,
    provider: 'legacy_kyc',
    status,
    reviewedAt: doc.reviewedAt,
    decision: doc.result,
    mediaUrls: [],
    meta: { docType: doc.docType },
    legacySource: 'kycverifications',
    legacySourceId: idStr,
  };
}

async function upsertIdempotent(
  model: mongoose.Model<any>,
  filter: Record<string, unknown>,
  doc: Record<string, unknown>,
  dryRun: boolean
): Promise<'inserted' | 'skipped'> {
  const existing = await model.findOne(filter).select('_id').lean();
  if (existing) return 'skipped';
  if (!dryRun) {
    await model.updateOne(filter, { $setOnInsert: doc }, { upsert: true });
  }
  return 'inserted';
}

export async function migrateHistoricalInterests(
  options: { dryRun?: boolean; now?: Date } = {}
): Promise<HistoricalInterestsMigrationResult> {
  const dryRun = Boolean(options.dryRun);
  const now = options.now ?? new Date();
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection is not active');
  }

  const result: HistoricalInterestsMigrationResult = {
    scanned: 0,
    missingOrInvalidPairKey: 0,
    expiredUpdated: 0,
    matchedPairExpired: 0,
    duplicateSameDirectionExpired: 0,
    reciprocalConflictsResolved: 0,
    backfilledPending: 0,
    backfilledTerminal: 0,
    wouldModify: 0,
    modified: 0,
  };

  const activeMatches = await db
    .collection('matches')
    .find({ status: { $nin: ['EXPIRED', 'UNMATCHED'] } }, { projection: { userPairKey: 1, users: 1 } })
    .toArray();
  const activeMatchPairs = new Set<string>();
  for (const m of activeMatches) {
    if (typeof m.userPairKey === 'string' && m.userPairKey.length > 0) {
      activeMatchPairs.add(m.userPairKey);
    } else if (Array.isArray(m.users) && m.users.length === 2) {
      activeMatchPairs.add([String(m.users[0]), String(m.users[1])].sort().join(':'));
    }
  }

  const interestDocs = await db.collection('interests').find({}).toArray();
  result.scanned = interestDocs.length;

  const activePendingByPair = new Map<string, any[]>();
  const expirePendingOps: Array<{
    _id: mongoose.Types.ObjectId;
    hasPairKeyField: boolean;
    rawPairKey: unknown;
    canonicalPairKey: string;
  }> = [];
  const keeperBackfillOps: Array<{
    _id: mongoose.Types.ObjectId;
    hasPairKeyField: boolean;
    rawPairKey: unknown;
    canonicalPairKey: string;
  }> = [];
  const terminalBackfillOps: Array<{
    _id: mongoose.Types.ObjectId;
    status: string;
    hasPairKeyField: boolean;
    rawPairKey: unknown;
    canonicalPairKey: string;
  }> = [];

  for (const doc of interestDocs) {
    const fromId = String(doc.fromUserId ?? '');
    const toId = String(doc.toUserId ?? '');
    const canonicalPairKey = [fromId, toId].sort().join(':');
    const hasPairKeyField = Object.prototype.hasOwnProperty.call(doc, 'pairKey');
    const rawPairKey = doc.pairKey;
    const needsPairKey = typeof rawPairKey !== 'string' || rawPairKey !== canonicalPairKey;
    if (needsPairKey) {
      result.missingOrInvalidPairKey += 1;
    }

    if (doc.status === 'PENDING') {
      const expiresAt = doc.expiresAt instanceof Date ? doc.expiresAt : new Date(doc.expiresAt);
      if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= now) {
        result.expiredUpdated += 1;
        expirePendingOps.push({
          _id: doc._id as mongoose.Types.ObjectId,
          hasPairKeyField,
          rawPairKey,
          canonicalPairKey,
        });
        continue;
      }
      if (activeMatchPairs.has(canonicalPairKey)) {
        result.matchedPairExpired += 1;
        expirePendingOps.push({
          _id: doc._id as mongoose.Types.ObjectId,
          hasPairKeyField,
          rawPairKey,
          canonicalPairKey,
        });
        continue;
      }
      const list = activePendingByPair.get(canonicalPairKey) ?? [];
      list.push({ doc, canonicalPairKey, hasPairKeyField, rawPairKey, needsPairKey });
      activePendingByPair.set(canonicalPairKey, list);
    } else if (needsPairKey) {
      result.backfilledTerminal += 1;
      terminalBackfillOps.push({
        _id: doc._id as mongoose.Types.ObjectId,
        status: String(doc.status),
        hasPairKeyField,
        rawPairKey,
        canonicalPairKey,
      });
    }
  }

  for (const [pairKey, entries] of activePendingByPair.entries()) {
    entries.sort((a, b) => {
      const aTime = new Date(a.doc.updatedAt ?? a.doc.createdAt ?? a.doc.expiresAt ?? 0).getTime();
      const bTime = new Date(b.doc.updatedAt ?? b.doc.createdAt ?? b.doc.expiresAt ?? 0).getTime();
      return bTime - aTime;
    });

    const keeper = entries[0]!;
    for (let i = 1; i < entries.length; i += 1) {
      const conflict = entries[i]!;
      if (String(conflict.doc.fromUserId) === String(keeper.doc.fromUserId)) {
        result.duplicateSameDirectionExpired += 1;
      } else {
        result.reciprocalConflictsResolved += 1;
      }
      expirePendingOps.push({
        _id: conflict.doc._id as mongoose.Types.ObjectId,
        hasPairKeyField: conflict.hasPairKeyField,
        rawPairKey: conflict.rawPairKey,
        canonicalPairKey: pairKey,
      });
    }

    if (keeper.needsPairKey) {
      result.backfilledPending += 1;
      keeperBackfillOps.push({
        _id: keeper.doc._id as mongoose.Types.ObjectId,
        hasPairKeyField: keeper.hasPairKeyField,
        rawPairKey: keeper.rawPairKey,
        canonicalPairKey: pairKey,
      });
    }
  }

  result.wouldModify =
    expirePendingOps.length + keeperBackfillOps.length + terminalBackfillOps.length;

  if (!dryRun && result.wouldModify > 0) {
    const interestsCol = db.collection('interests');
    let totalModified = 0;

    // Phase 1: Expire all stale/matched/conflicting PENDING records FIRST so they leave the unique PENDING index
    if (expirePendingOps.length > 0) {
      const res1 = await interestsCol.bulkWrite(
        expirePendingOps.map((op) => ({
          updateOne: {
            filter: {
              _id: op._id,
              status: 'PENDING',
              ...(op.hasPairKeyField
                ? { pairKey: op.rawPairKey }
                : { pairKey: { $exists: false } }),
            },
            update: { $set: { status: 'EXPIRED', pairKey: op.canonicalPairKey } },
          },
        }))
      );
      totalModified += res1.modifiedCount;
    }

    // Phase 1.5: Vacate (unset) any invalid/swapped/cyclic existing pairKey on surviving PENDING keepers
    // so cyclic or swapped keys (e.g. k:l <-> m:n) never collide during Phase 2 rekeying.
    const keepersWithInvalidExistingKey = keeperBackfillOps.filter((op) => op.hasPairKeyField);
    if (keepersWithInvalidExistingKey.length > 0) {
      await interestsCol.bulkWrite(
        keepersWithInvalidExistingKey.map((op) => ({
          updateOne: {
            filter: {
              _id: op._id,
              status: 'PENDING',
              pairKey: op.rawPairKey,
            },
            update: { $unset: { pairKey: 1 } },
          },
        }))
      );
    }

    // Phase 2: Backfill keeper PENDING records & terminal records only after all conflicts and invalid keys are cleared
    const phase2Ops = [
      ...keeperBackfillOps.map((op) => ({
        updateOne: {
          filter: {
            _id: op._id,
            status: 'PENDING',
            pairKey: { $exists: false },
          },
          update: { $set: { pairKey: op.canonicalPairKey } },
        },
      })),
      ...terminalBackfillOps.map((op) => ({
        updateOne: {
          filter: {
            _id: op._id,
            status: op.status,
            ...(op.hasPairKeyField
              ? { pairKey: op.rawPairKey }
              : { pairKey: { $exists: false } }),
          },
          update: { $set: { pairKey: op.canonicalPairKey } },
        },
      })),
    ];

    if (phase2Ops.length > 0) {
      const res2 = await interestsCol.bulkWrite(phase2Ops);
      totalModified += res2.modifiedCount;
    }

    result.modified = totalModified;
  }

  return result;
}

export interface HistoricalSosMigrationResult {
  scanned: number;
  missingExpiresAt: number;
  derivedFromCreatedAt: number;
  expiredWithoutCreatedAt: number;
  wouldModify: number;
  modified: number;
}

const SOS_HISTORICAL_TTL_MS = 24 * 60 * 60 * 1000;

export async function migrateHistoricalSosEvents(
  options: { dryRun?: boolean; now?: Date } = {}
): Promise<HistoricalSosMigrationResult> {
  const dryRun = Boolean(options.dryRun);
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection is not active');
  }

  const result: HistoricalSosMigrationResult = {
    scanned: 0,
    missingExpiresAt: 0,
    derivedFromCreatedAt: 0,
    expiredWithoutCreatedAt: 0,
    wouldModify: 0,
    modified: 0,
  };

  const docs = await db.collection('sosevents').find({}).toArray();
  result.scanned = docs.length;

  const ops: Array<{
    _id: mongoose.Types.ObjectId;
    hasExpiresAt: boolean;
    expiresAt: Date;
  }> = [];

  for (const doc of docs) {
    const exp =
      doc.expiresAt instanceof Date
        ? doc.expiresAt
        : doc.expiresAt
          ? new Date(doc.expiresAt)
          : null;
    if (exp && Number.isFinite(exp.getTime())) {
      continue;
    }
    result.missingExpiresAt += 1;

    const createdAt =
      doc.createdAt instanceof Date
        ? doc.createdAt
        : doc.createdAt
          ? new Date(doc.createdAt)
          : null;
    if (createdAt && Number.isFinite(createdAt.getTime())) {
      result.derivedFromCreatedAt += 1;
      ops.push({
        _id: doc._id as mongoose.Types.ObjectId,
        hasExpiresAt: Object.prototype.hasOwnProperty.call(doc, 'expiresAt'),
        expiresAt: new Date(createdAt.getTime() + SOS_HISTORICAL_TTL_MS),
      });
    } else {
      // Fail closed without granting a new lifetime or deleting historical evidence
      result.expiredWithoutCreatedAt += 1;
      ops.push({
        _id: doc._id as mongoose.Types.ObjectId,
        hasExpiresAt: Object.prototype.hasOwnProperty.call(doc, 'expiresAt'),
        expiresAt: new Date(0),
      });
    }
  }

  result.wouldModify = ops.length;
  if (!dryRun && ops.length > 0) {
    const bulkRes = await db.collection('sosevents').bulkWrite(
      ops.map((op) => ({
        updateOne: {
          filter: {
            _id: op._id,
            ...(op.hasExpiresAt ? { expiresAt: null } : { expiresAt: { $exists: false } }),
          },
          update: { $set: { expiresAt: op.expiresAt } },
        },
      }))
    );
    result.modified = bulkRes.modifiedCount;
  }

  return result;
}

export async function detectDuplicateActiveMeetups(): Promise<
  Array<{ matchId: string; meetupIds: string[]; count: number }>
> {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection is not active');
  }
  const rows = await db
    .collection('meetups')
    .aggregate([
      {
        $match: {
          status: { $in: ['PENDING_CONFIRMATION', 'CONFIRMED', 'DATE_MODE_ACTIVE'] },
        },
      },
      {
        $group: {
          _id: '$matchId',
          meetupIds: { $push: '$_id' },
          count: { $sum: 1 },
        },
      },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray();
  return rows.map((r) => ({
    matchId: String(r._id),
    meetupIds: (r.meetupIds as Array<unknown>).map((id) => String(id)),
    count: Number(r.count),
  }));
}

export async function runR1Migration(options: { dryRun?: boolean } = {}): Promise<MigrationCounts> {
  const dryRun = Boolean(options.dryRun);
  const counts: MigrationCounts = {
    datePlans: { scanned: 0, inserted: 0, skipped: 0 },
    dateModeSessions: {
      scanned: 0,
      inserted: 0,
      skipped: 0,
      repaired: 0,
      ambiguous: 0,
      orphanSkipped: 0,
      notActivatedSkipped: 0,
      conflictRejected: 0,
      manualReviewIds: [],
    },
    trustedContacts: { scanned: 0, inserted: 0, skipped: 0 },
    blocks: { scanned: 0, inserted: 0, skipped: 0 },
    safetyReports: { scanned: 0, inserted: 0, skipped: 0 },
    verificationRecords: { scanned: 0, inserted: 0, skipped: 0 },
    interests: {
      scanned: 0,
      missingOrInvalidPairKey: 0,
      expiredUpdated: 0,
      matchedPairExpired: 0,
      duplicateSameDirectionExpired: 0,
      reciprocalConflictsResolved: 0,
      backfilledPending: 0,
      backfilledTerminal: 0,
      wouldModify: 0,
      modified: 0,
    },
  };

  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection is not active');
  }

  // 1. dateinvites -> dateplans
  const dateInvites = await db.collection('dateinvites').find({}).toArray();
  const dryRunPendingPlans: Array<{
    id: string;
    matchId: string;
    users: string[];
    legacySourceId?: string;
  }> = [];
  for (const doc of dateInvites) {
    counts.datePlans.scanned += 1;
    const payload = transformDateInviteDoc(doc);
    const res = await upsertIdempotent(
      DatePlanModel,
      { legacySourceId: payload.legacySourceId },
      payload,
      dryRun
    );
    counts.datePlans[res] += 1;
    if (dryRun && res === 'inserted') {
      dryRunPendingPlans.push({
        id: `dryrun_plan_${payload.legacySourceId}`,
        matchId: String(payload.matchId ?? ''),
        users: Array.isArray(payload.users) ? payload.users.map(String) : [],
        legacySourceId: payload.legacySourceId,
      });
    }
  }

  // 2. meetups -> datemodesessions (with canonical DatePlan resolution & repair)
  const allPlans = await DatePlanModel.find({})
    .select('_id matchId users legacySourceId')
    .lean();
  const canonicalPlans = [
    ...allPlans.map((p) => ({
      id: p._id.toString(),
      matchId: String(p.matchId ?? ''),
      users: Array.isArray(p.users) ? p.users.map(String) : [],
      ...(p.legacySourceId ? { legacySourceId: String(p.legacySourceId) } : {}),
    })),
    ...dryRunPendingPlans,
  ];
  const validPlanIds = new Set(canonicalPlans.map((p) => p.id));
  const planById = new Map(canonicalPlans.map((p) => [p.id, p]));

  const usersCompatible = (a: unknown, b: string[]): boolean => {
    if (!Array.isArray(a) || a.length !== 2 || b.length !== 2) return false;
    const sA = [...a.map(String)].sort().join(':');
    const sB = [...b].sort().join(':');
    return sA === sB;
  };

  const isPlanCompatible = (
    p: { matchId: string; users: string[] },
    meetupDoc: any
  ): boolean =>
    p.matchId === String(meetupDoc.matchId ?? '') &&
    usersCompatible(meetupDoc.users, p.users);

  const resolvePlanIdForMeetup = (
    meetupDoc: any
  ):
    | { ok: true; planId: string }
    | { ok: false; reason: 'AMBIGUOUS' | 'ORPHAN' | 'CONFLICT' } => {
    const fkInviteId = meetupDoc.dateInviteId ?? meetupDoc.legacyInviteId;
    if (meetupDoc.datePlanId) {
      const explicitPlan = planById.get(String(meetupDoc.datePlanId));
      if (!explicitPlan || !isPlanCompatible(explicitPlan, meetupDoc)) {
        return { ok: false, reason: 'CONFLICT' };
      }
      if (fkInviteId) {
        const byInvite = canonicalPlans.find(
          (p) => p.legacySourceId === String(fkInviteId)
        );
        if (!byInvite || byInvite.id !== explicitPlan.id) {
          return { ok: false, reason: 'CONFLICT' };
        }
      }
      return { ok: true, planId: explicitPlan.id };
    }
    if (fkInviteId) {
      const byInvite = canonicalPlans.find(
        (p) => p.legacySourceId === String(fkInviteId)
      );
      if (!byInvite || !isPlanCompatible(byInvite, meetupDoc)) {
        return { ok: false, reason: 'CONFLICT' };
      }
      return { ok: true, planId: byInvite.id };
    }
    const candidates = canonicalPlans.filter((p) =>
      isPlanCompatible(p, meetupDoc)
    );
    if (candidates.length === 1) {
      return { ok: true, planId: candidates[0]!.id };
    }
    if (candidates.length > 1) {
      return { ok: false, reason: 'AMBIGUOUS' };
    }
    return { ok: false, reason: 'ORPHAN' };
  };

  const meetups = await db.collection('meetups').find({}).toArray();
  const meetupById = new Map(meetups.map((m) => [m._id.toString(), m]));
  const preloadedSessions = await DateModeSessionModel.find({}).lean();
  const sessionById = new Map(preloadedSessions.map((s) => [s._id.toString(), s]));

  const pushManualReview = (id: string) => {
    if (!counts.dateModeSessions.manualReviewIds.includes(id)) {
      counts.dateModeSessions.manualReviewIds.push(id);
    }
  };

  for (const doc of meetups) {
    counts.dateModeSessions.scanned += 1;
    const meetupIdStr = doc._id.toString();

    let validatedSession = false;
    if (typeof doc.dateModeSessionId === 'string' && doc.dateModeSessionId.trim().length > 0) {
      const refSess = sessionById.get(doc.dateModeSessionId.trim());
      if (!refSess) {
        // Dangling reference: do NOT treat as activation evidence
        validatedSession = false;
      } else {
        const refMatchOk = String(refSess.matchId ?? '') === String(doc.matchId ?? '');
        const refUsersOk = usersCompatible(doc.users, Array.isArray(refSess.users) ? refSess.users.map(String) : []);
        if (!refMatchOk || !refUsersOk) {
          counts.dateModeSessions.conflictRejected += 1;
          pushManualReview(meetupIdStr);
          continue;
        }
        validatedSession = true;
      }
    }

    if (isContradictoryPreActivationMeetup(doc)) {
      counts.dateModeSessions.notActivatedSkipped += 1;
      pushManualReview(meetupIdStr);
      continue;
    }

    if (!hasMeetupActivationEvidence(doc, { validatedSession })) {
      counts.dateModeSessions.notActivatedSkipped += 1;
      const hasAnyActivationArtifact =
        doc.status === 'DATE_MODE_ACTIVE' ||
        (doc.activatedAt !== undefined && doc.activatedAt !== null) ||
        (typeof doc.startedByUserId === 'string' && doc.startedByUserId.trim().length > 0) ||
        (typeof doc.dateModeSessionId === 'string' && doc.dateModeSessionId.trim().length > 0);
      if (hasAnyActivationArtifact) {
        pushManualReview(meetupIdStr);
      }
      continue;
    }

    const resolved = resolvePlanIdForMeetup(doc);
    if (!resolved.ok) {
      if (resolved.reason === 'CONFLICT') {
        counts.dateModeSessions.conflictRejected += 1;
        pushManualReview(meetupIdStr);
      } else if (resolved.reason === 'AMBIGUOUS') {
        counts.dateModeSessions.ambiguous += 1;
      } else {
        counts.dateModeSessions.orphanSkipped += 1;
      }
      continue;
    }

    // Cross-validate explicit referenced session's datePlanId and legacySourceId against resolved plan/meetup
    if (typeof doc.dateModeSessionId === 'string' && doc.dateModeSessionId.trim().length > 0) {
      const refSess = sessionById.get(doc.dateModeSessionId.trim());
      if (refSess) {
        const refPlanMismatch = String(refSess.datePlanId ?? '') !== resolved.planId;
        const refLegacyMismatch =
          (refSess as { legacySource?: string }).legacySource === 'meetups' &&
          Boolean((refSess as { legacySourceId?: string }).legacySourceId) &&
          String((refSess as { legacySourceId?: string }).legacySourceId) !== meetupIdStr;
        if (refPlanMismatch || refLegacyMismatch) {
          counts.dateModeSessions.conflictRejected += 1;
          pushManualReview(meetupIdStr);
          continue;
        }
      }
    }

    const existingSession = await DateModeSessionModel.findOne({
      $or: [
        { legacySource: 'meetups', legacySourceId: meetupIdStr },
        { datePlanId: resolved.planId },
        { datePlanId: meetupIdStr },
      ],
    }).lean();

    if (existingSession) {
      const existingPlanId = String(existingSession.datePlanId ?? '');
      const existingPlan = planById.get(existingPlanId);
      const existingPlanValid = Boolean(existingPlan);
      const existingValidAndCompatible =
        existingPlanValid && isPlanCompatible(existingPlan!, doc);
      if (existingPlanId !== resolved.planId) {
        // If existingSession already points to a VALID canonical DatePlan different from resolved.planId,
        // NEVER silently reassign it — treat as a conflict requiring manual review.
        if (existingPlanValid) {
          counts.dateModeSessions.conflictRejected += 1;
          pushManualReview(meetupIdStr);
          continue;
        }
        // Only repair genuinely dangling (non-existent) datePlanId references
        if (!dryRun) {
          await DateModeSessionModel.updateOne(
            { _id: existingSession._id, datePlanId: existingSession.datePlanId },
            {
              $set: {
                datePlanId: resolved.planId,
                legacySource: 'meetups',
                legacySourceId: meetupIdStr,
              },
            }
          );
        }
        counts.dateModeSessions.repaired += 1;
      } else if (!existingValidAndCompatible) {
        counts.dateModeSessions.conflictRejected += 1;
        pushManualReview(meetupIdStr);
      } else if (!(existingSession as { legacySourceId?: string }).legacySourceId) {
        if (!dryRun) {
          await DateModeSessionModel.updateOne(
            { _id: existingSession._id },
            { $set: { legacySource: 'meetups', legacySourceId: meetupIdStr } }
          );
        }
        counts.dateModeSessions.repaired += 1;
      } else {
        counts.dateModeSessions.skipped += 1;
      }
      continue;
    }

    const payload = transformMeetupToDateModeSession(doc, resolved.planId);
    // Never invent missing startedByUserId or startedAt when historical activation evidence is absent
    if (!payload.startedByUserId || !payload.startedAt) {
      counts.dateModeSessions.notActivatedSkipped += 1;
      pushManualReview(meetupIdStr);
      continue;
    }
    const res = await upsertIdempotent(
      DateModeSessionModel,
      { datePlanId: payload.datePlanId },
      payload,
      dryRun
    );
    counts.dateModeSessions[res] += 1;
  }

  // Detect & repair pre-existing broken, fictional, or foreign-linked DateModeSession records
  const existingSessions = await DateModeSessionModel.find({}).lean();
  for (const sess of existingSessions) {
    const sessPlan = planById.get(String(sess.datePlanId ?? ''));
    const sessUsers = Array.isArray(sess.users) ? sess.users.map(String) : [];
    const sessCompatible =
      Boolean(sessPlan) &&
      sessPlan!.matchId === String(sess.matchId ?? '') &&
      usersCompatible(sessUsers, sessPlan!.users);

    const srcMeetup =
      (sess as { legacySourceId?: string }).legacySourceId
        ? meetupById.get(String((sess as { legacySourceId?: string }).legacySourceId))
        : meetupById.get(String(sess.datePlanId ?? ''));

    // Validate starter identity, timestamp chronology, and source meetup lifecycle even when plan/users match
    const sessStarter = typeof sess.startedByUserId === 'string' ? sess.startedByUserId.trim() : '';
    const sessStarterValid =
      hasDistinctTwoParticipants(sessUsers) && sessUsers.includes(sessStarter);
    const sessStartedAt = parseValidDate(sess.startedAt);
    const sessEndedAt =
      sess.endedAt !== undefined && sess.endedAt !== null ? parseValidDate(sess.endedAt) : undefined;
    const sessChronologyValid =
      Boolean(sessStartedAt) &&
      (sess.endedAt === undefined ||
        sess.endedAt === null ||
        (Boolean(sessEndedAt) && sessEndedAt!.getTime() >= sessStartedAt!.getTime()));
    if (!sessStarterValid || !sessChronologyValid) {
      pushManualReview(sess._id.toString());
      continue;
    }

    // Flag previously migrated sessions whose source meetup lacks valid activation evidence
    if (srcMeetup && !hasMeetupActivationEvidence(srcMeetup)) {
      pushManualReview(sess._id.toString());
      continue;
    }
    if (sessCompatible) continue;

    if (!srcMeetup) {
      pushManualReview(sess._id.toString());
      continue;
    }
    const resolved = resolvePlanIdForMeetup(srcMeetup);
    if (!resolved.ok) {
      pushManualReview(sess._id.toString());
      continue;
    }
    if (!dryRun) {
      await DateModeSessionModel.updateOne(
        { _id: sess._id, datePlanId: sess.datePlanId },
        { $set: { datePlanId: resolved.planId } }
      );
    }
    counts.dateModeSessions.repaired += 1;
  }

  // 3. emergencycontacts -> trustedcontacts
  const emergencyContacts = await db.collection('emergencycontacts').find({}).toArray();
  for (const doc of emergencyContacts) {
    counts.trustedContacts.scanned += 1;
    const payload = transformLegacyTrustedContactDoc(doc, 'emergencycontacts');
    const res = await upsertIdempotent(
      TrustedContactModel,
      { legacySourceId: payload.legacySourceId },
      payload,
      dryRun
    );
    counts.trustedContacts[res] += 1;
  }

  // 4. blockreports -> blocks + safetyreports
  const blockReports = await db.collection('blockreports').find({}).toArray();
  for (const doc of blockReports) {
    const { block, report } = transformBlockReportDoc(doc);
    if (block) {
      counts.blocks.scanned += 1;
      const res = await upsertIdempotent(
        BlockModel,
        { actorUserId: block.actorUserId, targetUserId: block.targetUserId },
        block,
        dryRun
      );
      counts.blocks[res] += 1;
    }
    if (report) {
      counts.safetyReports.scanned += 1;
      const res = await upsertIdempotent(
        SafetyReportModel,
        { legacySourceId: report.legacySourceId },
        report,
        dryRun
      );
      counts.safetyReports[res] += 1;
    }
  }

  // 5. kycverifications -> verificationrecords
  const kycDocs = await db.collection('kycverifications').find({}).toArray();
  for (const doc of kycDocs) {
    counts.verificationRecords.scanned += 1;
    const payload = transformKycDoc(doc);
    const res = await upsertIdempotent(
      VerificationRecordModel,
      { legacySourceId: payload.legacySourceId },
      payload,
      dryRun
    );
    counts.verificationRecords[res] += 1;
  }

  // 6. historical interests reconciliation & pairKey backfill
  counts.interests = await migrateHistoricalInterests({ dryRun });

  return counts;
}

if (process.argv[1]?.endsWith('migrateR1Collections.ts') ||
    process.argv[1]?.endsWith('migrateR1Collections.js')) {
  const dryRun = process.argv.includes('--dry-run');
  if (!isDatabaseEnabled()) {
    logger.warn('MONGODB_URI not set; cannot execute live MongoDB migration');
    process.exit(1);
  }
  connectDatabase({ readOnly: dryRun })
    .then(() => runR1Migration({ dryRun }))
    .then(async (counts) => {
      const { manualReviewIds, ...sessions } = counts.dateModeSessions;
      logger.info({
        dryRun,
        counts: { ...counts, dateModeSessions: { ...sessions, manualReviewCount: manualReviewIds.length } },
      }, 'R1 collection migration completed');
      if (manualReviewIds.length || sessions.conflictRejected || sessions.ambiguous || sessions.orphanSkipped) {
        logger.error('Unresolved historical sessions require review before release');
        process.exitCode = 1;
      }
      await disconnectDatabase();
    })
    .catch(async (err) => {
      logger.error({ err }, 'R1 collection migration failed');
      await disconnectDatabase().catch(() => {});
      process.exit(1);
    });
}
