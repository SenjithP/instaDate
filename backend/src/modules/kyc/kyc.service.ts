import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { cache } from '../../config/cache.js';
import { isDatabaseEnabled } from '../../config/database.js';
import { env, isConfiguredSecret } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '../../utils/errors.js';
import { userRepository } from '../users/user.repository.js';
import { KycVerificationModel } from './kyc.model.js';
import { verificationRecordRepository } from './verificationRecord.repository.js';

export type KycDocType = 'DRIVING_LICENCE' | 'PASSPORT' | 'GOVT_ID';
export type KycMethod = 'AGE_ESTIMATION' | 'GOVT_ID';
export type KycResult = 'VERIFIED' | 'PENDING' | 'REJECTED';

export interface KycRecord {
  id: string;
  userId: string;
  docType: KycDocType;
  result: KycResult;
  reviewedAt: Date;
  sessionId?: string;
  sessionUrl?: string;
}

export interface KycSessionResult {
  recordId: string;
  sessionId: string;
  url: string;
  status: 'PENDING';
  provider: 'didit';
  docType: KycDocType;
  method: KycMethod;
}

export interface KycProviderAdapter {
  readonly providerName: string;
  verifyDocument(input: {
    userId: string;
    docType: KycDocType;
  }): Promise<{ result: KycResult; reviewedAt: Date }>;
}

function getDiditRuntimeConfig(method: KycMethod): {
  apiKey: string;
  webhookSecret: string;
  webhookSecretPrevious?: string;
  workflowId: string;
  baseUrl: string;
  callbackUrl?: string;
} {
  const apiKey = process.env.DIDIT_API_KEY ?? env.DIDIT_API_KEY;
  const webhookSecret =
    process.env.DIDIT_WEBHOOK_SECRET ?? env.DIDIT_WEBHOOK_SECRET;
  const webhookSecretPrevious =
    process.env.DIDIT_WEBHOOK_SECRET_PREVIOUS ??
    env.DIDIT_WEBHOOK_SECRET_PREVIOUS;
  const estimation = process.env.DIDIT_WORKFLOW_ID ?? env.DIDIT_WORKFLOW_ID;
  const governmentId = process.env.DIDIT_ID_WORKFLOW_ID ?? env.DIDIT_ID_WORKFLOW_ID;
  const workflowId = method === 'GOVT_ID' ? governmentId : estimation;
  const baseUrl = (
    process.env.DIDIT_API_BASE_URL ?? env.DIDIT_API_BASE_URL
  ).replace(/\/+$/, '');
  const callbackUrl =
    process.env.DIDIT_CALLBACK_URL ?? env.DIDIT_CALLBACK_URL;

  if (!isConfiguredSecret(apiKey) || !isConfiguredSecret(webhookSecret) ||
      (env.isProduction && (!callbackUrl?.startsWith('https://') || !URL.canParse(callbackUrl) ||
        !baseUrl.startsWith('https://'))) ||
      !isConfiguredSecret(workflowId) || estimation?.trim() === governmentId?.trim()) {
    throw new ServiceUnavailableError(
      'Age verification provider (Didit) is not configured. Please try again later.',
      'AGE_VERIFICATION_UNCONFIGURED'
    );
  }

  return {
    apiKey: apiKey!.trim(),
    webhookSecret: webhookSecret?.trim() ?? '',
    ...(isConfiguredSecret(webhookSecretPrevious)
      ? { webhookSecretPrevious: webhookSecretPrevious!.trim() }
      : {}),
    workflowId: workflowId!.trim(),
    baseUrl,
    ...(callbackUrl ? { callbackUrl: callbackUrl.trim() } : {}),
  };
}

function sortKeysRecursively(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysRecursively);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortKeysRecursively(
        (value as Record<string, unknown>)[key]
      );
    }
    return sorted;
  }
  return value;
}

export function canonicalizeDiditPayload(payload: unknown): string {
  return JSON.stringify(sortKeysRecursively(payload));
}

