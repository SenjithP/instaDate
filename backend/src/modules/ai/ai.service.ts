import { createHash } from 'node:crypto';
import { cache, getRedisClient } from '../../config/cache.js';
import { env } from '../../config/env.js';
import { emitToUser } from '../../realtime/socket.js';
import {
  ForbiddenError,
  ServiceUnavailableError,
  TooManyRequestsError,
} from '../../utils/errors.js';
import { aiRepository } from './ai.repository.js';
import {
  aiProviderFactory,
  estimateTokens,
  getGeminiModelPricing,
  type AiProviderName,
} from './ai.provider.js';

const fallbackDailyUsage = new Map<string, { requests: number; costUsd: number }>();

const RESERVE_QUOTA_LUA = `
local reqKey = KEYS[1]
local costKey = KEYS[2]
local reqLimit = tonumber(ARGV[1])
local costLimit = tonumber(ARGV[2])
local reservedCost = tonumber(ARGV[3])
local ttl = tonumber(ARGV[4])

local curReq = tonumber(redis.call('GET', reqKey) or '0')
if curReq >= reqLimit then
  return {0, 'AI_DAILY_LIMIT_EXCEEDED', curReq}
end

local curCost = tonumber(redis.call('GET', costKey) or '0')
if (curCost + reservedCost) > costLimit then
  return {0, 'AI_DAILY_COST_LIMIT_EXCEEDED', curCost}
end

local nextReq = redis.call('INCR', reqKey)
if nextReq == 1 then
  redis.call('EXPIRE', reqKey, ttl)
end
local nextCost = redis.call('INCRBYFLOAT', costKey, reservedCost)
redis.call('EXPIRE', costKey, ttl)
return {1, nextReq, nextCost}
`;

const MAX_ESTIMATED_CALL_COST_USD = 0.01;
const MAX_OUTPUT_TOKENS_CAP = 512;

function computeMaxOutputTokens(prompt: string, budgetUsd: number): number {
  const pricing = getGeminiModelPricing(env.GEMINI_MODEL);
  const promptTokens = estimateTokens(prompt);
  const inputCostUsd = (promptTokens * pricing.inputPer1M) / 1_000_000;
  const remainingForOutput = budgetUsd - inputCostUsd;
  if (remainingForOutput <= 0) {
    return 0;
  }
  const affordableTokens = Math.floor(
    (remainingForOutput * 1_000_000) / pricing.outputPer1M
  );
  return Math.min(MAX_OUTPUT_TOKENS_CAP, Math.max(0, affordableTokens));
}

const APPROVED_GENERIC_TEMPLATE_PROMPTS = new Set<string>([
  'coffee meetup opener',
  'casual first date icebreaker',
  'music and coffee vibe check',
  'weekend walk conversation starter',
]);

function isApprovedGenericTemplate(
  featureType: string,
  sanitizedPrompt: string
): boolean {
  return (
    featureType === 'ICEBREAKER' &&
    APPROVED_GENERIC_TEMPLATE_PROMPTS.has(sanitizedPrompt.toLowerCase())
  );
}

function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Minimizes stored and transmitted PII/secrets/location/verification media in AI text.
 */
export function sanitizeAiText(text: string, maxLength = 500): string {
  return text
    .replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, '[REDACTED_MEDIA]')
    .replace(/https?:\/\/res\.cloudinary\.com\/\S+/gi, '[REDACTED_MEDIA]')
    .replace(/https?:\/\/\S*(kyc|selfie|verification|govt[-_]?id)\S*/gi, '[REDACTED_MEDIA]')
    .replace(/-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, '[REDACTED_LOCATION]')
    .replace(/(?:lat(?:itude)?|lng|lon(?:gitude)?)\s*[:=]\s*-?\d{1,3}\.\d+/gi, '[REDACTED_LOCATION]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/\+?\d[\d\s\-()]{7,}\d/g, '[REDACTED_PHONE]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
    .trim()
    .slice(0, maxLength);
}

