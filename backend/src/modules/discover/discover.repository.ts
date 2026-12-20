import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { SwipeModel } from './swipe.model.js';

export type SwipeAction = 'LIKE' | 'PASS';

export interface SwipeRecord {
  id: string;
  swiperId: string;
  targetUserId: string;
  action: SwipeAction;
  createdAt: Date;
}

const mockSwipes = new Map<string, SwipeRecord>();

export const discoverRepository = {
  async findSwipe(
    swiperId: string,
    targetUserId: string
  ): Promise<SwipeRecord | null> {
    const key = `${swiperId}:${targetUserId}`;
    if (!isDatabaseEnabled()) {
      return mockSwipes.get(key) ?? null;
    }
    const doc = await SwipeModel.findOne({ swiperId, targetUserId }).lean();
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      swiperId: doc.swiperId,
      targetUserId: doc.targetUserId,
      action: doc.action as SwipeAction,
      createdAt: doc.createdAt,
    };
  },

  async createSwipe(input: {
    swiperId: string;
    targetUserId: string;
    action: SwipeAction;
  }): Promise<SwipeRecord> {
    const key = `${input.swiperId}:${input.targetUserId}`;
    if (!isDatabaseEnabled()) {
      const record: SwipeRecord = {
        id: randomUUID(),
        ...input,
        createdAt: new Date(),
      };
      mockSwipes.set(key, record);
      return record;
    }

    const doc = await SwipeModel.create(input);
    return {
      id: doc._id.toString(),
      swiperId: doc.swiperId,
      targetUserId: doc.targetUserId,
      action: doc.action as SwipeAction,
      createdAt: doc.createdAt,
    };
  },

  async getSwipedTargetIds(swiperId: string): Promise<string[]> {
    if (!isDatabaseEnabled()) {
      const ids: string[] = [];
      for (const s of mockSwipes.values()) {
        if (s.swiperId === swiperId) ids.push(s.targetUserId);
      }
      return ids;
    }

    const docs = await SwipeModel.find({ swiperId })
      .select('targetUserId')
      .lean();
    return docs.map((d) => d.targetUserId);
  },

  async getIncomingLikes(targetUserId: string): Promise<SwipeRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockSwipes.values()]
        .filter((s) => s.targetUserId === targetUserId && s.action === 'LIKE')
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }

    const docs = await SwipeModel.find({ targetUserId, action: 'LIKE' })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      swiperId: d.swiperId,
      targetUserId: d.targetUserId,
      action: d.action as SwipeAction,
      createdAt: d.createdAt,
    }));
  },

  async deleteSwipe(swiperId: string, targetUserId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      mockSwipes.delete(`${swiperId}:${targetUserId}`);
      return;
    }
    await SwipeModel.deleteOne({ swiperId, targetUserId });
  },
};
