import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import type { AvailabilityWindowOption } from '../users/intentAvailability.js';
import {
  AreaNotifyModel,
  DiscoverySessionModel,
} from './discoverySession.model.js';

export type DiscoveryVibe =
  | 'Coffee now'
  | 'Walk'
  | 'Just chat'
  | 'Quick bite';

export interface DiscoverySessionRecord {
  id: string;
  userId: string;
  vibe: DiscoveryVibe;
  availabilityWindow: AvailabilityWindowOption;
  verifiedOnly: boolean;
  womenFirstOnly: boolean;
  skippedUserIds: string[];
  isActive: boolean;
  expiresAt: Date;
  warned10Min: boolean;
  stoppedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const mockSessions = new Map<string, DiscoverySessionRecord>();
const mockNotifySubs = new Map<
  string,
  { userId: string; geohashPrefix: string; expiresAt: Date }
>();

function mapDoc(doc: {
  _id: { toString(): string };
  userId: string;
  vibe: string;
  availabilityWindow?: string | null;
  verifiedOnly: boolean;
  womenFirstOnly: boolean;
  skippedUserIds: string[];
  isActive: boolean;
  expiresAt: Date;
  warned10Min: boolean;
  stoppedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): DiscoverySessionRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    vibe: doc.vibe as DiscoveryVibe,
    availabilityWindow: (doc.availabilityWindow ?? 'NOW') as AvailabilityWindowOption,
    verifiedOnly: doc.verifiedOnly,
    womenFirstOnly: doc.womenFirstOnly,
    skippedUserIds: [...doc.skippedUserIds],
    isActive: doc.isActive,
    expiresAt: doc.expiresAt,
    warned10Min: doc.warned10Min,
    ...(doc.stoppedAt ? { stoppedAt: doc.stoppedAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const discoveryRepository = {
  async findActiveByUserId(
    userId: string
  ): Promise<DiscoverySessionRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const s of mockSessions.values()) {
        if (s.userId === userId && s.isActive && s.expiresAt > now) return s;
      }
      return null;
    }
    const doc = await DiscoverySessionModel.findOne({
      userId,
      isActive: true,
      expiresAt: { $gt: now },
    })
      .sort({ createdAt: -1 })
      .lean();
    return doc ? mapDoc(doc) : null;
  },

  async startSession(input: {
    userId: string;
    vibe: DiscoveryVibe;
    availabilityWindow?: AvailabilityWindowOption;
    verifiedOnly: boolean;
    womenFirstOnly: boolean;
    expiresAt: Date;
  }): Promise<DiscoverySessionRecord> {
    const availabilityWindow = input.availabilityWindow ?? 'NOW';
    if (!isDatabaseEnabled()) {
      for (const [id, s] of mockSessions.entries()) {
        if (s.userId === input.userId && s.isActive) {
          mockSessions.set(id, {
            ...s,
            isActive: false,
            stoppedAt: new Date(),
          });
        }
      }
      const now = new Date();
      const record: DiscoverySessionRecord = {
        id: randomUUID(),
        userId: input.userId,
        vibe: input.vibe,
        availabilityWindow,
        verifiedOnly: input.verifiedOnly,
        womenFirstOnly: input.womenFirstOnly,
        skippedUserIds: [],
        isActive: true,
        expiresAt: input.expiresAt,
        warned10Min: false,
        createdAt: now,
        updatedAt: now,
      };
      mockSessions.set(record.id, record);
      return record;
    }

    await DiscoverySessionModel.updateMany(
      { userId: input.userId, isActive: true },
      { $set: { isActive: false, stoppedAt: new Date() } }
    );

    const created = await DiscoverySessionModel.create({
      userId: input.userId,
      vibe: input.vibe,
      availabilityWindow,
      verifiedOnly: input.verifiedOnly,
      womenFirstOnly: input.womenFirstOnly,
      expiresAt: input.expiresAt,
      isActive: true,
    });
    return mapDoc(created);
  },

  async extendActiveSession(
    userId: string,
    newExpiresAt: Date
  ): Promise<DiscoverySessionRecord | null> {
    const active = await this.findActiveByUserId(userId);
    if (!active) return null;

    if (!isDatabaseEnabled()) {
      const updated = {
        ...active,
        expiresAt: newExpiresAt,
        warned10Min: false,
        updatedAt: new Date(),
      };
      mockSessions.set(active.id, updated);
      return updated;
    }

    const doc = await DiscoverySessionModel.findByIdAndUpdate(
      active.id,
      { $set: { expiresAt: newExpiresAt, warned10Min: false } },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async stopActiveSessions(userId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const now = new Date();
      for (const [id, s] of mockSessions.entries()) {
        if (s.userId === userId && s.isActive) {
          mockSessions.set(id, { ...s, isActive: false, stoppedAt: now });
        }
      }
      return;
    }

    await DiscoverySessionModel.updateMany(
      { userId, isActive: true },
      { $set: { isActive: false, stoppedAt: new Date() } }
    );
  },

  async addSkippedUser(userId: string, targetUserId: string): Promise<void> {
    const active = await this.findActiveByUserId(userId);
    if (!active) return;

    if (!isDatabaseEnabled()) {
      if (!active.skippedUserIds.includes(targetUserId)) {
        mockSessions.set(active.id, {
          ...active,
          skippedUserIds: [...active.skippedUserIds, targetUserId],
        });
      }
      return;
    }

    await DiscoverySessionModel.findByIdAndUpdate(active.id, {
      $addToSet: { skippedUserIds: targetUserId },
    });
  },

  async listAllActiveSessions(): Promise<DiscoverySessionRecord[]> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      return [...mockSessions.values()].filter(
        (s) => s.isActive && s.expiresAt > now
      );
    }
    const docs = await DiscoverySessionModel.find({
      isActive: true,
      expiresAt: { $gt: now },
    }).lean();
    return docs.map(mapDoc);
  },

