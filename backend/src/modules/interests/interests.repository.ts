import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { InterestModel } from './interest.model.js';

export type InterestStatus = 'PENDING' | 'ACCEPTED' | 'SKIPPED' | 'EXPIRED';

export interface InterestRecord {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: InterestStatus;
  expiresAt: Date;
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const mockInterests = new Map<string, InterestRecord>();

function mapDoc(doc: {
  _id: { toString(): string };
  fromUserId: string;
  toUserId: string;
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
    if (!isDatabaseEnabled()) {
      const now = new Date();
      const record: InterestRecord = {
        id: randomUUID(),
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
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
      status: 'PENDING',
      expiresAt: input.expiresAt,
    });
    return mapDoc(created);
  },

  async findById(id: string): Promise<InterestRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockInterests.get(id) ?? null;
    }
    const doc = await InterestModel.findById(id);
    return doc ? mapDoc(doc) : null;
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
        if (
          isActivePending ||
          item.status === 'ACCEPTED' ||
          item.status === 'SKIPPED'
        ) {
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
          { status: { $in: ['ACCEPTED', 'SKIPPED'] } },
        ],
      },
      { toUserId: 1 }
    ).lean();
    return [...new Set(docs.map((d) => d.toUserId))];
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
};
