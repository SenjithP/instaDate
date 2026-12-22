import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { MatchModel } from './match.model.js';

export type MatchStatus =
  | 'PENDING_DATE'
  | 'INVITE_SENT'
  | 'CONFIRMED'
  | 'EXPIRED'
  | 'UNMATCHED';

export interface MatchRecord {
  id: string;
  users: [string, string];
  userPairKey: string;
  status: MatchStatus;
  expiresAt?: Date;
  confirmedAt?: Date;
  firstMessageSentAt?: Date;
  unmatchedBy?: string;
  unmatchReason?: string;
  unmatchedAt?: Date;
  locationConsent?: Record<string, boolean>;
  locationShareExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const mockMatches = new Map<string, MatchRecord>();
const MONGO_OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export function isValidMongoMatchId(matchId: string): boolean {
  return typeof matchId === 'string' && MONGO_OBJECT_ID_REGEX.test(matchId);
}

function makePairKey(a: string, b: string): {
  users: [string, string];
  userPairKey: string;
} {
  const sorted = [a, b].sort() as [string, string];
  return {
    users: sorted,
    userPairKey: `${sorted[0]}:${sorted[1]}`,
  };
}

function mapMatchDoc(doc: {
  _id: { toString(): string };
  users: string[];
  userPairKey: string;
  status: string;
  expiresAt?: Date | null;
  confirmedAt?: Date | null;
  firstMessageSentAt?: Date | null;
  unmatchedBy?: string | null;
  locationConsent?: Map<string, boolean> | Record<string, boolean> | null;
  locationShareExpiresAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): MatchRecord {
  let consentObj: Record<string, boolean> | undefined;
  if (doc.locationConsent instanceof Map) {
    consentObj = Object.fromEntries(doc.locationConsent.entries());
  } else if (doc.locationConsent && typeof doc.locationConsent === 'object') {
    consentObj = { ...doc.locationConsent };
  }

  return {
    id: doc._id.toString(),
    users: [doc.users[0]!, doc.users[1]!],
    userPairKey: doc.userPairKey,
    status: doc.status as MatchStatus,
    ...(doc.expiresAt ? { expiresAt: doc.expiresAt } : {}),
    ...(doc.confirmedAt ? { confirmedAt: doc.confirmedAt } : {}),
    ...(doc.firstMessageSentAt
      ? { firstMessageSentAt: doc.firstMessageSentAt }
      : {}),
    ...(doc.unmatchedBy ? { unmatchedBy: doc.unmatchedBy } : {}),
    ...(consentObj ? { locationConsent: consentObj } : {}),
    ...(doc.locationShareExpiresAt
      ? { locationShareExpiresAt: doc.locationShareExpiresAt }
      : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const matchesRepository = {
  async createOrGetMatchWithStatus(
    userA: string,
    userB: string,
    expiresAt?: Date
  ): Promise<{ match: MatchRecord; created: boolean }> {
    const { users, userPairKey } = makePairKey(userA, userB);

    if (!isDatabaseEnabled()) {
      for (const m of mockMatches.values()) {
        if (m.userPairKey === userPairKey) {
          if (m.status === 'EXPIRED' || m.status === 'UNMATCHED') {
            const now = new Date();
            const revived: MatchRecord = {
              id: m.id,
              users: m.users,
              userPairKey: m.userPairKey,
              status: 'PENDING_DATE',
              ...(expiresAt ? { expiresAt } : {}),
              locationConsent: {},
              createdAt: m.createdAt,
              updatedAt: now,
            };
            mockMatches.set(m.id, revived);
            return { match: revived, created: true };
          }
          return { match: m, created: false };
        }
      }
      const now = new Date();
      const record: MatchRecord = {
        id: randomUUID(),
        users,
        userPairKey,
        status: 'PENDING_DATE',
        ...(expiresAt ? { expiresAt } : {}),
        locationConsent: {},
        createdAt: now,
        updatedAt: now,
      };
      mockMatches.set(record.id, record);
      return { match: record, created: true };
    }

    const existing = await MatchModel.findOne({ userPairKey }).lean();
    if (existing) {
      if (existing.status === 'EXPIRED' || existing.status === 'UNMATCHED') {
        const revived = await MatchModel.findByIdAndUpdate(
          existing._id,
          {
            $set: {
              status: 'PENDING_DATE',
              ...(expiresAt ? { expiresAt } : {}),
              locationConsent: {},
            },
            $unset: {
              confirmedAt: 1,
              firstMessageSentAt: 1,
              unmatchedBy: 1,
              locationShareExpiresAt: 1,
              firstMessageExpiresAt: 1,
              ...(!expiresAt ? { expiresAt: 1 } : {}),
            },
          },
          { returnDocument: 'after' }
        ).lean();
        if (revived) return { match: mapMatchDoc(revived), created: true };
      }
      return { match: mapMatchDoc(existing), created: false };
    }

    try {
      const created = await MatchModel.create({
        users,
        userPairKey,
        status: 'PENDING_DATE',
        ...(expiresAt ? { expiresAt } : {}),
        locationConsent: {},
      });
      return { match: mapMatchDoc(created), created: true };
    } catch (err: any) {
      if (err?.code === 11000) {
        const raced = await MatchModel.findOne({ userPairKey }).lean();
        if (raced) return { match: mapMatchDoc(raced), created: false };
      }
      throw err;
    }
  },

  async createOrGetMatch(
    userA: string,
    userB: string,
    expiresAt?: Date
  ): Promise<MatchRecord> {
    const res = await this.createOrGetMatchWithStatus(userA, userB, expiresAt);
    return res.match;
  },

  async findById(matchId: string): Promise<MatchRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockMatches.get(matchId) ?? null;
    }
    if (!isValidMongoMatchId(matchId)) {
      return null;
    }
    const doc = await MatchModel.findById(matchId).lean();
    return doc ? mapMatchDoc(doc) : null;
  },

  async findActiveByPair(userA: string, userB: string): Promise<MatchRecord | null> {
    const { userPairKey } = makePairKey(userA, userB);
    if (!isDatabaseEnabled()) {
      for (const m of mockMatches.values()) {
        if (
          m.userPairKey === userPairKey &&
          m.status !== 'EXPIRED' &&
          m.status !== 'UNMATCHED'
        ) {
          return m;
        }
      }
      return null;
    }
    const doc = await MatchModel.findOne({
      userPairKey,
      status: { $nin: ['EXPIRED', 'UNMATCHED'] },
    }).lean();
    return doc ? mapMatchDoc(doc) : null;
  },

  async findForUser(userId: string): Promise<MatchRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockMatches.values()]
        .filter((m) => m.users.includes(userId))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await MatchModel.find({ users: userId })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map(mapMatchDoc);
  },

  async updateStatus(
    matchId: string,
    status: MatchStatus,
    extra: { confirmedAt?: Date; expiresAt?: Date } = {}
  ): Promise<MatchRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockMatches.get(matchId);
      if (!existing) return null;
      const updated: MatchRecord = {
        ...existing,
        status,
        ...(extra.confirmedAt ? { confirmedAt: extra.confirmedAt } : {}),
        ...(extra.expiresAt ? { expiresAt: extra.expiresAt } : {}),
        updatedAt: new Date(),
      };
      mockMatches.set(matchId, updated);
      return updated;
    }

