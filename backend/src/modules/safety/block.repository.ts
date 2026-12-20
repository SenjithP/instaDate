import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { BlockModel, type BlockDocument } from './block.model.js';

export interface BlockRecord {
  id: string;
  actorUserId: string;
  targetUserId: string;
  reason?: string;
  legacySource?: string;
  legacySourceId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const mockBlocks = new Map<string, BlockRecord>();

function mapDoc(doc: BlockDocument | any): BlockRecord {
  return {
    id: doc._id.toString(),
    actorUserId: doc.actorUserId,
    targetUserId: doc.targetUserId,
    reason: doc.reason,
    legacySource: doc.legacySource,
    legacySourceId: doc.legacySourceId,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const blockRepository = {
  async create(input: {
    actorUserId: string;
    targetUserId: string;
    reason?: string;
    legacySource?: string;
    legacySourceId?: string;
  }): Promise<BlockRecord> {
    if (!isDatabaseEnabled()) {
      const key = `${input.actorUserId}:${input.targetUserId}`;
      const existing = mockBlocks.get(key);
      if (existing) {
        return existing;
      }
      const record: BlockRecord = {
        id: randomUUID(),
        ...input,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      mockBlocks.set(key, record);
      return record;
    }

    try {
      const doc = await BlockModel.findOneAndUpdate(
        { actorUserId: input.actorUserId, targetUserId: input.targetUserId },
        { $setOnInsert: { ...input } },
        {
          upsert: true,
          returnDocument: 'after',
          setDefaultsOnInsert: true,
        }
      ).lean();
      return mapDoc(doc);
    } catch (err: any) {
      if (err?.code === 11000) {
        const existing = await this.findByActorAndTarget(
          input.actorUserId,
          input.targetUserId
        );
        if (existing) return existing;
      }
      throw err;
    }
  },

  async findById(blockId: string): Promise<BlockRecord | null> {
    if (!isDatabaseEnabled()) {
      return [...mockBlocks.values()].find((b) => b.id === blockId) ?? null;
    }
    const doc = await BlockModel.findById(blockId).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByActor(actorUserId: string): Promise<BlockRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockBlocks.values()]
        .filter((b) => b.actorUserId === actorUserId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await BlockModel.find({ actorUserId }).sort({ createdAt: -1 }).lean();
    return docs.map(mapDoc);
  },

  async findByTarget(targetUserId: string): Promise<BlockRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockBlocks.values()]
        .filter((b) => b.targetUserId === targetUserId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await BlockModel.find({ targetUserId }).sort({ createdAt: -1 }).lean();
    return docs.map(mapDoc);
  },

  async findByActorAndTarget(actorUserId: string, targetUserId: string): Promise<BlockRecord | null> {
    if (!isDatabaseEnabled()) {
      const key = `${actorUserId}:${targetUserId}`;
      return mockBlocks.get(key) ?? null;
    }
    const doc = await BlockModel.findOne({ actorUserId, targetUserId }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async exists(actorUserId: string, targetUserId: string): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const key = `${actorUserId}:${targetUserId}`;
      return mockBlocks.has(key);
    }
    const result = await BlockModel.exists({ actorUserId, targetUserId });
    return Boolean(result);
  },

  async delete(actorUserId: string, targetUserId: string): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const key = `${actorUserId}:${targetUserId}`;
      return mockBlocks.delete(key);
    }
    const result = await BlockModel.deleteOne({ actorUserId, targetUserId });
    return result.deletedCount > 0;
  },

  async countByActor(actorUserId: string): Promise<number> {
    if (!isDatabaseEnabled()) {
      return [...mockBlocks.values()].filter((b) => b.actorUserId === actorUserId).length;
    }
    return BlockModel.countDocuments({ actorUserId });
  },

  async countByTarget(targetUserId: string): Promise<number> {
    if (!isDatabaseEnabled()) {
      return [...mockBlocks.values()].filter((b) => b.targetUserId === targetUserId).length;
    }
    return BlockModel.countDocuments({ targetUserId });
  },
};