async function reserveDailyQuota(
  userId: string,
  reservedCostUsd: number
): Promise<{
  reqKey: string;
  costKey: string;
  reservedCostUsd: number;
  redis: ReturnType<typeof getRedisClient>;
}> {
  const day = getUtcDayKey();
  const reqKey = `ai:quota:req:${userId}:${day}`;
  const costKey = `ai:quota:cost:${userId}:${day}`;
  const redis = getRedisClient();

  if (redis && redis.status === 'ready') {
    const res = (await redis.eval(
      RESERVE_QUOTA_LUA,
      2,
      reqKey,
      costKey,
      String(env.AI_DAILY_REQUEST_LIMIT),
      String(env.AI_DAILY_COST_LIMIT_USD),
      String(reservedCostUsd),
      '86400'
    )) as [number, string | number, string | number];

    if (res[0] === 0) {
      const code = String(res[1]);
      throw new TooManyRequestsError(
        code === 'AI_DAILY_COST_LIMIT_EXCEEDED'
          ? 'Daily AI budget limit reached'
          : `Daily AI request limit reached (${env.AI_DAILY_REQUEST_LIMIT} per day)`,
        code
      );
    }
    return { reqKey, costKey, reservedCostUsd, redis };
  }

  if (env.isProduction) {
    throw new ServiceUnavailableError(
      'AI quota service is temporarily unavailable',
      'AI_UNAVAILABLE'
    );
  }

  const memKey = `${userId}:${day}`;
  const entry = fallbackDailyUsage.get(memKey) ?? { requests: 0, costUsd: 0 };
  if (entry.requests >= env.AI_DAILY_REQUEST_LIMIT) {
    throw new TooManyRequestsError(
      `Daily AI request limit reached (${env.AI_DAILY_REQUEST_LIMIT} per day)`,
      'AI_DAILY_LIMIT_EXCEEDED'
    );
  }
  if (entry.costUsd + reservedCostUsd > env.AI_DAILY_COST_LIMIT_USD) {
    throw new TooManyRequestsError(
      'Daily AI budget limit reached',
      'AI_DAILY_COST_LIMIT_EXCEEDED'
    );
  }
  entry.requests += 1;
  entry.costUsd = Number((entry.costUsd + reservedCostUsd).toFixed(6));
  fallbackDailyUsage.set(memKey, entry);
  return { reqKey, costKey, reservedCostUsd, redis: null };
}

async function reconcileDailyCost(
  userId: string,
  costKey: string,
  redis: ReturnType<typeof getRedisClient>,
  reservedCostUsd: number,
  actualCostUsd: number
): Promise<void> {
  const safeActual =
    Number.isFinite(actualCostUsd) && actualCostUsd > 0 ? actualCostUsd : 0;
  const delta = Number((safeActual - reservedCostUsd).toFixed(6));
  if (delta === 0) return;
  if (redis && redis.status === 'ready') {
    await redis.incrbyfloat(costKey, delta);
    await redis.expire(costKey, 86400);
    return;
  }
  const memKey = `${userId}:${getUtcDayKey()}`;
  const entry = fallbackDailyUsage.get(memKey);
  if (entry) {
    entry.costUsd = Math.max(0, Number((entry.costUsd + delta).toFixed(6)));
  }
}