    if (!isValidMongoMatchId(matchId)) {
      return null;
    }

    const doc = await MatchModel.findByIdAndUpdate(
      matchId,
      { $set: { status, ...extra } },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapMatchDoc(doc) : null;
  },

  async updateStatusIfActive(
    matchId: string,
    status: MatchStatus,
    extra: { confirmedAt?: Date; expiresAt?: Date } = {}
  ): Promise<MatchRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockMatches.get(matchId);
      if (!existing || existing.status === 'UNMATCHED' || existing.status === 'EXPIRED') {
        return null;
      }
      const updated: MatchRecord = {
        ...existing,
        status,
        ...(extra.confirmedAt ? { confirmedAt: extra.confirmedAt } : {}),
        ...(extra.expiresAt ? { expiresAt: extra.expiresAt } : {}),
        updatedAt: new Date(),
      };
      mockMatches.set(matchId, updated);
      return updated;
    }

    if (!isValidMongoMatchId(matchId)) {
      return null;
    }

    const doc = await MatchModel.findOneAndUpdate(
      { _id: matchId, status: { $nin: ['UNMATCHED', 'EXPIRED'] } },
      { $set: { status, ...extra } },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapMatchDoc(doc) : null;
  },

  async getMatchedUserIds(userId: string): Promise<string[]> {
    const matches = await this.findForUser(userId);
    return matches
      .filter((m) => m.status !== 'EXPIRED' && m.status !== 'UNMATCHED')
      .map((m) => (m.users[0] === userId ? m.users[1] : m.users[0]));
  },

  async markFirstMessageSent(matchId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMatches.get(matchId);
      if (!existing) return;
      const updated: MatchRecord = {
        ...existing,
        firstMessageSentAt: existing.firstMessageSentAt ?? now,
        updatedAt: now,
      };
      mockMatches.set(matchId, updated);
      return;
    }

    if (!isValidMongoMatchId(matchId)) {
      return;
    }

    await MatchModel.updateOne(
      { _id: matchId, firstMessageSentAt: { $exists: false } },
      {
        $set: { firstMessageSentAt: now },
        $unset: { firstMessageExpiresAt: 1 },
      }
    );
  },

  async unmatch(matchId: string, userId: string, reason?: string): Promise<MatchRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMatches.get(matchId);
      if (!existing) return null;
      const updated: MatchRecord = {
        ...existing,
        status: 'UNMATCHED',
        unmatchedBy: userId,
        ...(reason ? { unmatchReason: reason } : {}),
        unmatchedAt: now,
        locationConsent: {},
        updatedAt: now,
      };
      delete updated.locationShareExpiresAt;
      mockMatches.set(matchId, updated);
      return updated;
    }

    if (!isValidMongoMatchId(matchId)) {
      return null;
    }

    const doc = await MatchModel.findByIdAndUpdate(
      matchId,
      {
        $set: {
          status: 'UNMATCHED',
          unmatchedBy: userId,
          ...(reason ? { unmatchReason: reason } : {}),
          unmatchedAt: now,
          locationConsent: {},
        },
        $unset: { locationShareExpiresAt: 1 },
      },
      { new: true }
    ).lean();
    return doc ? mapMatchDoc(doc) : null;
  },

  async updateLocationConsent(
    matchId: string,
    userId: string,
    enabled: boolean,
    shareExpiresAt?: Date,
    durationMinutes?: number
  ): Promise<MatchRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMatches.get(matchId);
      if (!existing) return null;
      if (existing.status === 'UNMATCHED') return existing;

      // If previous mutual consent window has expired (or had mutual flags without valid expiry),
      // invalidate the stale peer consent so one participant cannot reactivate expired mutual sharing alone.
      const prevMap = existing.locationConsent ?? {};
      const prevBoth =
        Boolean(prevMap[existing.users[0]]) && Boolean(prevMap[existing.users[1]]);
      const prevExpired =
        Boolean(existing.locationShareExpiresAt && existing.locationShareExpiresAt <= now) ||
        (prevBoth && !existing.locationShareExpiresAt);

      const baseConsent = prevExpired ? {} : prevMap;
      const consent = { ...baseConsent, [userId]: enabled };
      const bothEnabled =
        Boolean(consent[existing.users[0]]) &&
        Boolean(consent[existing.users[1]]);
      const effectiveExpiresAt = bothEnabled
        ? !prevExpired &&
          existing.locationShareExpiresAt &&
          existing.locationShareExpiresAt > now
          ? existing.locationShareExpiresAt
          : shareExpiresAt
        : undefined;

      const updated: MatchRecord = {
        ...existing,
        locationConsent: consent,
        updatedAt: now,
      };
      if (bothEnabled && effectiveExpiresAt) {
        updated.locationShareExpiresAt = effectiveExpiresAt;
      } else {
        delete updated.locationShareExpiresAt;
      }
      mockMatches.set(matchId, updated);
      return updated;
    }

    if (!isValidMongoMatchId(matchId)) {
      return null;
    }

    const MAX_CAS_ATTEMPTS = 12;
    for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
      const existingDoc = await MatchModel.findById(matchId).lean();
      if (!existingDoc) return null;
      const mapped = mapMatchDoc(existingDoc);
      if (mapped.status === 'UNMATCHED') {
        return mapped;
      }

      const prevMap = mapped.locationConsent ?? {};
      const prevBoth =
        Boolean(prevMap[mapped.users[0]]) && Boolean(prevMap[mapped.users[1]]);
      const prevExpired =
        Boolean(mapped.locationShareExpiresAt && mapped.locationShareExpiresAt <= now) ||
        (prevBoth && !mapped.locationShareExpiresAt);

      const baseConsent = prevExpired ? {} : prevMap;
      const consent = { ...baseConsent, [userId]: enabled };
      const bothEnabled =
        Boolean(consent[mapped.users[0]]) && Boolean(consent[mapped.users[1]]);

      const effectiveExpiresAt = bothEnabled
        ? !prevExpired &&
          mapped.locationShareExpiresAt &&
          mapped.locationShareExpiresAt > now
          ? mapped.locationShareExpiresAt
          : shareExpiresAt ?? new Date(now.getTime() + 60 * 60 * 1000)
        : undefined;

      const expectedVersion =
        typeof (existingDoc as { consentVersion?: unknown }).consentVersion === 'number'
          ? (existingDoc as { consentVersion: number }).consentVersion
          : 0;
      const versionFilter =
        expectedVersion === 0
          ? {
              $or: [
                { consentVersion: { $exists: false } },
                { consentVersion: null },
                { consentVersion: 0 },
              ],
            }
          : { consentVersion: expectedVersion };

      const updateOp = effectiveExpiresAt
        ? {
            $set: {
              locationConsent: consent,
              locationShareExpiresAt: effectiveExpiresAt,
            },
            $inc: { consentVersion: 1 },
          }
        : {
            $set: {
              locationConsent: consent,
            },
            $unset: { locationShareExpiresAt: 1 },
            $inc: { consentVersion: 1 },
          };

      const doc = await MatchModel.findOneAndUpdate(
        {
          _id: matchId,
          status: { $ne: 'UNMATCHED' },
          ...versionFilter,
        },
        updateOp,
        { new: true }
      ).lean();

      if (doc) {
        return mapMatchDoc(doc);
      }
    }

    throw new Error('Failed to atomically update location consent after concurrent retries');
  },

  async expireLocationShares(now = new Date()): Promise<MatchRecord[]> {
    if (!isDatabaseEnabled()) {
      const expired: MatchRecord[] = [];
      for (const [id, m] of mockMatches.entries()) {
        if (m.locationShareExpiresAt && m.locationShareExpiresAt <= now) {
          const updated: MatchRecord = {
            ...m,
            locationConsent: {},
            updatedAt: now,
          };
          delete updated.locationShareExpiresAt;
          mockMatches.set(id, updated);
          expired.push(updated);
        }
      }
      return expired;
    }

    const docs = await MatchModel.find({
      locationShareExpiresAt: { $lte: now },
    }).lean();
    if (docs.length === 0) return [];
    const ids = docs.map((d) => d._id);
    await MatchModel.updateMany(
      { _id: { $in: ids }, locationShareExpiresAt: { $lte: now } },
      {
        $set: { locationConsent: {} },
        $unset: { locationShareExpiresAt: 1 },
        $inc: { consentVersion: 1 },
      }
    );
    return docs.map((d) => mapMatchDoc(d));
  },

  mockMatches,
};