  async countRecentAreaSessions(since: Date): Promise<number> {
    if (!isDatabaseEnabled()) {
      const uniqueUsers = new Set<string>();
      for (const s of mockSessions.values()) {
        if (s.createdAt >= since) uniqueUsers.add(s.userId);
      }
      return uniqueUsers.size;
    }
    const userIds = await DiscoverySessionModel.distinct('userId', {
      createdAt: { $gte: since },
    });
    return userIds.length;
  },

  async expireAndWarnSessions(): Promise<{
    expiredUserIds: string[];
    warned10MinUserIds: string[];
  }> {
    const now = new Date();
    const tenMinFromNow = new Date(now.getTime() + 10 * 60_000);
    const expiredUserIds: string[] = [];
    const warned10MinUserIds: string[] = [];

    if (!isDatabaseEnabled()) {
      for (const [id, s] of mockSessions.entries()) {
        if (!s.isActive) continue;
        if (s.expiresAt <= now) {
          mockSessions.set(id, { ...s, isActive: false, stoppedAt: now });
          expiredUserIds.push(s.userId);
        } else if (!s.warned10Min && s.expiresAt <= tenMinFromNow) {
          mockSessions.set(id, { ...s, warned10Min: true });
          warned10MinUserIds.push(s.userId);
        }
      }
      return { expiredUserIds, warned10MinUserIds };
    }

    const expiredDocs = await DiscoverySessionModel.find({
      isActive: true,
      expiresAt: { $lte: now },
    })
      .select('userId')
      .lean();
    if (expiredDocs.length > 0) {
      await DiscoverySessionModel.updateMany(
        { isActive: true, expiresAt: { $lte: now } },
        { $set: { isActive: false, stoppedAt: now } }
      );
      expiredUserIds.push(...expiredDocs.map((d) => d.userId));
    }

    const warnDocs = await DiscoverySessionModel.find({
      isActive: true,
      warned10Min: false,
      expiresAt: { $gt: now, $lte: tenMinFromNow },
    })
      .select('userId')
      .lean();
    if (warnDocs.length > 0) {
      await DiscoverySessionModel.updateMany(
        {
          isActive: true,
          warned10Min: false,
          expiresAt: { $gt: now, $lte: tenMinFromNow },
        },
        { $set: { warned10Min: true } }
      );
      warned10MinUserIds.push(...warnDocs.map((d) => d.userId));
    }

    return { expiredUserIds, warned10MinUserIds };
  },

  async subscribeAreaNotify(input: {
    userId: string;
    geohashPrefix: string;
    expiresAt: Date;
  }): Promise<void> {
    if (!isDatabaseEnabled()) {
      mockNotifySubs.set(input.userId, input);
      return;
    }
    await AreaNotifyModel.findOneAndUpdate(
      { userId: input.userId },
      { $set: input },
      { upsert: true }
    );
  },

  async unsubscribeAreaNotify(userId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      mockNotifySubs.delete(userId);
      return;
    }
    await AreaNotifyModel.deleteMany({ userId });
  },
};
