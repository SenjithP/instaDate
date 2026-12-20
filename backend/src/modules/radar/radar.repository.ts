import { isDatabaseEnabled } from '../../config/database.js';
import { UserLiveLocationModel } from './radar.model.js';

export interface LiveLocationRecord {
  userId: string;
  fuzzedLat: number;
  fuzzedLng: number;
  exactLat: number;
  exactLng: number;
  accuracyMeters?: number;
  capturedAt?: Date;
  geohash: string;
  updatedAt: Date;
}

const mockLiveLocations = new Map<string, LiveLocationRecord>();

export const radarRepository = {
  async upsertLocation(record: LiveLocationRecord): Promise<void> {
    if (!isDatabaseEnabled()) {
      mockLiveLocations.set(record.userId, record);
      return;
    }

    await UserLiveLocationModel.findOneAndUpdate(
      { userId: record.userId },
      { $set: record },
      { upsert: true }
    );
  },

  async findByUserId(userId: string): Promise<LiveLocationRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockLiveLocations.get(userId) ?? null;
    }
    const doc = await UserLiveLocationModel.findOne({ userId })
      .select('+exactLat +exactLng')
      .lean();
    if (!doc) return null;
    return {
      userId: doc.userId,
      fuzzedLat: doc.fuzzedLat,
      fuzzedLng: doc.fuzzedLng,
      exactLat: doc.exactLat,
      exactLng: doc.exactLng,
      ...(typeof doc.accuracyMeters === 'number'
        ? { accuracyMeters: doc.accuracyMeters }
        : {}),
      ...(doc.capturedAt ? { capturedAt: doc.capturedAt } : {}),
      geohash: doc.geohash,
      updatedAt: doc.updatedAt,
    };
  },

  async findFreshLocations(
    userIds: string[],
    minUpdatedAt: Date
  ): Promise<LiveLocationRecord[]> {
    if (userIds.length === 0) return [];
    if (!isDatabaseEnabled()) {
      const set = new Set(userIds);
      return [...mockLiveLocations.values()].filter(
        (loc) => set.has(loc.userId) && loc.updatedAt >= minUpdatedAt
      );
    }

    const docs = await UserLiveLocationModel.find({
      userId: { $in: userIds },
      updatedAt: { $gte: minUpdatedAt },
    })
      .select('+exactLat +exactLng')
      .lean();

    return docs.map((d) => ({
      userId: d.userId,
      fuzzedLat: d.fuzzedLat,
      fuzzedLng: d.fuzzedLng,
      exactLat: d.exactLat,
      exactLng: d.exactLng,
      ...(typeof d.accuracyMeters === 'number'
        ? { accuracyMeters: d.accuracyMeters }
        : {}),
      ...(d.capturedAt ? { capturedAt: d.capturedAt } : {}),
      geohash: d.geohash,
      updatedAt: d.updatedAt,
    }));
  },

  async purgeStaleLocations(olderThan: Date): Promise<number> {
    if (!isDatabaseEnabled()) {
      let count = 0;
      for (const [uid, loc] of mockLiveLocations.entries()) {
        if (loc.updatedAt < olderThan) {
          mockLiveLocations.delete(uid);
          count += 1;
        }
      }
      return count;
    }

    const res = await UserLiveLocationModel.deleteMany({
      updatedAt: { $lt: olderThan },
    });
    return res.deletedCount ?? 0;
  },
};