export class AiService {
  async generateResponse(
    userId: string,
    featureType: string,
    prompt: string,
    providerName: AiProviderName = env.AI_PROVIDER
  ): Promise<any> {
    const initialConsent = await aiRepository.getConsent(userId);
    if (!initialConsent || initialConsent.status !== 'OPTED_IN') {
      throw new ForbiddenError(
        'Explicit AI consent is required before using AI features',
        'CONSENT_REQUIRED'
      );
    }
    const expectedConsentVersion = initialConsent.consentVersion;
    const expectedConsentToken = initialConsent.consentToken;

    const sanitizedPrompt = sanitizeAiText(prompt, 500);
    if (!sanitizedPrompt) {
      throw new ForbiddenError(
        'Prompt does not contain valid processable text',
        'INVALID_PROMPT'
      );
    }

    const useSharedTemplateCache = isApprovedGenericTemplate(
      featureType,
      sanitizedPrompt
    );
    const templateKey = useSharedTemplateCache
      ? `ai:tpl:${createHash('sha256')
          .update(`${providerName}:${featureType}:${sanitizedPrompt.toLowerCase()}`)
          .digest('hex')}`
      : null;

    // Check shared template cache BEFORE reserving provider cost; uncached templates MUST reserve provider cost.
    const cachedText =
      templateKey && env.AI_CACHE_TTL_SECONDS > 0
        ? await cache.get<string>(templateKey)
        : null;

    if (cachedText !== null) {
      await reserveDailyQuota(userId, 0);

      const safeCached = sanitizeAiText(cachedText, 2000);
      const cachedInteraction = await aiRepository.createInteractionIfConsentActive(
        {
          userId,
          featureType,
          prompt: sanitizedPrompt,
          response: safeCached,
          provider: providerName,
          tokensUsed: 0,
          costUsd: 0,
          status: 'CACHED',
        },
        expectedConsentVersion,
        expectedConsentToken,
        () => {
          emitToUser(userId, 'ai_response_generated', {
            featureType,
            response: safeCached,
            provider: providerName,
            cached: true,
          });
        }
      );

      return cachedInteraction;
    }

    const reservationUsd = Math.min(
      MAX_ESTIMATED_CALL_COST_USD,
      Math.max(0, env.AI_DAILY_COST_LIMIT_USD)
    );
    const maxOutputTokens = computeMaxOutputTokens(
      sanitizedPrompt,
      reservationUsd
    );
    if (maxOutputTokens <= 0) {
      throw new TooManyRequestsError(
        'Daily AI budget limit reached',
        'AI_DAILY_COST_LIMIT_EXCEEDED'
      );
    }

    const { costKey, reservedCostUsd, redis } = await reserveDailyQuota(
      userId,
      reservationUsd
    );

    const provider = aiProviderFactory.getProvider(providerName);
    const result = await provider
      .getResponse(sanitizedPrompt, { maxOutputTokens })
      .catch(async (err) => {
        await reconcileDailyCost(userId, costKey, redis, reservedCostUsd, 0);
        if (err instanceof ServiceUnavailableError) {
          throw err;
        }
        throw new ServiceUnavailableError(
          'AI service temporarily unavailable',
          'AI_UNAVAILABLE'
        );
      });

    await reconcileDailyCost(
      userId,
      costKey,
      redis,
      reservedCostUsd,
      result.costUsd
    );

    if (
      !Number.isFinite(result.costUsd) ||
      result.costUsd > reservedCostUsd
    ) {
      throw new TooManyRequestsError(
        'AI response exceeded available daily budget',
        'AI_DAILY_COST_LIMIT_EXCEEDED'
      );
    }

    const safeResponse = sanitizeAiText(result.text, 2000);
    if (templateKey && env.AI_CACHE_TTL_SECONDS > 0) {
      await cache.set(templateKey, safeResponse, env.AI_CACHE_TTL_SECONDS);
    }

    const interaction = await aiRepository.createInteractionIfConsentActive(
      {
        userId,
        featureType,
        prompt: sanitizedPrompt,
        response: safeResponse,
        provider: provider.name,
        tokensUsed: result.totalTokens,
        costUsd: result.costUsd,
        status: 'SUCCESS',
      },
      expectedConsentVersion,
      expectedConsentToken,
      () => {
        emitToUser(userId, 'ai_response_generated', {
          featureType,
          response: safeResponse,
          provider: provider.name,
          tokensUsed: result.totalTokens,
          costUsd: result.costUsd,
          cached: false,
        });
      }
    );

    return interaction;
  }

  async getUserInteractions(userId: string): Promise<any[]> {
    return await aiRepository.getInteractions(userId);
  }

  async getInteraction(userId: string, interactionId: string): Promise<any | null> {
    const interactions = await aiRepository.getInteractions(userId);
    return interactions.find((i) => i.id === interactionId) || null;
  }

  async getConsentStatus(userId: string) {
    const consent = await aiRepository.getConsent(userId);
    return (
      consent ?? {
        userId,
        status: 'OPTED_OUT' as const,
        consentedAt: null,
        withdrawnAt: null,
        policyVersion: 'r2-ai-v1',
        syncPreferences: [],
        consentVersion: 0,
      }
    );
  }

  async optInConsent(userId: string, syncPreferences: string[] = []) {
    return aiRepository.grantConsent(userId, syncPreferences);
  }

  async withdrawConsent(userId: string) {
    return aiRepository.withdrawConsent(userId);
  }

  async getTwinProfile(userId: string) {
    return aiRepository.getTwinProfile(userId);
  }

  async upsertTwinProfile(
    userId: string,
    input: {
      interests?: string[];
      tonePreference?: 'WARM' | 'PLAYFUL' | 'DIRECT' | 'THOUGHTFUL';
      permittedSyncFields?: string[];
      memorySummary?: string;
    }
  ) {
    const consent = await aiRepository.getConsent(userId);
    if (!consent || consent.status !== 'OPTED_IN') {
      throw new ForbiddenError(
        'Explicit AI consent is required before saving AI Twin preferences',
        'CONSENT_REQUIRED'
      );
    }
    return aiRepository.upsertTwinProfile(
      userId,
      {
        ...input,
        ...(input.memorySummary !== undefined
          ? { memorySummary: sanitizeAiText(input.memorySummary, 500) }
          : {}),
      },
      consent.consentVersion,
      consent.consentToken
    );
  }

  async deleteUserAiData(userId: string): Promise<void> {
    await aiRepository.deleteUserAiData(userId);
  }
}