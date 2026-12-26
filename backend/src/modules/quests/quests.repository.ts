import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { QuestModel } from './quests.model.js';

const mockQuests = new Map<string, any>();

function mapDoc(doc: any): any {
  if (!doc) return null;
  return {
    id: doc._id ? doc._id.toString() : doc.id,
    title: doc.title,
    description: doc.description,
    category: doc.category,
    rewardType: doc.rewardType,
    rewardAmount: doc.rewardAmount,
    rewardItemId: doc.rewardItemId,
    expiresAt: doc.expiresAt,
    isRepeatable: doc.isRepeatable,
    checkpoints: doc.checkpoints,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const questsRepository = {
  async createQuest(input: {
    title: string;
    description: string;
    category: string;
    rewardType: string;
    rewardAmount: number;
    rewardItemId?: string;
    expiresAt?: Date;
    isRepeatable?: boolean;
    checkpoints?: any[];
    isActive?: boolean;
  }): Promise<any> {
    const now = new Date();

    if (!isDatabaseEnabled()) {
      const record = {
        id: randomUUID(),
        title: input.title,
        description: input.description,
        category: input.category,
        rewardType: input.rewardType,
        rewardAmount: input.rewardAmount,
        rewardItemId: input.rewardItemId,
        expiresAt: input.expiresAt,
        isRepeatable: input.isRepeatable ?? false,
        checkpoints: input.checkpoints ?? [],
        isActive: input.isActive ?? true,
        createdAt: now,
        updatedAt: now,
      };
      mockQuests.set(record.id, record);
      return record;
    }

    const created = await QuestModel.create({
      title: input.title,
      description: input.description,
      category: input.category as any,
      rewardType: input.rewardType as any,
      rewardAmount: input.rewardAmount,
      rewardItemId: input.rewardItemId as any,
      expiresAt: input.expiresAt as any,
      isRepeatable: input.isRepeatable ?? false,
      checkpoints: input.checkpoints ?? [],
      isActive: input.isActive ?? true,
    });

    return mapDoc(created);
  },

  async getQuest(id: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      return mockQuests.get(id) || null;
    }
    const doc = await QuestModel.findById(id).lean();
    return doc ? mapDoc(doc) : null;
  },

  async getActiveQuestByCategory(category: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      for (const [, quest] of mockQuests.entries()) {
        if (quest.category === category && quest.isActive) {
          return quest;
        }
      }
      return null;
    }
    const doc = await QuestModel.findOne({ category: category as any, isActive: true }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async updateQuest(id: string, updates: any): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockQuests.get(id);
      if (!existing) return null;
      const updated = { ...existing, ...updates, updatedAt: new Date() };
      mockQuests.set(id, updated);
      return updated;
    }

    const updated = await QuestModel.findByIdAndUpdate(
      id,
      { ...updates, updatedAt: new Date() },
      { new: true }
    ).lean();

    return updated ? mapDoc(updated) : null;
  },

  async completeCheckpoint(id: string, checkpointIndex: number): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockQuests.get(id);
      if (!existing) return null;
      if (existing.checkpoints[checkpointIndex]) {
        existing.checkpoints[checkpointIndex].isCompleted = true;
        existing.updatedAt = new Date();
        mockQuests.set(id, existing);
      }
      return existing;
    }

    const doc = await QuestModel.findById(id).lean();
    if (!doc || !doc.checkpoints || checkpointIndex < 0 || checkpointIndex >= doc.checkpoints.length) return null;

    const cp = doc.checkpoints[checkpointIndex];
    if (cp) {
      cp.isCompleted = true;
    }
    await QuestModel.findByIdAndUpdate(id, { checkpoints: doc.checkpoints });

    return mapDoc(doc);
  },
};