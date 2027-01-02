import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { env } from '../../config/env.js';
import { ForbiddenError, ServiceUnavailableError } from '../../utils/errors.js';
import { AiInteractionModel } from './ai.model.js';
import { AiConsentModel, type AiConsentStatus } from './aiConsent.model.js';
import { AiTwinProfileModel } from './aiTwinProfile.model.js';
import { getRedisClient } from '../../config/cache.js';

const mockAiInteractions = new Map<string, any>();
const mockAiTwinProfiles = new Map<string, any>();
const mockAiConsents = new Map<
  string,
  {
    userId: string;
    status: AiConsentStatus;
    consentedAt: Date | null;
    withdrawnAt: Date | null;
    policyVersion: string;
    syncPreferences: string[];
    consentVersion: number;
    consentToken: string;
  }
>();

let lastIssuedConsentVersion = 0;

function nextConsentVersion(prevVersion = 0): number {
  const candidate = Math.max(
    prevVersion + 1,
    Date.now() * 1000,
    lastIssuedConsentVersion + 1
  );
  lastIssuedConsentVersion = candidate;
  return candidate;
}

const userConsentLocks = new Map<string, Promise<unknown>>();

async function withUserConsentLock<T>(
  userId: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = userConsentLocks.get(userId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const tracked = next.catch(() => undefined);
  userConsentLocks.set(userId, tracked);
  try {
    return await next;
  } finally {
    if (userConsentLocks.get(userId) === tracked) {
      userConsentLocks.delete(userId);
    }
  }
}

function useInMemoryFallback(): boolean {
  if (isDatabaseEnabled()) {
    return false;
  }
  if (env.isProduction || !env.isMockMode) {
    throw new ServiceUnavailableError(
      'Database is temporarily unavailable. Please try again.',
      'DATABASE_UNAVAILABLE'
    );
  }
  return true;
}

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

    if (useInMemoryFallback()) {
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

  async createInteractionIfConsentActive(
    input: {
      userId: string;
      featureType: string;
      prompt: string;
      response: string;
      provider: string;
      tokensUsed: number;
      costUsd: number;
      status?: string;
    },
    expectedConsentVersion: number,
    expectedConsentToken?: string,
    onCommitted?: (interaction: any) => void
  ): Promise<any> {
    return withUserConsentLock(input.userId, async () => {
      if (useInMemoryFallback()) {
        const current = mockAiConsents.get(input.userId);
        if (
          !current ||
          current.status !== 'OPTED_IN' ||
          current.consentVersion !== expectedConsentVersion ||
          (expectedConsentToken && current.consentToken !== expectedConsentToken)
        ) {
          throw new ForbiddenError(
            'AI consent was withdrawn during processing',
            'CONSENT_REQUIRED'
          );
        }
        const created = await this.createInteraction(input);
        onCommitted?.(created);
        return created;
      }

      const consentQuery: Record<string, unknown> = {
        userId: input.userId,
        status: 'OPTED_IN',
        consentVersion: expectedConsentVersion,
      };
      if (expectedConsentToken) {
        consentQuery.consentToken = expectedConsentToken;
      }

      const preConsent = await AiConsentModel.findOne(consentQuery).lean();
      if (!preConsent) {
        throw new ForbiddenError(
          'AI consent was withdrawn during processing',
          'CONSENT_REQUIRED'
        );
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

      const postConsent = await AiConsentModel.findOne(consentQuery).lean();
      if (!postConsent) {
        await AiInteractionModel.deleteOne({ _id: created._id }).catch(
          () => undefined
        );
        throw new ForbiddenError(
          'AI consent was withdrawn during processing',
          'CONSENT_REQUIRED'
        );
      }

      const mapped = mapDoc(created);
      onCommitted?.(mapped);
      return mapped;
    });
  },

  async getInteractions(userId: string): Promise<any[]> {
    if (useInMemoryFallback()) {
      return [...mockAiInteractions.values()].filter((i) => i.userId === userId);
    }

    const docs = await AiInteractionModel.find({ userId }).lean();
    return docs.map(mapDoc);
  },

  async getInteraction(id: string): Promise<any | null> {
    if (useInMemoryFallback()) {
      return mockAiInteractions.get(id) || null;
    }

    const doc = await AiInteractionModel.findById(id);
    return doc ? mapDoc(doc) : null;
  },

  async deleteInteraction(id: string): Promise<void> {
    if (useInMemoryFallback()) {
      mockAiInteractions.delete(id);
      return;
    }
    await AiInteractionModel.deleteOne({ _id: id });
  },

  async getConsent(userId: string): Promise<{
    userId: string;
    status: AiConsentStatus;
    consentedAt: Date | null;
    withdrawnAt: Date | null;
    policyVersion: string;
    syncPreferences: string[];
    consentVersion: number;
    consentToken: string;
  } | null> {
    if (useInMemoryFallback()) {
      return mockAiConsents.get(userId) ?? null;
    }
    const doc = await AiConsentModel.findOne({ userId }).lean();
    if (!doc) return null;
    return {
      userId: doc.userId,
      status: doc.status as AiConsentStatus,
      consentedAt: doc.consentedAt ?? null,
      withdrawnAt: doc.withdrawnAt ?? null,
      policyVersion: doc.policyVersion,
      syncPreferences: doc.syncPreferences ?? [],
      consentVersion: doc.consentVersion ?? 1,
      consentToken: doc.consentToken ?? '',
    };
  },

  async grantConsent(
    userId: string,
    syncPreferences: string[] = [],
    policyVersion = 'r2-ai-v1'
  ) {
    return withUserConsentLock(userId, async () => {
      const now = new Date();
      const consentToken = randomUUID();
      if (useInMemoryFallback()) {
        const prevVersion = mockAiConsents.get(userId)?.consentVersion ?? 0;
        const record = {
          userId,
          status: 'OPTED_IN' as const,
          consentedAt: now,
          withdrawnAt: null,
          policyVersion,
          syncPreferences,
          consentVersion: nextConsentVersion(prevVersion),
          consentToken,
        };
        mockAiConsents.set(userId, record);
        return record;
      }
      const existing = await AiConsentModel.findOne({ userId })
        .select({ consentVersion: 1 })
        .lean();
      const consentVersion = nextConsentVersion(existing?.consentVersion ?? 0);
      const doc = await AiConsentModel.findOneAndUpdate(
        { userId },
        {
          $set: {
            status: 'OPTED_IN',
            consentedAt: now,
            withdrawnAt: null,
            policyVersion,
            syncPreferences,
            consentVersion,
            consentToken,
          },
        },
        { upsert: true, new: true }
      ).lean();
      return {
        userId: doc!.userId,
        status: doc!.status as AiConsentStatus,
        consentedAt: doc!.consentedAt ?? now,
        withdrawnAt: null,
        policyVersion: doc!.policyVersion,
        syncPreferences: doc!.syncPreferences ?? [],
        consentVersion: doc!.consentVersion ?? consentVersion,
        consentToken: doc!.consentToken ?? consentToken,
      };
    });
  },

  async withdrawConsent(userId: string) {
    return withUserConsentLock(userId, async () => {
      const now = new Date();
      const consentToken = randomUUID();
      if (useInMemoryFallback()) {
        const existing = mockAiConsents.get(userId);
        const record = {
          userId,
          status: 'OPTED_OUT' as const,
          consentedAt: existing?.consentedAt ?? null,
          withdrawnAt: now,
          policyVersion: 'r2-ai-v1',
          syncPreferences: [],
          consentVersion: nextConsentVersion(existing?.consentVersion ?? 0),
          consentToken,
        };
        mockAiConsents.set(userId, record);
        mockAiTwinProfiles.delete(userId);
        for (const [id, item] of mockAiInteractions.entries()) {
          if (item.userId === userId) {
            mockAiInteractions.delete(id);
          }
        }
        return record;
      }

      const existing = await AiConsentModel.findOne({ userId })
        .select({ consentVersion: 1 })
        .lean();
      const consentVersion = nextConsentVersion(existing?.consentVersion ?? 0);

      const [doc] = await Promise.all([
        AiConsentModel.findOneAndUpdate(
          { userId },
          {
            $set: {
              status: 'OPTED_OUT',
              withdrawnAt: now,
              syncPreferences: [],
              consentVersion,
              consentToken,
            },
          },
          { upsert: true, new: true }
        ).lean(),
        AiInteractionModel.deleteMany({ userId }),
        AiTwinProfileModel.deleteOne({ userId }),
      ]);

      return {
        userId: doc!.userId,
        status: doc!.status as AiConsentStatus,
        consentedAt: doc!.consentedAt ?? null,
        withdrawnAt: doc!.withdrawnAt ?? now,
        policyVersion: doc!.policyVersion,
        syncPreferences: doc!.syncPreferences ?? [],
        consentVersion: doc!.consentVersion ?? consentVersion,
        consentToken: doc!.consentToken ?? consentToken,
      };
    });
  },

  async getTwinProfile(userId: string) {
    if (useInMemoryFallback()) {
      return mockAiTwinProfiles.get(userId) ?? null;
    }
    const doc = await AiTwinProfileModel.findOne({ userId }).lean();
    return doc
      ? {
          id: doc._id.toString(),
          userId: doc.userId,
          interests: doc.interests,
          tonePreference: doc.tonePreference,
          permittedSyncFields: doc.permittedSyncFields,
          memorySummary: doc.memorySummary,
          expiresAt: doc.expiresAt,
        }
      : null;
  },

  async upsertTwinProfile(
    userId: string,
    input: {
      interests?: string[];
      tonePreference?: 'WARM' | 'PLAYFUL' | 'DIRECT' | 'THOUGHTFUL';
      permittedSyncFields?: string[];
      memorySummary?: string;
    },
    expectedConsentVersion?: number,
    expectedConsentToken?: string
  ) {
    return withUserConsentLock(userId, async () => {
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      if (useInMemoryFallback()) {
        const current = mockAiConsents.get(userId);
        if (
          !current ||
          current.status !== 'OPTED_IN' ||
          (expectedConsentVersion !== undefined &&
            current.consentVersion !== expectedConsentVersion) ||
          (expectedConsentToken && current.consentToken !== expectedConsentToken)
        ) {
          throw new ForbiddenError(
            'Explicit AI consent is required before saving AI Twin preferences',
            'CONSENT_REQUIRED'
          );
        }
        const existing = mockAiTwinProfiles.get(userId) ?? {
          id: randomUUID(),
          userId,
          interests: [],
          tonePreference: 'WARM',
          permittedSyncFields: [],
          memorySummary: '',
        };
        const updated = {
          ...existing,
          ...(input.interests !== undefined ? { interests: input.interests } : {}),
          ...(input.tonePreference !== undefined
            ? { tonePreference: input.tonePreference }
            : {}),
          ...(input.permittedSyncFields !== undefined
            ? { permittedSyncFields: input.permittedSyncFields }
            : {}),
          ...(input.memorySummary !== undefined
            ? { memorySummary: input.memorySummary }
            : {}),
          expiresAt,
        };
        mockAiTwinProfiles.set(userId, updated);
        return updated;
      }

      const consentQuery: Record<string, unknown> = {
        userId,
        status: 'OPTED_IN',
      };
      if (expectedConsentVersion !== undefined) {
        consentQuery.consentVersion = expectedConsentVersion;
      }
      if (expectedConsentToken) {
        consentQuery.consentToken = expectedConsentToken;
      }

      const preConsent = await AiConsentModel.findOne(consentQuery).lean();
      if (!preConsent) {
        throw new ForbiddenError(
          'Explicit AI consent is required before saving AI Twin preferences',
          'CONSENT_REQUIRED'
        );
      }

      const doc = await AiTwinProfileModel.findOneAndUpdate(
        { userId },
        {
          $set: {
            ...(input.interests !== undefined ? { interests: input.interests } : {}),
            ...(input.tonePreference !== undefined
              ? { tonePreference: input.tonePreference }
              : {}),
            ...(input.permittedSyncFields !== undefined
              ? { permittedSyncFields: input.permittedSyncFields }
              : {}),
            ...(input.memorySummary !== undefined
              ? { memorySummary: input.memorySummary }
              : {}),
            expiresAt,
          },
        },
        { upsert: true, new: true }
      ).lean();

      const postConsent = await AiConsentModel.findOne(consentQuery).lean();
      if (!postConsent) {
        await AiTwinProfileModel.deleteOne({ userId }).catch(() => undefined);
        throw new ForbiddenError(
          'Explicit AI consent is required before saving AI Twin preferences',
          'CONSENT_REQUIRED'
        );
      }

      return {
        id: doc!._id.toString(),
        userId: doc!.userId,
        interests: doc!.interests,
        tonePreference: doc!.tonePreference,
        permittedSyncFields: doc!.permittedSyncFields,
        memorySummary: doc!.memorySummary,
        expiresAt: doc!.expiresAt,
      };
    });
  },

  async deleteUserAiData(userId: string): Promise<void> {
    return withUserConsentLock(userId, async () => {
      if (useInMemoryFallback()) {
        mockAiConsents.delete(userId);
        mockAiTwinProfiles.delete(userId);
        for (const [id, item] of mockAiInteractions.entries()) {
          if (item.userId === userId) {
            mockAiInteractions.delete(id);
          }
        }
        return;
      }
      await Promise.all([
        AiConsentModel.deleteOne({ userId }),
        AiInteractionModel.deleteMany({ userId }),
        AiTwinProfileModel.deleteOne({ userId }),
      ]);
    });
  },
};