function safeHexCompare(expectedHex: string, actualHex: string): boolean {
  const cleanExpected = expectedHex.trim().toLowerCase();
  const cleanActual = actualHex.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanActual) || cleanExpected.length !== cleanActual.length) {
    return false;
  }
  const a = Buffer.from(cleanExpected, 'utf8');
  const b = Buffer.from(cleanActual, 'utf8');
  return timingSafeEqual(a, b);
}

function computeAgeUtc(dob: Date, now: Date = new Date()): number {
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

export function extractAgeFromDecision(decision: Record<string, unknown>, method: KycMethod): number | null {
  const checks = method === 'GOVT_ID' ? decision.id_verifications : decision.liveness_checks;
  if (!Array.isArray(checks) || checks.length !== 1 || checks[0]?.status !== 'Approved') return null;
  const check = checks[0];
  const age = method === 'GOVT_ID' ? check.age : check.age_estimation;
  if (age != null && (!Number.isFinite(age) || age < 0 || age > 130)) return null;
  if (method === 'AGE_ESTIMATION') return age ?? null;
  if (age != null && !Number.isInteger(age)) return null;
  if (check.date_of_birth == null) return age ?? null;
  const dob = new Date(check.date_of_birth);
  if (!Number.isFinite(dob.getTime()) || dob.toISOString().slice(0, 10) !== check.date_of_birth) return null;
  const years = computeAgeUtc(dob);
  if (years < 0 || years > 130) return null;
  return Math.min(years, age ?? years);
}

function extractSafeDeclineReason(payload: Record<string, unknown>): string {
  const status = typeof payload.status === 'string' ? payload.status : '';
  if (status === 'Abandoned' || status === 'Expired') {
    return 'Your age verification session expired or was cancelled. Please try again.';
  }
  const decision =
    payload.decision && typeof payload.decision === 'object'
      ? (payload.decision as Record<string, unknown>)
      : undefined;
  const idVerifications = Array.isArray(decision?.id_verifications)
    ? (decision!.id_verifications as Array<Record<string, unknown>>)
    : [];
  const firstId = idVerifications[0];
  const warnings = Array.isArray(firstId?.warnings)
    ? (firstId!.warnings as Array<Record<string, unknown>>)
    : [];
  if (warnings.length > 0) {
    const shortDesc = warnings[0]?.short_description;
    if (typeof shortDesc === 'string' && shortDesc.trim().length > 0) {
      return shortDesc.trim();
    }
  }
  return 'We could not confirm your age or document details. Please retry with a valid government ID or clear lighting.';
}

class DiditKycProvider {
  async createSession(input: {
    userId: string;
    docType: KycDocType;
    method: KycMethod;
  }): Promise<{ sessionId: string; url: string }> {
    const config = getDiditRuntimeConfig(input.method);
    const endpoint = `${config.baseUrl}/v3/session/`;

    const response = await fetch(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey,
      },
      body: JSON.stringify({
        workflow_id: config.workflowId,
        vendor_data: input.userId,
        ...(config.callbackUrl
          ? { callback: config.callbackUrl }
          : {}),
        metadata: {
          docType: input.docType,
          method: input.method,
        },
      }),
    });

    if (!response.ok) {
      logger.warn(
        { status: response.status },
        'Didit session creation failed'
      );
      throw new ServiceUnavailableError(
        'Age verification service is temporarily unavailable. Please try again.',
        'AGE_VERIFICATION_PROVIDER_ERROR'
      );
    }

    const data = (await response.json()) as {
      session_id?: string;
      url?: string;
      session_url?: string;
    };

    const url = data.url ?? data.session_url;
    if (!data.session_id || !url || !URL.canParse(url) || new URL(url).protocol !== 'https:') {
      throw new ServiceUnavailableError(
        'Age verification provider returned an invalid session response.',
        'AGE_VERIFICATION_PROVIDER_ERROR'
      );
    }

    return {
      sessionId: data.session_id,
      url,
    };
  }
}

const defaultDiditProvider = new DiditKycProvider();
let activeKycProvider: KycProviderAdapter | null = null;
const kycRecordsMemory = new Map<string, KycRecord>();

export function setKycProvider(provider: KycProviderAdapter | null): void {
  if (env.NODE_ENV !== 'test') throw new Error('Provider overrides require test mode');
  activeKycProvider = provider;
}

