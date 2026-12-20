import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { InterestModel } from './interest.model.js';

export type InterestStatus = 'PENDING' | 'ACCEPTED' | 'SKIPPED' | 'EXPIRED' | 'WITHDRAWN';

export interface InterestRecord {
  id: string;
  fromUserId: string;
  toUserId: string;
  pairKey: string;
  status: InterestStatus;
  expiresAt: Date;
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

function makePairKey(a: string, b: string): string {
  return [a, b].sort().join(':');
}

const mockInterests = new Map<string, InterestRecord>();

function mapDoc(doc: {
  _id: { toString(): string };
  fromUserId: string;
  toUserId: string;
  pairKey?: string;
  status: string;
  expiresAt: Date;
  respondedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): InterestRecord {
  return {
    id: doc._id.toString(),
    fromUserId: doc.fromUserId,
    toUserId: doc.toUserId,
    pairKey: doc.pairKey ?? makePairKey(doc.fromUserId, doc.toUserId),
    status: doc.status as InterestStatus,
    expiresAt: doc.expiresAt,
    ...(doc.respondedAt ? { respondedAt: doc.respondedAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const interestsRepository = {
  async createInterest(input: {
    fromUserId: string;
    toUserId: string;
    expiresAt: Date;
  }): Promise<InterestRecord> {
    const pairKey = makePairKey(input.fromUserId, input.toUserId);
    if (!isDatabaseEnabled()) {
      const now = new Date();
      const record: InterestRecord = {
        id: randomUUID(),
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
        pairKey,
        status: 'PENDING',
        expiresAt: input.expiresAt,
        createdAt: now,
        updatedAt: now,
      };
      mockInterests.set(record.id, record);
      return record;
    }

    const created = await InterestModel.create({
      fromUserId: input.fromUserId,
      toUserId: input.toUserId,
      pairKey,
      status: 'PENDING',
      expiresAt: input.expiresAt,
    });
    return mapDoc(created);
  },

  async createOrResolvePendingInterest(input: {
    fromUserId: string;
    toUserId: string;
    expiresAt: Date;
    now?: Date;
  }): Promise<
    | { kind: 'CREATED'; interest: InterestRecord }
    | { kind: 'ALREADY_PENDING'; interest: InterestRecord }
    | { kind: 'REVERSE_PENDING'; interest: InterestRecord }
  > {
    const now = input.now ?? new Date();
    const pairKey = makePairKey(input.fromUserId, input.toUserId);

    if (!isDatabaseEnabled()) {
      // Synchronous check-and-insert so concurrent mock-mode calls cannot both create PENDING
      for (const [id, item] of mockInterests.entries()) {
        if (item.pairKey === pairKey && item.status === 'PENDING') {
          if (item.expiresAt <= now) {
            mockInterests.set(id, { ...item, status: 'EXPIRED', updatedAt: now });
            continue;
          }
          if (item.fromUserId === input.toUserId) {
            return { kind: 'REVERSE_PENDING', interest: item };
          }
          return { kind: 'ALREADY_PENDING', interest: item };
        }
      }
      const record: InterestRecord = {
        id: randomUUID(),
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
        pairKey,
        status: 'PENDING',
        expiresAt: input.expiresAt,
        createdAt: now,
        updatedAt: now,
      };
      mockInterests.set(record.id, record);
      return { kind: 'CREATED', interest: record };
    }

    // Expire any stale pending interest for this pair first
    await InterestModel.updateMany(
      { pairKey, status: 'PENDING', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED' } }
    );

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const created = await InterestModel.create({
          fromUserId: input.fromUserId,
          toUserId: input.toUserId,
          pairKey,
          status: 'PENDING',
          expiresAt: input.expiresAt,
        });
        return { kind: 'CREATED', interest: mapDoc(created) };
      } catch (err: any) {
        if (err?.code !== 11000) throw err;
        const existing = await InterestModel.findOne({ pairKey, status: 'PENDING' });
        if (!existing) continue;
        if (existing.expiresAt <= now) {
          await InterestModel.updateOne(
            { _id: existing._id, status: 'PENDING', expiresAt: { $lte: now } },
            { $set: { status: 'EXPIRED' } }
          );
          continue;
        }
        const mapped = mapDoc(existing);
        if (mapped.fromUserId === input.toUserId) {
          return { kind: 'REVERSE_PENDING', interest: mapped };
        }
        return { kind: 'ALREADY_PENDING', interest: mapped };
      }
    }

    throw new Error('Failed to create or resolve pending interest');
  },

  async findById(id: string): Promise<InterestRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockInterests.get(id) ?? null;
    }
    const doc = await InterestModel.findById(id);
    return doc ? mapDoc(doc) : null;
  },

  async deletePendingById(id: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockInterests.get(id);
      if (existing && existing.status === 'PENDING') {
        mockInterests.delete(id);
      }
      return;
    }
    await InterestModel.deleteOne({ _id: id, status: 'PENDING' });
  },

  async cleanupPendingForPair(userA: string, userB: string): Promise<number> {
    const pairKey = makePairKey(userA, userB);
    if (!isDatabaseEnabled()) {
      let removed = 0;
      for (const [id, item] of mockInterests.entries()) {
        if (item.pairKey === pairKey && item.status === 'PENDING') {
          mockInterests.delete(id);
          removed += 1;
        }
      }
      return removed;
    }
    const res = await InterestModel.deleteMany({ pairKey, status: 'PENDING' });
    return res.deletedCount ?? 0;
  },

  async findPendingBetween(
    fromUserId: string,
    toUserId: string
  ): Promise<InterestRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const item of mockInterests.values()) {
        if (
          item.fromUserId === fromUserId &&
          item.toUserId === toUserId &&
          item.status === 'PENDING' &&
          item.expiresAt > now
        ) {
          return item;
        }
      }
      return null;
    }

