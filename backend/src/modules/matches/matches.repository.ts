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
  expiresAt: Date;
  confirmedAt?: Date;
  firstMessageExpiresAt?: Date;
  firstMessageSentAt?: Date;
  unmatchedBy?: string;
  locationConsent?: Record<string, boolean>;
  locationShareExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const mockMatches = new Map<string, MatchRecord>();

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
  expiresAt: Date;
  confirmedAt?: Date | null;
  firstMessageExpiresAt?: Date | null;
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
    expiresAt: doc.expiresAt,
    ...(doc.confirmedAt ? { confirmedAt: doc.confirmedAt } : {}),
    ...(doc.firstMessageExpiresAt
      ? { firstMessageExpiresAt: doc.firstMessageExpiresAt }
      : {}),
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
  async createOrGetMatch(
    userA: string,
    userB: string,
    expiresAt: Date,
    options?: { firstMessageExpiresAt?: Date }
  ): Promise<MatchRecord> {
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
              expiresAt,
              ...(options?.firstMessageExpiresAt
                ? { firstMessageExpiresAt: options.firstMessageExpiresAt }
                : {}),
              locationConsent: {},
              createdAt: m.createdAt,
              updatedAt: now,
            };
            mockMatches.set(m.id, revived);
            return revived;
          }
          return m;
        }
      }
      const now = new Date();
      const record: MatchRecord = {
        id: randomUUID(),
        users,
        userPairKey,
        status: 'PENDING_DATE',
        expiresAt,
        ...(options?.firstMessageExpiresAt
          ? { firstMessageExpiresAt: options.firstMessageExpiresAt }
          : {}),
        locationConsent: {},
        createdAt: now,
        updatedAt: now,
      };
      mockMatches.set(record.id, record);
      return record;
    }

    const existing = await MatchModel.findOne({ userPairKey }).lean();
    if (existing) {
      if (existing.status === 'EXPIRED' || existing.status === 'UNMATCHED') {
        const revived = await MatchModel.findByIdAndUpdate(
          existing._id,
          {
            $set: {
              status: 'PENDING_DATE',
              expiresAt,
              locationConsent: {},
              ...(options?.firstMessageExpiresAt
                ? { firstMessageExpiresAt: options.firstMessageExpiresAt }
                : {}),
            },
            $unset: {
              confirmedAt: 1,
              firstMessageSentAt: 1,
              unmatchedBy: 1,
              locationShareExpiresAt: 1,
              ...(!options?.firstMessageExpiresAt
                ? { firstMessageExpiresAt: 1 }
                : {}),
            },
          },
          { returnDocument: 'after' }
        ).lean();
        if (revived) return mapMatchDoc(revived);
      }
      return mapMatchDoc(existing);
    }

    const created = await MatchModel.create({
      users,
      userPairKey,
      status: 'PENDING_DATE',
      expiresAt,
      ...(options?.firstMessageExpiresAt
        ? { firstMessageExpiresAt: options.firstMessageExpiresAt }
        : {}),
      locationConsent: {},
    });
    return mapMatchDoc(created);
  },

  async findById(matchId: string): Promise<MatchRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockMatches.get(matchId) ?? null;
    }
    const doc = await MatchModel.findById(matchId).lean();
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

    const doc = await MatchModel.findByIdAndUpdate(
      matchId,
      { $set: { status, ...extra } },
      { new: true }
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
      delete updated.firstMessageExpiresAt;
      mockMatches.set(matchId, updated);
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

  async unmatch(matchId: string, userId: string): Promise<MatchRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMatches.get(matchId);
      if (!existing) return null;
      const updated: MatchRecord = {
        ...existing,
        status: 'UNMATCHED',
        unmatchedBy: userId,
        locationConsent: {},
        updatedAt: now,
      };
      delete updated.locationShareExpiresAt;
      mockMatches.set(matchId, updated);
      return updated;
    }

    const doc = await MatchModel.findByIdAndUpdate(
      matchId,
      {
        $set: {
          status: 'UNMATCHED',
          unmatchedBy: userId,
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
    shareExpiresAt?: Date
  ): Promise<MatchRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockMatches.get(matchId);
      if (!existing) return null;
      const consent = { ...(existing.locationConsent ?? {}), [userId]: enabled };
      const bothEnabled =
        Boolean(consent[existing.users[0]]) &&
        Boolean(consent[existing.users[1]]);

      const updated: MatchRecord = {
        ...existing,
        locationConsent: consent,
        updatedAt: now,
      };
      if (bothEnabled && shareExpiresAt) {
        updated.locationShareExpiresAt = shareExpiresAt;
      } else {
        delete updated.locationShareExpiresAt;
      }
      mockMatches.set(matchId, updated);
      return updated;
    }

    const existingDoc = await MatchModel.findById(matchId).lean();
    if (!existingDoc) return null;
    const mapped = mapMatchDoc(existingDoc);
    const consent = { ...(mapped.locationConsent ?? {}), [userId]: enabled };
    const bothEnabled =
      Boolean(consent[mapped.users[0]]) && Boolean(consent[mapped.users[1]]);

    const updateOp =
      bothEnabled && shareExpiresAt
        ? {
            $set: {
              [`locationConsent.${userId}`]: enabled,
              locationShareExpiresAt: shareExpiresAt,
            },
          }
        : {
            $set: { [`locationConsent.${userId}`]: enabled },
            $unset: { locationShareExpiresAt: 1 },
          };

    const doc = await MatchModel.findByIdAndUpdate(matchId, updateOp, {
      new: true,
    }).lean();
    return doc ? mapMatchDoc(doc) : null;
  },

  async expireUnmessagedMatches(now = new Date()): Promise<MatchRecord[]> {
    if (!isDatabaseEnabled()) {
      const expired: MatchRecord[] = [];
      for (const [id, m] of mockMatches.entries()) {
        if (
          m.status !== 'EXPIRED' &&
          m.status !== 'UNMATCHED' &&
          !m.firstMessageSentAt &&
          m.firstMessageExpiresAt &&
          m.firstMessageExpiresAt <= now
        ) {
          const updated: MatchRecord = {
            ...m,
            status: 'EXPIRED',
            updatedAt: now,
          };
          mockMatches.set(id, updated);
          expired.push(updated);
        }
      }
      return expired;
    }

    const docs = await MatchModel.find({
      status: { $nin: ['EXPIRED', 'UNMATCHED'] },
      firstMessageSentAt: { $exists: false },
      firstMessageExpiresAt: { $lte: now },
    }).lean();
    if (docs.length === 0) return [];
    const ids = docs.map((d) => d._id);
    await MatchModel.updateMany(
      { _id: { $in: ids } },
      { $set: { status: 'EXPIRED' } }
    );
    return docs.map((d) => mapMatchDoc({ ...d, status: 'EXPIRED' }));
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
      { _id: { $in: ids } },
      { $set: { locationConsent: {} }, $unset: { locationShareExpiresAt: 1 } }
    );
    return docs.map((d) => mapMatchDoc(d));
  },
};
