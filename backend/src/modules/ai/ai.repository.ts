import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { AiInteractionModel } from './ai.model.js';
import { getRedisClient } from '../../config/cache.js';

const mockAiInteractions = new Map<string, any>();

function mapDoc(doc: any): any {
  if (!doc) return null;
  return {
    id: doc._id ? doc._id.toString() : doc.id,
    userId: doc.userId,
    featureType: doc.featureType,
    prompt: doc.prompt,
    response: doc.response,
    provider: doc.provider,
    tokensUsed: doc.tokensUsed,
    costUsd: doc.costUsd,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const aiRepository = {
  async createInteraction(input: {
    userId: string;
    featureType: string;
    prompt: string;
    response: string;
    provider: string;
    tokensUsed: number;
    costUsd: number;
    status?: string;
  }): Promise<any> {
    const now = new Date();

    if (!isDatabaseEnabled()) {
      const record = {
        id: randomUUID(),
        userId: input.userId,
        featureType: input.featureType,
        prompt: input.prompt,
        response: input.response,
        provider: input.provider,
        tokensUsed: input.tokensUsed,
        costUsd: input.costUsd,
        status: input.status ?? 'SUCCESS',
        createdAt: now,
        updatedAt: now,
      };
      mockAiInteractions.set(record.id, record);
      return record;
    }

    const created = await AiInteractionModel.create({
      userId: input.userId,
      featureType: input.featureType as any,
      prompt: input.prompt,
      response: input.response,
      provider: input.provider,
      tokensUsed: input.tokensUsed,
      costUsd: input.costUsd,
      status: (input.status || 'SUCCESS') as any,
    });

    return mapDoc(created);
  },

  async getInteractions(userId: string): Promise<any[]> {
    if (!isDatabaseEnabled()) {
      return [...mockAiInteractions.values()].filter((i) => i.userId === userId);
    }

    const docs = await AiInteractionModel.find({ userId }).lean();
    return docs.map(mapDoc);
  },

  async getInteraction(id: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      return mockAiInteractions.get(id) || null;
    }

    const doc = await AiInteractionModel.findById(id);
    return doc ? mapDoc(doc) : null;
  },

  async deleteInteraction(id: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      mockAiInteractions.delete(id);
      return;
    }
    await AiInteractionModel.deleteOne({ _id: id });
  },
};