    const doc = await InterestModel.findOne({
      fromUserId,
      toUserId,
      status: 'PENDING',
      expiresAt: { $gt: now },
    });
    return doc ? mapDoc(doc) : null;
  },

  async findPendingSentByUser(
    fromUserId: string,
    now = new Date()
  ): Promise<InterestRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockInterests.values()]
        .filter(
          (item) =>
            item.fromUserId === fromUserId &&
            item.status === 'PENDING' &&
            item.expiresAt > now
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }

    const docs = await InterestModel.find({
      fromUserId,
      status: 'PENDING',
      expiresAt: { $gt: now },
    })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map(mapDoc);
  },

  async updateStatus(
    id: string,
    status: InterestStatus,
    respondedAt?: Date
  ): Promise<InterestRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockInterests.get(id);
      if (!existing) return null;
      const updated: InterestRecord = {
        ...existing,
        status,
        ...(respondedAt ? { respondedAt } : {}),
        updatedAt: new Date(),
      };
      mockInterests.set(id, updated);
      return updated;
    }

    const doc = await InterestModel.findByIdAndUpdate(
      id,
      {
        $set: {
          status,
          ...(respondedAt ? { respondedAt } : {}),
        },
      },
      { new: true }
    );
    return doc ? mapDoc(doc) : null;
  },

  async getExcludedTargetIdsForSender(fromUserId: string): Promise<string[]> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const ids = new Set<string>();
      for (const item of mockInterests.values()) {
        if (item.fromUserId !== fromUserId) continue;
        const isActivePending =
          item.status === 'PENDING' && item.expiresAt > now;
        if (isActivePending || item.status === 'SKIPPED') {
          ids.add(item.toUserId);
        }
      }
      return [...ids];
    }

    const docs = await InterestModel.find(
      {
        fromUserId,
        $or: [
          { status: 'PENDING', expiresAt: { $gt: now } },
          { status: 'SKIPPED' },
        ],
      },
      { toUserId: 1 }
    ).lean();
    return [...new Set(docs.map((d) => d.toUserId))];
  },

  async withdrawPendingInterest(
    id: string,
    fromUserId: string,
    now = new Date()
  ): Promise<{ ok: true; interest: InterestRecord } | { ok: false; reason: 'NOT_FOUND' | 'FORBIDDEN' | 'EXPIRED' | 'NOT_PENDING'; interest?: InterestRecord }> {
    if (!isDatabaseEnabled()) {
      const existing = mockInterests.get(id);
      if (!existing) return { ok: false, reason: 'NOT_FOUND' };
      if (existing.fromUserId !== fromUserId) return { ok: false, reason: 'FORBIDDEN', interest: existing };
      if (existing.status !== 'PENDING') return { ok: false, reason: 'NOT_PENDING', interest: existing };
      if (existing.expiresAt <= now) {
        const exp: InterestRecord = { ...existing, status: 'EXPIRED', updatedAt: now };
        mockInterests.set(id, exp);
        return { ok: false, reason: 'EXPIRED', interest: exp };
      }
      const updated: InterestRecord = {
        ...existing,
        status: 'WITHDRAWN',
        respondedAt: now,
        updatedAt: now,
      };
      mockInterests.set(id, updated);
      return { ok: true, interest: updated };
    }

    const updatedDoc = await InterestModel.findOneAndUpdate(
      { _id: id, fromUserId, status: 'PENDING', expiresAt: { $gt: now } },
      { $set: { status: 'WITHDRAWN', respondedAt: now } },
      { new: true }
    );
    if (updatedDoc) {
      return { ok: true, interest: mapDoc(updatedDoc) };
    }

    const existing = await InterestModel.findById(id);
    if (!existing) return { ok: false, reason: 'NOT_FOUND' };
    const mapped = mapDoc(existing);
    if (mapped.fromUserId !== fromUserId) return { ok: false, reason: 'FORBIDDEN', interest: mapped };
    if (mapped.status === 'PENDING' && mapped.expiresAt <= now) {
      await InterestModel.updateOne({ _id: id, status: 'PENDING' }, { $set: { status: 'EXPIRED' } });
      return { ok: false, reason: 'EXPIRED', interest: { ...mapped, status: 'EXPIRED' } };
    }
    return { ok: false, reason: 'NOT_PENDING', interest: mapped };
  },

  async acceptPendingInterest(
    id: string,
    toUserId: string,
    now = new Date()
  ): Promise<{ ok: true; interest: InterestRecord } | { ok: false; reason: 'NOT_FOUND' | 'FORBIDDEN' | 'EXPIRED' | 'NOT_PENDING'; interest?: InterestRecord }> {
    if (!isDatabaseEnabled()) {
      const existing = mockInterests.get(id);
      if (!existing) return { ok: false, reason: 'NOT_FOUND' };
      if (existing.toUserId !== toUserId) return { ok: false, reason: 'FORBIDDEN', interest: existing };
      if (existing.status !== 'PENDING') return { ok: false, reason: 'NOT_PENDING', interest: existing };
      if (existing.expiresAt <= now) {
        const exp: InterestRecord = { ...existing, status: 'EXPIRED', updatedAt: now };
        mockInterests.set(id, exp);
        return { ok: false, reason: 'EXPIRED', interest: exp };
      }
      const updated: InterestRecord = {
        ...existing,
        status: 'ACCEPTED',
        respondedAt: now,
        updatedAt: now,
      };
      mockInterests.set(id, updated);
      return { ok: true, interest: updated };
    }

    const updatedDoc = await InterestModel.findOneAndUpdate(
      { _id: id, toUserId, status: 'PENDING', expiresAt: { $gt: now } },
      { $set: { status: 'ACCEPTED', respondedAt: now } },
      { new: true }
    );
    if (updatedDoc) {
      return { ok: true, interest: mapDoc(updatedDoc) };
    }

    const existing = await InterestModel.findById(id);
    if (!existing) return { ok: false, reason: 'NOT_FOUND' };
    const mapped = mapDoc(existing);
    if (mapped.toUserId !== toUserId) return { ok: false, reason: 'FORBIDDEN', interest: mapped };
    if (mapped.status === 'PENDING' && mapped.expiresAt <= now) {
      await InterestModel.updateOne({ _id: id, status: 'PENDING' }, { $set: { status: 'EXPIRED' } });
      return { ok: false, reason: 'EXPIRED', interest: { ...mapped, status: 'EXPIRED' } };
    }
    return { ok: false, reason: 'NOT_PENDING', interest: mapped };
  },

  async terminatePendingInterestsBetween(
    userA: string,
    userB: string,
    now = new Date()
  ): Promise<number> {
    if (!isDatabaseEnabled()) {
      let count = 0;
      for (const [id, item] of mockInterests.entries()) {
        if (
          item.status === 'PENDING' &&
          ((item.fromUserId === userA && item.toUserId === userB) ||
            (item.fromUserId === userB && item.toUserId === userA))
        ) {
          mockInterests.set(id, { ...item, status: 'EXPIRED', respondedAt: now, updatedAt: now });
          count += 1;
        }
      }
      return count;
    }

    const res = await InterestModel.updateMany(
      {
        status: 'PENDING',
        $or: [
          { fromUserId: userA, toUserId: userB },
          { fromUserId: userB, toUserId: userA },
        ],
      },
      { $set: { status: 'EXPIRED', respondedAt: now } }
    );
    return res.modifiedCount ?? 0;
  },

  async expirePendingInterests(now = new Date()): Promise<InterestRecord[]> {
    if (!isDatabaseEnabled()) {
      const expired: InterestRecord[] = [];
      for (const [id, item] of mockInterests.entries()) {
        if (item.status === 'PENDING' && item.expiresAt <= now) {
          const updated: InterestRecord = {
            ...item,
            status: 'EXPIRED',
            updatedAt: now,
          };
          mockInterests.set(id, updated);
          expired.push(updated);
        }
      }
      return expired;
    }

    const docs = await InterestModel.find({
      status: 'PENDING',
      expiresAt: { $lte: now },
    });
    if (docs.length === 0) return [];
    const ids = docs.map((d) => d._id);
    await InterestModel.updateMany(
      { _id: { $in: ids } },
      { $set: { status: 'EXPIRED' } }
    );
    return docs.map((d) =>
      mapDoc({ ...d.toObject(), _id: d._id, status: 'EXPIRED' })
    );
  },

  async findPendingReceivedByUser(
    toUserId: string,
    now = new Date()
  ): Promise<InterestRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockInterests.values()]
        .filter(
          (i) =>
            i.toUserId === toUserId &&
            i.status === 'PENDING' &&
            i.expiresAt > now
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }

    const docs = await InterestModel.find({
      toUserId,
      status: 'PENDING',
      expiresAt: { $gt: now },
    })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map((d) => mapDoc(d));
  },

  async findActivePending(
    fromUserId: string,
    toUserId: string,
    now = new Date()
  ): Promise<InterestRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const i of mockInterests.values()) {
        if (
          i.fromUserId === fromUserId &&
          i.toUserId === toUserId &&
          i.status === 'PENDING' &&
          i.expiresAt > now
        ) {
          return i;
        }
      }
      return null;
    }

    const doc = await InterestModel.findOne({
      fromUserId,
      toUserId,
      status: 'PENDING',
      expiresAt: { $gt: now },
    }).lean();
    return doc ? mapDoc(doc) : null;
  },
};