export const kycVerificationService = {
  async startAgeVerificationSession(input: {
    userId: string;
    docType?: KycDocType;
    method?: KycMethod;
    consentAccepted: boolean;
    callbackUrl?: string;
  }): Promise<KycSessionResult> {
    if (!input.consentAccepted) {
      throw new BadRequestError(
        'Please accept the age verification privacy notice to continue.',
        'PRIVACY_CONSENT_REQUIRED'
      );
    }

    const user = await userRepository.findById(input.userId);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!user.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }
    if (user.isUnderageBlocked) {
      throw new ForbiddenError(
        'Your account is restricted due to age eligibility (18+ required).',
        'UNDERAGE_BLOCKED'
      );
    }
    if (!user.communityRulesAcceptedAt) {
      throw new BadRequestError(
        'Please accept the Community Rules before age verification.',
        'COMMUNITY_RULES_REQUIRED'
      );
    }
    if (!user.media || user.media.length === 0) {
      throw new BadRequestError(
        'Please upload your profile photos before age verification.',
        'MEDIA_REQUIRED'
      );
    }

    const docType: KycDocType = input.docType ?? 'GOVT_ID';
    const method: KycMethod = input.method ?? 'AGE_ESTIMATION';

    const config = getDiditRuntimeConfig(method);
    const selfie = await verificationRecordRepository.findLatestByUserIdAndType(input.userId, 'LIVE_SELFIE');
    const previous = await verificationRecordRepository.findLatestByUserIdAndType(input.userId, 'AGE_ASSURANCE');
    if (!user.isPhotoVerified || selfie?.status !== 'APPROVED') {
      throw new ForbiddenError('Complete the live selfie first.', 'SELFIE_REQUIRED');
    }
    if (previous?.status === 'APPEALED' || previous?.status === 'APPROVED') {
      throw new ForbiddenError('Age verification is already under review or approved.', 'AGE_SESSION_BLOCKED');
    }
    const session = await defaultDiditProvider.createSession({
      userId: input.userId,
      docType,
      method,
    });

    const canonical = await verificationRecordRepository.create({
      userId: input.userId,
      type: 'AGE_ASSURANCE',
      provider: 'didit',
      mediaUrls: [],
      legacySource: 'didit',
      legacySourceId: session.sessionId,
      meta: {
        docType,
        method,
        sessionId: session.sessionId,
        workflowId: config.workflowId,
        consentAcceptedAt: new Date().toISOString(),
      },
    });

    return {
      recordId: canonical.id,
      sessionId: session.sessionId,
      url: session.url,
      status: 'PENDING',
      provider: 'didit',
      docType,
      method,
    };
  },

  verifyDiditWebhookSignature(params: {
    headers: Record<string, string | string[] | undefined>;
    rawBody?: Buffer | string;
    parsedBody: Record<string, unknown>;
  }): void {
    const webhookSecret =
      process.env.DIDIT_WEBHOOK_SECRET ?? env.DIDIT_WEBHOOK_SECRET;
    if (!isConfiguredSecret(webhookSecret)) {
      throw new ServiceUnavailableError(
        'Didit webhook secret is not configured',
        'AGE_VERIFICATION_UNCONFIGURED'
      );
    }
    const primarySecret = webhookSecret!.trim();
    const prevSecretRaw =
      process.env.DIDIT_WEBHOOK_SECRET_PREVIOUS ??
      env.DIDIT_WEBHOOK_SECRET_PREVIOUS;
    const prevSecret = isConfiguredSecret(prevSecretRaw)
      ? prevSecretRaw!.trim()
      : null;

    const getHeader = (name: string): string | undefined => {
      const val = params.headers[name] ?? params.headers[name.toLowerCase()];
      return Array.isArray(val) ? val[0] : val;
    };

    const timestampHeader = getHeader('x-timestamp');
    if (!timestampHeader) {
      throw new UnauthorizedError(
        'Missing X-Timestamp webhook header',
        'INVALID_WEBHOOK_TIMESTAMP'
      );
    }
    const tsSeconds = Number(timestampHeader);
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(tsSeconds) || Math.abs(nowSeconds - tsSeconds) > 300) {
      throw new UnauthorizedError(
        'Webhook timestamp is outside the allowed 300-second window',
        'INVALID_WEBHOOK_TIMESTAMP'
      );
    }

    if (params.parsedBody.timestamp !== undefined && Number(params.parsedBody.timestamp) !== tsSeconds) {
      throw new UnauthorizedError('Mismatched event timestamp', 'INVALID_WEBHOOK_TIMESTAMP');
    }
    const sigV2 = getHeader('x-signature-v2');
    const sigV2Prev = getHeader('x-signature-v2-previous');
    const sigLegacy = getHeader('x-signature');

    if (sigV2) {
      const canonical = canonicalizeDiditPayload(params.parsedBody);
      const expectedPrimary = createHmac('sha256', primarySecret)
        .update(canonical, 'utf8')
        .digest('hex');
      if (safeHexCompare(expectedPrimary, sigV2)) {
        return;
      }
      if (prevSecret && sigV2Prev) {
        const expectedPrev = createHmac('sha256', prevSecret)
          .update(canonical, 'utf8')
          .digest('hex');
        if (safeHexCompare(expectedPrev, sigV2Prev)) {
          return;
        }
      }
      throw new UnauthorizedError(
        'Invalid Didit webhook signature',
        'INVALID_WEBHOOK_SIGNATURE'
      );
    }

    if (sigLegacy && params.rawBody !== undefined) {
      const rawBuf = Buffer.isBuffer(params.rawBody)
        ? params.rawBody
        : Buffer.from(params.rawBody, 'utf8');
      const expectedLegacy = createHmac('sha256', primarySecret)
        .update(rawBuf)
        .digest('hex');
      if (safeHexCompare(expectedLegacy, sigLegacy)) {
        return;
      }
      throw new UnauthorizedError(
        'Invalid Didit webhook signature',
        'INVALID_WEBHOOK_SIGNATURE'
      );
    }

    throw new UnauthorizedError(
      'Missing Didit webhook signature header',
      'INVALID_WEBHOOK_SIGNATURE'
    );
  },

  async processDiditWebhook(payload: Record<string, unknown>): Promise<{
    processed: boolean;
    deduplicated?: boolean;
    status?: string;
  }> {
    const sessionId = payload.session_id;
    if (typeof sessionId !== 'string' || !sessionId || typeof payload.status !== 'string') {
      throw new BadRequestError('Invalid Didit event.', 'INVALID_WEBHOOK_PAYLOAD');
    }
    if (payload.webhook_type && payload.webhook_type !== 'status.updated') return { processed: false };
    const record = await verificationRecordRepository.findByLegacySource('didit', sessionId);
    const method = record?.meta?.method;
    if (!record || record.provider !== 'didit' || record.type !== 'AGE_ASSURANCE' ||
        !record.meta?.consentAcceptedAt || record.userId !== payload.vendor_data ||
        (method !== 'AGE_ESTIMATION' && method !== 'GOVT_ID') ||
        !record.meta.workflowId || record.meta.workflowId !== payload.workflow_id) {
      throw new BadRequestError('Unknown or mismatched Didit session.', 'INVALID_WEBHOOK_SESSION');
    }
    const userId = record.userId;
    const latest = await verificationRecordRepository.findLatestByUserIdAndType(userId, 'AGE_ASSURANCE');
    if (latest?.id !== record.id || latest.appeal) return { processed: false };
    const user = await userRepository.findById(userId);
    if (!user?.isActive) return { processed: false };

    const terminal = ['Approved', 'Declined', 'Abandoned', 'Expired'].includes(payload.status);
    if (!terminal) return { processed: true, status: latest.status };
    let deduplicated = true;
    if (latest.status === 'PENDING') {
      const config = getDiditRuntimeConfig(method);
      // Re-read the authoritative session. Notifications can arrive out of order,
      // or without a decision, and are never themselves proof of age.
      const response = await fetch(
        config.baseUrl + '/v3/session/' + encodeURIComponent(sessionId) + '/decision/',
        { headers: { 'x-api-key': config.apiKey }, redirect: 'error', signal: AbortSignal.timeout(10000) }
      );
      if (!response.ok) throw new ServiceUnavailableError('Didit decision unavailable.', 'DIDIT_RETRY');
      const decision = await response.json() as Record<string, unknown>;
      if ((env.isProduction && decision.environment !== 'live') ||
          decision.session_id !== sessionId || decision.workflow_id !== record.meta.workflowId ||
          decision.vendor_data !== userId || decision.status !== payload.status) {
        throw new ServiceUnavailableError('Didit decision has not matched the notification.', 'DIDIT_RETRY');
      }
      const age = extractAgeFromDecision(decision, method);
      const underage = age !== null && age < 18;
      const approved = payload.status === 'Approved' && age !== null && !underage;
      const reason = underage ? 'You must be 18 or older to use MeetNow.'
        : payload.status === 'Approved' ? 'Age could not be confirmed. Please retry with government ID.'
        : extractSafeDeclineReason({ status: payload.status, decision });
      deduplicated = !(await verificationRecordRepository.finishDidit(
        record.id, approved ? 'APPROVED' : 'REJECTED',
        underage ? 'UNDERAGE_DECLINED' : approved ? 'APPROVED' : 'DECLINED',
        approved ? undefined : reason
      ));
    }

    const current = await verificationRecordRepository.findLatestByUserIdAndType(userId, 'AGE_ASSURANCE');
    if (current?.id !== record.id || current.appeal ||
        (current.status !== 'APPROVED' && current.status !== 'REJECTED')) return { processed: false };
    const blocked = current.decision === 'UNDERAGE_DECLINED';
    const approved = current.status === 'APPROVED' && !user.isUnderageBlocked;
    if (user.isAgeVerified !== approved || (blocked && !user.isUnderageBlocked)) {
      const updated = await userRepository.updateById(userId, {
        isAgeVerified: approved,
        ...(blocked ? { isUnderageBlocked: true } : {}),
        ...(approved && current.reviewedAt ? { ageVerifiedAt: current.reviewedAt } : {}),
        ...(approved && user.isPhotoVerified && !user.isOnboardingComplete
          ? { onboardingStep: 'VERIFIED_COMPLETED' } : {}),
      });
      if (!updated) throw new ServiceUnavailableError('Verification update incomplete.', 'DIDIT_RETRY');
    }
    await cache.del('user:profile:' + userId);
    return { processed: true, deduplicated, status: blocked ? 'UNDERAGE_BLOCKED' : current.status };
  },

  async submitKyc(userId: string, docType: KycDocType): Promise<KycRecord> {
    if (env.NODE_ENV !== 'test' || !activeKycProvider) {
      throw new BadRequestError('Start a consented verification session.', 'KYC_SESSION_REQUIRED');
    }
    const outcome = await activeKycProvider.verifyDocument({ userId, docType });
    const mappedStatus =
      outcome.result === 'VERIFIED'
        ? 'APPROVED'
        : outcome.result === 'REJECTED'
          ? 'REJECTED'
          : 'PENDING';

    const canonical = await verificationRecordRepository.create({
      userId,
      type: 'AGE_ASSURANCE',
      provider: activeKycProvider.providerName,
      mediaUrls: [],
      meta: { docType, provider: activeKycProvider.providerName },
    });
    if (mappedStatus !== 'PENDING') {
      await verificationRecordRepository.updateStatus(
        canonical.id,
        mappedStatus,
        outcome.result
      );
    }
    if (mappedStatus === 'APPROVED') {
      await userRepository.updateById(userId, {
        isAgeVerified: true,
        ageVerifiedAt: outcome.reviewedAt,
      });
    }

    if (!isDatabaseEnabled()) {
      const record: KycRecord = {
        id: randomUUID(),
        userId,
        docType,
        result: outcome.result,
        reviewedAt: outcome.reviewedAt,
      };
      kycRecordsMemory.set(userId, record);
      return record;
    }

    const created = await KycVerificationModel.create({
      userId,
      docType,
      result: outcome.result,
      reviewedAt: outcome.reviewedAt,
    });

    return {
      id: created._id.toString(),
      userId: created.userId,
      docType: created.docType as KycDocType,
      result: created.result as KycResult,
      reviewedAt: created.reviewedAt,
    };
  },
};
