import { randomBytes } from 'node:crypto';
import { iso1A2Code } from '@rapideditor/country-coder';
import { cache } from '../../config/cache.js';
import { env } from '../../config/env.js';
import { logger, summarizeErrorForLog } from '../../config/logger.js';
import { throwIfRequestAborted } from '../../utils/requestDeadline.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import { emergencyContactRepository } from '../emergencyContact/emergencyContact.repository.js';
import { meetupsRepository } from '../meetups/meetups.repository.js';
import { computeAge } from '../profile/profile.service.js';
import { safetyRepository } from '../safety/safety.repository.js';
import {
  ensureLegacyEmergencyContactMigrated,
  hasCompletedLegacyContactMigration,
} from '../safety/safety.service.js';
import { userRepository } from '../users/user.repository.js';
import {
  sosRepository,
  type SosDeliveryStatus,
  type SosDispatchedRecipient,
} from './sos.repository.js';
import type {
  CancelSosInput,
  TriggerSosInput,
  UpdateSosLocationInput,
} from './sos.schemas.js';

export interface AlertDeliveryResult {
  providerMessageId?: string;
  ackAt?: string;
}

export interface AlertDispatcher {
  sendSosAlert(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    liveTrackingUrl: string;
    idempotencyKey?: string;
  }): Promise<AlertDeliveryResult | void>;
  reconcileSosAlert?(params: {
    liveTrackingUrl: string;
    sosEventId: string;
    recipientKey: string;
    toPhone: string;
    idempotencyKey: string;
  }): Promise<'SENT' | 'FAILED' | 'UNKNOWN'>;
  sendSosCancelled(params: {
    toPhone: string;
    contactName: string;
    userName: string;
  }): Promise<AlertDeliveryResult | void>;
  sendSafeHomeNotification?(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    meetupId: string;
  }): Promise<AlertDeliveryResult | void>;
  sendTrustedContactOptIn?(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    confirmUrl: string;
  }): Promise<AlertDeliveryResult | void>;
  sendDatePlanShare?(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    spotName: string;
    scheduledTime: string;
    shareUrl: string;
  }): Promise<AlertDeliveryResult | void>;
}

class DevLogAlertDispatcher implements AlertDispatcher {
  async sendSosAlert(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    liveTrackingUrl: string;
  }): Promise<void> {
    logger.warn(
      {
        toPhone: params.toPhone,
        contactName: params.contactName,
        userName: params.userName,
        liveTrackingUrl: params.liveTrackingUrl,
      },
      '[DEV SOS ALERT] Emergency SMS/WhatsApp/Push dispatched'
    );
  }

  async sendSosCancelled(params: {
    toPhone: string;
    contactName: string;
    userName: string;
  }): Promise<void> {
    logger.info(
      {
        toPhone: params.toPhone,
        contactName: params.contactName,
        userName: params.userName,
      },
      '[DEV SOS CANCELLED] Emergency contact notified that SOS was cancelled'
    );
  }

  async sendSafeHomeNotification(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    meetupId: string;
  }): Promise<void> {
    logger.info(
      {
        meetupId: params.meetupId,
      },
      '[DEV SAFE HOME] Safe-home notification logged in development mode (no real delivery)'
    );
  }

  async sendTrustedContactOptIn(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    confirmUrl: string;
  }): Promise<AlertDeliveryResult> {
    logger.info(
      {
        toPhone: params.toPhone,
        contactName: params.contactName,
        confirmUrl: params.confirmUrl,
      },
      '[DEV OPT-IN] Trusted contact opt-in link logged in development mode'
    );
    return { ackAt: new Date().toISOString() };
  }

  async sendDatePlanShare(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    spotName: string;
    scheduledTime: string;
    shareUrl: string;
  }): Promise<AlertDeliveryResult> {
    logger.info(
      {
        toPhone: params.toPhone,
        contactName: params.contactName,
        shareUrl: params.shareUrl,
      },
      '[DEV SHARE DATE] Date plan link logged in development mode'
    );
    return { ackAt: new Date().toISOString() };
  }
}

export const SOS_LINK_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours default (PD-015)

export const EMERGENCY_NUMBERS_BY_REGION: Readonly<Record<string, string>> = {
  US: '911',
  CA: '911',
  MX: '911',
  GB: '999',
  UK: '999',
  IE: '999',
  AU: '000',
  JP: '110',
  IN: '112',
  DE: '112',
  FR: '112',
  ES: '112',
  IT: '112',
  NL: '112',
  SE: '112',
  CH: '112',
  AT: '112',
  BE: '112',
  DK: '112',
  NO: '112',
  FI: '112',
  PT: '112',
  PL: '112',
  SG: '999',
  MY: '999',
  HK: '999',
  AE: '999',
  NZ: '111',
  KR: '112',
  BR: '190',
};

export function detectCountryFromCoords(lat: number, lng: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return iso1A2Code([lng, lat]) ?? null;
}

export function resolveEmergencyNumber(
  regionCode?: string | null,
  coords?: { lat?: number | null; lng?: number | null } | null
): string | null {
  if (regionCode && /^[A-Za-z]{2}$/.test(regionCode.trim())) {
    return EMERGENCY_NUMBERS_BY_REGION[regionCode.trim().toUpperCase()] ?? null;
  }
  if (coords && typeof coords.lat === 'number' && typeof coords.lng === 'number') {
    const detected = detectCountryFromCoords(coords.lat, coords.lng);
    return detected ? (EMERGENCY_NUMBERS_BY_REGION[detected] ?? null) : null;
  }
  return null;
}

export function resolveEffectiveSosExpiresAt(event: {
  expiresAt?: Date | null;
  createdAt?: Date | null;
}): Date | null {
  if (event.expiresAt instanceof Date && Number.isFinite(event.expiresAt.getTime())) {
    return event.expiresAt;
  }
  if (event.createdAt instanceof Date && Number.isFinite(event.createdAt.getTime())) {
    return new Date(event.createdAt.getTime() + SOS_LINK_TTL_MS);
  }
  return null;
}

class TwilioAlertDispatcher implements AlertDispatcher {
  async reconcileSosAlert({ toPhone, liveTrackingUrl }: {
    toPhone: string;
    liveTrackingUrl: string;
  }): Promise<'SENT' | 'FAILED' | 'UNKNOWN'> {
    const { TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: token,
      TWILIO_MESSAGING_SERVICE_SID: service } = env;
    if (!account || !token || !service || !liveTrackingUrl) return 'UNKNOWN';
    // The event-specific link distinguishes this alert from other texts to the same number.
    const url = new URL(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`);
    url.searchParams.set('To', toPhone);
    url.searchParams.set('PageSize', '50');
    const response = await fetch(url, {
      headers: { Authorization: 'Basic ' + Buffer.from(account + ':' + token).toString('base64') },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });
    if (!response.ok) return 'UNKNOWN';
    const data = await response.json() as { messages?: Array<{
      to: string; messaging_service_sid: string; body?: string; status: string; sid?: string;
    }> };
    const matches = data.messages?.filter(m => m.to === toPhone &&
      m.messaging_service_sid === service && m.sid &&
      m.body?.endsWith('Track live location: ' + liveTrackingUrl)) ?? [];
    if (matches.some(m => ['accepted', 'queued', 'sending', 'sent', 'delivered', 'read'].includes(m.status))) {
      return 'SENT';
    }
    // Missing or redacted history is not proof of failure.
    return matches.length === 1 && ['failed', 'undelivered', 'canceled'].includes(matches[0]!.status)
      ? 'FAILED' : 'UNKNOWN';
  }

  private async sendSms(toPhone: string, body: string): Promise<AlertDeliveryResult> {
    if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_MESSAGING_SERVICE_SID) {
      throw new Error('SMS_PROVIDER_NOT_CONFIGURED');
    }
    const url = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`;
    const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: toPhone,
        Body: body,
        MessagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      let providerErrorCode: number | undefined;
      if (text) {
        try {
          const parsed = JSON.parse(text) as { code?: number };
          providerErrorCode = parsed.code;
        } catch {
          // Ignore non-JSON error body
        }
      }
      logger.error(
        {
          status: response.status,
          providerErrorCode,
          providerRequestId: response.headers.get('twilio-request-id') ?? undefined,
        },
        'Twilio SOS SMS delivery failed'
      );
      throw new Error(`TWILIO_SMS_FAILED_${response.status}`);
    }
    const rawPayload = await response.json().catch(() => null);
    const sid =
      rawPayload &&
      typeof rawPayload === 'object' &&
      typeof (rawPayload as { sid?: unknown }).sid === 'string'
        ? (rawPayload as { sid: string }).sid.trim()
        : '';
    if (!sid) {
      logger.error(
        {
          status: response.status,
          providerRequestId: response.headers.get('twilio-request-id') ?? undefined,
        },
        'Twilio SOS SMS returned unreadable or missing message SID'
      );
      throw new Error('TWILIO_SMS_UNCONFIRMED_ACK');
    }
    return {
      providerMessageId: sid,
      ackAt: new Date().toISOString(),
    };
  }

  async sendSosAlert(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    liveTrackingUrl: string;
  }): Promise<AlertDeliveryResult> {
    const body = `PurpleFlag SOS ALERT: ${params.userName} triggered an emergency alert. Track live location: ${params.liveTrackingUrl}`;
    return this.sendSms(params.toPhone, body);
  }

  async sendSosCancelled(params: {
    toPhone: string;
    contactName: string;
    userName: string;
  }): Promise<AlertDeliveryResult> {
    const body = `PurpleFlag Safety Update: ${params.userName} cancelled their SOS alert and marked themselves safe.`;
    return this.sendSms(params.toPhone, body);
  }

  async sendSafeHomeNotification(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    meetupId: string;
  }): Promise<AlertDeliveryResult> {
    const body = `PurpleFlag Safety Update: ${params.userName} confirmed they arrived home safely.`;
    return this.sendSms(params.toPhone, body);
  }

  async sendTrustedContactOptIn(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    confirmUrl: string;
  }): Promise<AlertDeliveryResult> {
    const body = `PurpleFlag Safety: ${params.userName} added you (${params.contactName}) as a trusted contact. Confirm opt-in to receive safety alerts: ${params.confirmUrl}`;
    return this.sendSms(params.toPhone, body);
  }

  async sendDatePlanShare(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    spotName: string;
    scheduledTime: string;
    shareUrl: string;
  }): Promise<AlertDeliveryResult> {
    const body = `PurpleFlag Safety Plan: ${params.userName} shared their date at ${params.spotName} (${params.scheduledTime}). View link: ${params.shareUrl}`;
    return this.sendSms(params.toPhone, body);
  }
}

function createDefaultAlertDispatcher(): AlertDispatcher {
  if (env.hasSms) {
    return new TwilioAlertDispatcher();
  }
  return new DevLogAlertDispatcher();
}

export let alertDispatcher: AlertDispatcher = createDefaultAlertDispatcher();

export function isDevLogAlertDispatcher(): boolean {
  return alertDispatcher instanceof DevLogAlertDispatcher;
}

export function setAlertDispatcherForTests(dispatcher: AlertDispatcher): void {
  alertDispatcher = dispatcher;
}

export function resetAlertDispatcherForTests(): void {
  alertDispatcher = createDefaultAlertDispatcher();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function dispatchSosAlertsToConfirmedContacts(params: {
  sosEventId: string;
  newlyCreated?: boolean;
  userId: string;
  userName: string;
  liveTrackingUrl: string;
  existingRecipients?: SosDispatchedRecipient[];
}) {
  const { sosEventId, userId, userName, liveTrackingUrl, existingRecipients = [] } = params;
  const lock = await sosRepository.claimDispatchLock(sosEventId);
  if (!lock.claimed || !lock.claimToken) {
    const latest = await sosRepository.findById(sosEventId);
    if (latest && latest.status !== 'ACTIVE') {
      throw new BadRequestError('SOS is no longer active.', 'SOS_INACTIVE');
    }
    const currentRecipients = latest?.dispatchedRecipients ?? existingRecipients;
    const sent = currentRecipients.filter((r) => r.status === 'SENT');
    const failed = currentRecipients.filter((r) => r.status !== 'SENT');
    return {
      sosEvent: latest,
      alertDispatched: sent.length > 0 || latest?.deliveryStatus === 'DEV_LOGGED',
      deliveryStatus: latest?.deliveryStatus ?? 'PENDING',
      ackAt: latest?.ackAt ? latest.ackAt.toISOString() : null,
      dispatchedCount: sent.length,
      failedCount: failed.length,
      trustedContactsCount: currentRecipients.length,
      succeededContacts: sent,
      failedContacts: failed,
    };
  }

  try {
    let receiptsUnavailable = false;
    const [freshEvent, durableReceipts, trustedContacts] = await Promise.all([
      sosRepository.findById(sosEventId),
      sosRepository.findRecipientReceipts(sosEventId).catch((err) => {
        receiptsUnavailable = true;
        logger.warn(
          { ...summarizeErrorForLog(err), sosEventId, userId },
          'Failed to read durable SOS recipient receipts; treating unconfirmed recipients as uncertain'
        );
        return new Map<string, SosDispatchedRecipient>();
      }),
      safetyRepository.listTrustedContacts(userId),
    ]);
    const authoritativeExisting = freshEvent?.dispatchedRecipients ?? existingRecipients;
    // Only the creator can establish that there is no earlier dispatch to reconcile.
    // Re-read under the claim because another request may have won the lock first.
    const firstDispatch = params.newlyCreated === true && freshEvent?.status === 'ACTIVE' &&
      authoritativeExisting.length === 0 && !freshEvent.ackAt;
  let confirmedContacts: Array<{
    id: string;
    name: string;
    phoneE164: string;
    source: 'EMERGENCY_CONTACT' | 'TRUSTED_CONTACT';
  }> = trustedContacts
    .filter((c) => c.consentStatus === 'CONFIRMED')
    .map((c) => ({
      id: c.id,
      name: c.name,
      phoneE164: c.phoneE164,
      source: 'TRUSTED_CONTACT',
    }));

  if (confirmedContacts.length === 0 && trustedContacts.length === 0) {
    const migrated = await hasCompletedLegacyContactMigration(userId);
    if (!migrated) {
      const legacy = await emergencyContactRepository.findByUserId(userId);
      if (legacy && legacy.consentConfirmed === true) {
        confirmedContacts = [
          {
            id: legacy.id,
            name: legacy.name,
            phoneE164: legacy.phone,
            source: 'EMERGENCY_CONTACT' as const,
          },
        ];
      }
    }
  }

  const alreadySentByKey = new Map<string, SosDispatchedRecipient>();
  const priorPendingKeys = new Set<string>();
  for (const r of authoritativeExisting) {
    if (r.status === 'SENT') {
      alreadySentByKey.set(r.contactId ?? r.phoneE164, r);
    } else if (r.status === 'PENDING') {
      if (r.contactId) priorPendingKeys.add(r.contactId);
      priorPendingKeys.add(r.phoneE164);
    }
  }
  for (const [k, r] of durableReceipts.entries()) {
    if (r.status === 'SENT' && !alreadySentByKey.has(k)) {
      alreadySentByKey.set(k, r);
    } else if (r.status === 'PENDING') {
      priorPendingKeys.add(k);
      if (r.contactId) priorPendingKeys.add(r.contactId);
      priorPendingKeys.add(r.phoneE164);
    }
  }

  const pendingToDispatch = confirmedContacts.filter(
    (c) => !alreadySentByKey.has(c.id) && !alreadySentByKey.has(c.phoneE164)
  );

  let deliveryStatus: SosDeliveryStatus =
    confirmedContacts.length === 0 ? 'NO_CONTACTS' : 'PENDING';
  const updatedRecipients: SosDispatchedRecipient[] = [...alreadySentByKey.values()];
  let latestAckAt: Date | undefined = updatedRecipients
    .map((r) => r.ackAt)
    .find((d): d is Date => d instanceof Date);

  if (confirmedContacts.length > 0) {
    if (env.isProduction && isDevLogAlertDispatcher()) {
      logger.error(
        { userId, sosEventId, trustedContactsCount: confirmedContacts.length },
        'SOS alert provider not configured in production; cannot claim SENT'
      );
      deliveryStatus = 'PROVIDER_UNCONFIGURED';
      for (const c of pendingToDispatch) {
        updatedRecipients.push({
          contactId: c.id,
          name: c.name,
          phoneE164: c.phoneE164,
          source: c.source,
          status: 'FAILED',
          errorCode: 'PROVIDER_UNCONFIGURED',
        });
      }
    } else if (pendingToDispatch.length > 0) {
      const dispatchCacheKey = (c: { id: string; phoneE164: string }) =>
        `sos:dispatch:${sosEventId}:${c.id || c.phoneE164}`;

      const actuallyPending: typeof pendingToDispatch = [];
      for (const c of pendingToDispatch) {
        const recipientKey = c.id || c.phoneE164;
        const idempotencyKey = `${sosEventId}:${recipientKey}`;
        const cachedSent = await cache
          .get<SosDispatchedRecipient & { ackAt?: string | Date }>(dispatchCacheKey(c))
          .catch(() => null);
        if (cachedSent && cachedSent.status === 'SENT') {
          const parsedAck =
            typeof cachedSent.ackAt === 'string'
              ? new Date(cachedSent.ackAt)
              : cachedSent.ackAt instanceof Date
                ? cachedSent.ackAt
                : undefined;
          updatedRecipients.push({
            ...cachedSent,
            ...(parsedAck && Number.isFinite(parsedAck.getTime()) ? { ackAt: parsedAck } : {}),
          });
          if (parsedAck && (!latestAckAt || parsedAck > latestAckAt)) {
            latestAckAt = parsedAck;
          }
          continue;
        }

        const hasPriorPendingAttempt =
          priorPendingKeys.has(c.id) || priorPendingKeys.has(c.phoneE164);
        if (receiptsUnavailable && !firstDispatch && !hasPriorPendingAttempt) {
          // No provider call was attempted on this pass. Do not manufacture an
          // ambiguous PENDING attempt that blocks retry when storage recovers.
          updatedRecipients.push({
            contactId: c.id, name: c.name, phoneE164: c.phoneE164, source: c.source,
            status: 'FAILED', errorCode: 'RECEIPT_STORAGE_UNAVAILABLE',
          });
          continue;
        }
        if (hasPriorPendingAttempt) {
          let reconciled: 'SENT' | 'FAILED' | 'UNKNOWN' = 'UNKNOWN';
          if (typeof alertDispatcher.reconcileSosAlert === 'function') {
            reconciled = await alertDispatcher
              .reconcileSosAlert({
                liveTrackingUrl,
                sosEventId,
                recipientKey,
                toPhone: c.phoneE164,
                idempotencyKey,
              })
              .catch(() => 'UNKNOWN' as const);
          }

          if (reconciled === 'SENT') {
            const ackDate = new Date();
            const sentReceipt: SosDispatchedRecipient = {
              contactId: c.id,
              name: c.name,
              phoneE164: c.phoneE164,
              source: c.source,
              status: 'SENT',
              ackAt: ackDate,
            };
            await Promise.allSettled([
              sosRepository.upsertRecipientReceipt(sosEventId, recipientKey, sentReceipt),
              cache.set(
                dispatchCacheKey(c),
                { ...sentReceipt, ackAt: ackDate.toISOString() },
                3600
              ),
            ]);
            updatedRecipients.push(sentReceipt);
            if (!latestAckAt || ackDate > latestAckAt) {
              latestAckAt = ackDate;
            }
          } else if (reconciled === 'FAILED') {
            actuallyPending.push(c);
          } else {
            logger.warn(
              { userId, contactId: c.id, sosEventId, receiptsUnavailable, hasPriorPendingAttempt },
              'Skipping SOS resend because prior delivery status is uncertain'
            );
            updatedRecipients.push({
              contactId: c.id,
              name: c.name,
              phoneE164: c.phoneE164,
              source: c.source,
              status: 'PENDING',
              errorCode: receiptsUnavailable ? 'RECEIPT_STORAGE_UNAVAILABLE' : 'DELIVERY_UNCERTAIN',
            });
          }
          continue;
        }

        actuallyPending.push(c);
      }

      if (actuallyPending.length > 0) {
        const registered = await sosRepository
          .setDispatchedRecipients(
            sosEventId,
            [
              ...updatedRecipients,
              ...actuallyPending.map((c) => ({
                contactId: c.id,
                name: c.name,
                phoneE164: c.phoneE164,
                source: c.source,
                status: 'PENDING' as const,
              })),
            ],
            undefined,
            undefined,
            lock.claimToken
          )
          .catch(() => null);
        if (!registered) {
          const current = await sosRepository.findById(sosEventId).catch(() => null);
          if (current && current.status !== 'ACTIVE') {
            throw new BadRequestError('SOS is no longer active.', 'SOS_INACTIVE');
          }
          throw new ServiceUnavailableError('SOS delivery could not be registered. Retry or call emergency services.', 'SOS_REGISTRATION_FAILED');
        }

      const renewTimer = setInterval(() => {
        void sosRepository.renewDispatchLock(sosEventId, lock.claimToken!).catch(() => undefined);
      }, 10_000);
      (renewTimer as { unref?: () => void }).unref?.();
      try {
        const results = await Promise.allSettled(
          actuallyPending.map(async (c) => {
            const recipientKey = c.id || c.phoneE164;
            // Cancellation revokes this token atomically. Do not submit a stale batch.
            if (!(await sosRepository.renewDispatchLock(sosEventId, lock.claimToken!))) {
              throw new BadRequestError('SOS dispatch is no longer active.', 'SOS_INACTIVE');
            }
            const res = await alertDispatcher.sendSosAlert({
              toPhone: c.phoneE164,
              contactName: c.name,
              userName,
              liveTrackingUrl,
              idempotencyKey: `${sosEventId}:${recipientKey}`,
            });
            const isTwilio = alertDispatcher instanceof TwilioAlertDispatcher;
            const isVoidDevOrStub = !isTwilio && res === undefined;
            const ackMs =
              typeof res?.ackAt === 'string' ? Date.parse(res.ackAt) : Number.NaN;
            const hasValidAck = isVoidDevOrStub || Number.isFinite(ackMs);
            const hasMessageId =
              typeof res?.providerMessageId === 'string' &&
              res.providerMessageId.trim().length > 0;
            const requiresMessageId =
              isTwilio || (res !== undefined && !(alertDispatcher instanceof DevLogAlertDispatcher));
            if (hasValidAck && (!requiresMessageId || hasMessageId)) {
              const ackDate = Number.isFinite(ackMs) ? new Date(ackMs) : new Date();
              const sentReceipt: SosDispatchedRecipient = {
                contactId: c.id,
                name: c.name,
                phoneE164: c.phoneE164,
                source: c.source,
                status: 'SENT',
                ...(res?.providerMessageId ? { providerMessageId: res.providerMessageId } : {}),
                ackAt: ackDate,
              };
              await Promise.allSettled([
                sosRepository.upsertRecipientReceipt(sosEventId, c.id || c.phoneE164, sentReceipt),
                cache.set(
                  dispatchCacheKey(c),
                  {
                    ...sentReceipt,
                    ackAt: ackDate.toISOString(),
                  },
                  3600
                ),
              ]);
            }
            return { contact: c, res };
          })
        );
        for (let i = 0; i < actuallyPending.length; i += 1) {
        const r = results[i]!;
        const c = actuallyPending[i]!;
        if (r.status === 'fulfilled') {
          const res = r.value.res;
          const isTwilio = alertDispatcher instanceof TwilioAlertDispatcher;
          const isVoidDevOrStub = !isTwilio && res === undefined;
          const ackMs =
            typeof res?.ackAt === 'string' ? Date.parse(res.ackAt) : Number.NaN;
          const hasValidAck = isVoidDevOrStub || Number.isFinite(ackMs);
          const hasMessageId =
            typeof res?.providerMessageId === 'string' &&
            res.providerMessageId.trim().length > 0;
          const requiresMessageId =
            isTwilio || (res !== undefined && !(alertDispatcher instanceof DevLogAlertDispatcher));
          if (!hasValidAck || (requiresMessageId && !hasMessageId)) {
            logger.error(
              { userId, contactId: c.id, sosEventId },
              'SOS alert provider returned unconfirmed acknowledgement'
            );
            updatedRecipients.push({
              contactId: c.id,
              name: c.name,
              phoneE164: c.phoneE164,
              source: c.source,
              status: 'FAILED',
              errorCode: 'PROVIDER_UNCONFIRMED_ACK',
            });
          } else {
            const ackDate = Number.isFinite(ackMs) ? new Date(ackMs) : new Date();
            latestAckAt = ackDate;
            updatedRecipients.push({
              contactId: c.id,
              name: c.name,
              phoneE164: c.phoneE164,
              source: c.source,
              status: 'SENT',
              ...(hasMessageId
                ? { providerMessageId: res!.providerMessageId!.trim() }
                : {}),
              ackAt: ackDate,
            });
          }
        } else {
          logger.error(
            { ...summarizeErrorForLog(r.reason), userId, contactId: c.id, sosEventId },
            'SOS alert provider dispatch failed'
          );
          const uncertain = alertDispatcher instanceof TwilioAlertDispatcher &&
            !(r.reason instanceof Error && /^TWILIO_SMS_FAILED_4\d\d$/.test(r.reason.message));
          updatedRecipients.push({
            contactId: c.id,
            name: c.name,
            phoneE164: c.phoneE164,
            source: c.source,
            status: uncertain ? 'PENDING' : 'FAILED',
            errorCode: uncertain ? 'DELIVERY_UNCERTAIN' : 'PROVIDER_FAILED',
          });
        }
      }
      } finally {
        clearInterval(renewTimer);
      }
      }
    }

    const sentCount = updatedRecipients.filter((r) => r.status === 'SENT').length;
    const failedCount = updatedRecipients.filter((r) => r.status === 'FAILED').length;
    const pendingCount = updatedRecipients.filter((r) => r.status === 'PENDING').length;
    if (deliveryStatus !== 'PROVIDER_UNCONFIGURED') {
      if (sentCount > 0 && (failedCount > 0 || pendingCount > 0)) {
        deliveryStatus = 'PARTIAL';
      } else if (sentCount > 0) {
        deliveryStatus = isDevLogAlertDispatcher() ? 'DEV_LOGGED' : 'SENT';
      } else if (pendingCount > 0) {
        deliveryStatus = 'PENDING';
      } else {
        deliveryStatus = 'PROVIDER_FAILED';
      }
    }
  }

  const updatedEvent = await sosRepository.setDispatchedRecipients(
    sosEventId,
    updatedRecipients,
    deliveryStatus,
    latestAckAt,
    lock.claimToken
  );

  if (!updatedEvent) {
    // Lock ownership was lost to a newer dispatcher; return the authoritative newer state.
    const latest = await sosRepository.findById(sosEventId);
    if (latest && latest.status !== 'ACTIVE') {
      throw new BadRequestError('SOS is no longer active.', 'SOS_INACTIVE');
    }
    const currentRecipients = latest?.dispatchedRecipients ?? updatedRecipients;
    const sent = currentRecipients.filter((r) => r.status === 'SENT');
    const failed = currentRecipients.filter((r) => r.status !== 'SENT');
    return {
      sosEvent: latest,
      alertDispatched: sent.length > 0 || latest?.deliveryStatus === 'DEV_LOGGED',
      deliveryStatus: latest?.deliveryStatus ?? deliveryStatus,
      ackAt: latest?.ackAt ? latest.ackAt.toISOString() : null,
      dispatchedCount: sent.length,
      failedCount: failed.length,
      trustedContactsCount: currentRecipients.length,
      succeededContacts: sent,
      failedContacts: failed,
    };
  }

  const sentRecipients = updatedRecipients.filter((r) => r.status === 'SENT');
  const failedRecipients = updatedRecipients.filter((r) => r.status === 'FAILED');
  const alertDispatched = sentRecipients.length > 0;

  return {
    sosEvent: updatedEvent,
    alertDispatched,
    deliveryStatus,
    ackAt: latestAckAt?.toISOString() ?? null,
    dispatchedCount: sentRecipients.length,
    failedCount: failedRecipients.length,
    trustedContactsCount: confirmedContacts.length,
    succeededContacts: sentRecipients,
    failedContacts: failedRecipients,
  };
  } finally {
    await sosRepository.releaseDispatchLock(sosEventId, lock.claimToken).catch(() => undefined);
  }
}

export const sosService = {
  async trigger(userId: string, input: TriggerSosInput) {
    throwIfRequestAborted();
    const [user, meetup] = await Promise.all([
      userRepository.findById(userId),
      input.meetupId
        ? meetupsRepository.findById(input.meetupId)
        : Promise.resolve(null),
    ]);

    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    let partnerUserId: string | undefined;
    if (meetup && meetup.users.includes(userId)) {
      partnerUserId =
        meetup.users[0] === userId ? meetup.users[1] : meetup.users[0];
    }

    const trackingToken = randomBytes(24).toString('hex');
    const hasCoords = input.lat !== undefined && input.lng !== undefined;
    const { event, created } = await sosRepository.createEvent({
      userId,
      ...(input.clientOperationId ? { clientOperationId: input.clientOperationId } : {}),
      source: 'DATE_MODE',
      ...(meetup ? { meetupId: meetup.id } : {}),
      ...(partnerUserId ? { partnerUserId } : {}),
      trackingToken,
      ...(input.lat !== undefined ? { lat: input.lat } : {}),
      ...(input.lng !== undefined ? { lng: input.lng } : {}),
      ...(input.locationUnavailable || !hasCoords ? { locationUnavailable: true } : {}),
      expiresAt: new Date(Date.now() + SOS_LINK_TTL_MS),
    });

    const baseUrl = env.SOS_TRACKING_BASE_URL.replace(/\/+$/, '');
    if (event.status !== 'ACTIVE') {
      throw new BadRequestError('SOS is no longer active.', 'SOS_INACTIVE');
    }
    const liveTrackingUrl = `${baseUrl}/sos/live/${event.trackingToken}`;

    const needsDispatch =
      created ||
      (event.status === 'ACTIVE' &&
        (event.deliveryStatus === 'PENDING' ||
          event.deliveryStatus === 'PARTIAL' ||
          event.deliveryStatus === 'PROVIDER_FAILED' ||
          event.deliveryStatus === 'PROVIDER_UNCONFIGURED'));

    if (!needsDispatch) {
      const existingRecipients = event.dispatchedRecipients ?? [];
      const sentCount = existingRecipients.filter((r) => r.status === 'SENT').length;
      const failedList = existingRecipients.filter((r) => r.status === 'FAILED');
      return {
        sosEvent: event,
        liveTrackingUrl,
        alertDispatched: sentCount > 0 || event.deliveryStatus === 'DEV_LOGGED',
        deliveryStatus: event.deliveryStatus ?? 'SENT',
        ackAt: event.ackAt ? event.ackAt.toISOString() : null,
        dispatchedCount: sentCount,
        failedCount: failedList.length,
        trustedContactsCount: existingRecipients.length,
        failedRecipients: failedList.map((c) => ({
          id: c.contactId ?? '',
          name: c.name,
          phone: c.phoneE164,
        })),
        emergencyNumber: resolveEmergencyNumber(
          undefined,
          event.latestLat != null && event.latestLng != null
            ? { lat: event.latestLat, lng: event.latestLng }
            : null
        ),
      };
    }

    const dispatchResult = await dispatchSosAlertsToConfirmedContacts({
      sosEventId: event.id,
      newlyCreated: created,
      userId,
      userName: user.displayName ?? 'Your contact',
      liveTrackingUrl,
      existingRecipients: event.dispatchedRecipients ?? [],
    });

    return {
      sosEvent: dispatchResult.sosEvent ?? event,
      liveTrackingUrl,
      alertDispatched: dispatchResult.alertDispatched,
      deliveryStatus: dispatchResult.deliveryStatus,
      ackAt: dispatchResult.ackAt,
      dispatchedCount: dispatchResult.dispatchedCount,
      failedCount: dispatchResult.failedCount,
      trustedContactsCount: dispatchResult.trustedContactsCount,
      failedRecipients: dispatchResult.failedContacts.map((c) => ({
        id: c.contactId ?? '',
        name: c.name,
        phone: c.phoneE164,
      })),
      emergencyNumber: resolveEmergencyNumber(
        undefined,
        input.lat != null && input.lng != null ? { lat: input.lat, lng: input.lng } : null
      ),
    };
  },

  async retry(userId: string, sosId: string) {
    const existing = await sosRepository.findById(sosId);
    if (!existing) {
      throw new NotFoundError('SOS event not found', 'SOS_NOT_FOUND');
    }
    if (existing.userId !== userId) {
      throw new ForbiddenError('Not authorized for this SOS event', 'FORBIDDEN');
    }
    if (existing.status !== 'ACTIVE') {
      throw new BadRequestError('Cannot retry an inactive SOS event', 'SOS_INACTIVE');
    }
    const effectiveExpiresAt = resolveEffectiveSosExpiresAt(existing);
    if (!effectiveExpiresAt || effectiveExpiresAt.getTime() <= Date.now()) {
      throw new BadRequestError('SOS tracking link has expired', 'SOS_INACTIVE');
    }

    const user = await userRepository.findById(userId);
    const baseUrl = env.SOS_TRACKING_BASE_URL.replace(/\/+$/, '');
    const liveTrackingUrl = `${baseUrl}/sos/live/${existing.trackingToken}`;

    const dispatchResult = await dispatchSosAlertsToConfirmedContacts({
      sosEventId: existing.id,
      userId,
      userName: user?.displayName ?? 'Your contact',
      liveTrackingUrl,
      existingRecipients: existing.dispatchedRecipients ?? [],
    });

    return {
      sosEvent: dispatchResult.sosEvent ?? existing,
      liveTrackingUrl,
      alertDispatched: dispatchResult.alertDispatched,
      deliveryStatus: dispatchResult.deliveryStatus,
      ackAt: dispatchResult.ackAt,
      dispatchedCount: dispatchResult.dispatchedCount,
      failedCount: dispatchResult.failedCount,
      trustedContactsCount: dispatchResult.trustedContactsCount,
      failedRecipients: dispatchResult.failedContacts.map((c) => ({
        id: c.contactId ?? '',
        name: c.name,
        phone: c.phoneE164,
      })),
      emergencyNumber: resolveEmergencyNumber(
        undefined,
        existing.latestLat != null && existing.latestLng != null
          ? { lat: existing.latestLat, lng: existing.latestLng }
          : null
      ),
    };
  },

  async updateLocation(
    sosId: string,
    userId: string,
    input: UpdateSosLocationInput
  ) {
    const existing = await sosRepository.findById(sosId);
    if (!existing) {
      throw new NotFoundError('SOS event not found', 'SOS_NOT_FOUND');
    }
    if (existing.userId !== userId) {
      throw new ForbiddenError('Not authorized for this SOS event', 'FORBIDDEN');
    }
    if (existing.status !== 'ACTIVE') {
      throw new BadRequestError(
        'Cannot update location on an inactive SOS event',
        'SOS_INACTIVE'
      );
    }
    const effectiveExpiresAt = resolveEffectiveSosExpiresAt(existing);
    if (!effectiveExpiresAt || effectiveExpiresAt.getTime() <= Date.now()) {
      throw new BadRequestError(
        'SOS tracking link has expired',
        'SOS_INACTIVE'
      );
    }

    const updated = await sosRepository.appendLocation(
      sosId,
      input.lat,
      input.lng
    );
    return { sosEvent: updated };
  },

  async getActiveForUser(
    userId: string,
    source?: 'DATE_MODE' | 'SAFETY_CENTER'
  ) {
    const [active, user] = await Promise.all([
      sosRepository.findActiveByUserId(userId, source),
      userRepository.findById(userId).catch(() => null),
    ]);
    const valid = active.filter((e) => {
      const exp = resolveEffectiveSosExpiresAt(e);
      return Boolean(exp && exp.getTime() > Date.now());
    });
    const baseUrl = env.SOS_TRACKING_BASE_URL.replace(/\/+$/, '');
    return {
      activeSos: valid.map((e) => {
        const emergencyNumber = resolveEmergencyNumber(
          undefined,
          e.latestLat != null && e.latestLng != null ? { lat: e.latestLat, lng: e.latestLng } : null
        );
        const recipients = Array.isArray(e.dispatchedRecipients) ? e.dispatchedRecipients : [];
        const dispatchedCount = recipients.filter((r) => r.status !== 'FAILED' && r.status !== 'PENDING').length;
        const failedCount = recipients.filter((r) => r.status === 'FAILED').length;
        const deliveryStatus =
          e.deliveryStatus ??
          (recipients.length === 0
            ? 'NO_CONTACTS'
            : failedCount > 0 && dispatchedCount > 0
              ? 'PARTIAL'
              : failedCount > 0
                ? 'PROVIDER_FAILED'
                : 'SENT');
        const failedRecipients = recipients
          .filter((r) => r.status === 'FAILED' || r.status === 'PENDING')
          .map((r) => ({
            id: r.contactId ?? '',
            name: r.name,
            phone: r.phoneE164,
          }));
        return {
          id: e.id,
          meetupId: e.meetupId ?? null,
          source: e.source ?? 'DATE_MODE',
          status: e.status,
          locationUnavailable: Boolean(e.locationUnavailable),
          deliveryStatus,
          ackAt: e.ackAt ? e.ackAt.toISOString() : null,
          dispatchedCount,
          failedCount,
          failedRecipients,
          liveTrackingUrl: `${baseUrl}/sos/live/${e.trackingToken}`,
          emergencyNumber,
          expiresAt: e.expiresAt?.toISOString() ?? null,
          createdAt: e.createdAt.toISOString(),
        };
      }),
    };
  },

  async cancel(userId: string, input: CancelSosInput) {
    if (input.sosId) {
      const target = await sosRepository.findById(input.sosId);
      if (target && target.userId !== userId) {
        throw new ForbiddenError('Not authorized to cancel this SOS event', 'FORBIDDEN');
      }
    }

    const cancelled = await sosRepository.cancelActiveForUser(
      userId,
      input.sosId
    );
    if (cancelled.length === 0) {
      throw new NotFoundError('No active SOS event found', 'SOS_NOT_FOUND');
    }

    const [user, trustedContacts, emergencyContact] = await Promise.all([
      userRepository.findById(userId),
      safetyRepository.listTrustedContacts(userId),
      emergencyContactRepository.findByUserId(userId),
    ]);

    const trustedById = new Map(trustedContacts.map((c) => [c.id, c]));
    let cancellationNotificationsAttempted = 0;
    let cancellationNotificationsSent = 0;
    let cancellationNotificationsFailed = 0;

    for (const evt of cancelled) {
      let recipientsToNotify: Array<{ name: string; phoneE164: string }> = [];
      if (Array.isArray(evt.dispatchedRecipients)) {
        recipientsToNotify = evt.dispatchedRecipients
          .filter((r) => {
            if (r.status === 'FAILED' || r.status === 'PENDING') {
              return false;
            }
            if (r.source === 'TRUSTED_CONTACT' && r.contactId) {
              const current = trustedById.get(r.contactId);
              if (
                current &&
                (current.consentStatus === 'DECLINED' ||
                  current.consentStatus === 'REVOKED')
              ) {
                return false;
              }
            }
            return true;
          })
          .map((r) => ({ name: r.name, phoneE164: r.phoneE164 }));
      } else if (evt.source !== 'SAFETY_CENTER' && emergencyContact) {
        recipientsToNotify = [
          { name: emergencyContact.name, phoneE164: emergencyContact.phone },
        ];
      }

      if (recipientsToNotify.length > 0 && !(env.isProduction && isDevLogAlertDispatcher())) {
        const results = await Promise.allSettled(
          recipientsToNotify.map((r) =>
            alertDispatcher.sendSosCancelled({
              toPhone: r.phoneE164,
              contactName: r.name,
              userName: user?.displayName ?? 'Your contact',
            })
          )
        );
        cancellationNotificationsAttempted += results.length;
        for (const r of results) {
          if (r.status === 'fulfilled') {
            cancellationNotificationsSent += 1;
          } else {
            logger.error(
              { ...summarizeErrorForLog(r.reason), userId, sosEventId: evt.id },
              'SOS cancellation notification provider dispatch failed'
            );
            cancellationNotificationsFailed += 1;
          }
        }
      }
    }

    return {
      cancelledCount: cancelled.length,
      cancellationNotificationsAttempted,
      cancellationNotificationsSent,
      cancellationNotificationsFailed,
      sosEvents: cancelled.map(({ dispatchedRecipients: _omit, ...rest }) => rest),
    };
  },

  async renderLiveTrackingHtml(token: string): Promise<{
    statusCode: number;
    html: string;
  }> {
    const event = await sosRepository.findByToken(token);
    if (!event) {
      return {
        statusCode: 404,
        html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SOS Tracking Not Found</title></head>
<body style="font-family:system-ui,sans-serif;background:#111827;color:#f9fafb;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
  <div style="max-width:440px;text-align:center;">
    <h1 style="color:#f87171;">SOS Link Not Found</h1>
    <p>This live safety tracking link is invalid.</p>
  </div>
</body>
</html>`,
      };
    }

    const effectiveExpiresAt = resolveEffectiveSosExpiresAt(event);
    if (
      event.status !== 'ACTIVE' ||
      !effectiveExpiresAt ||
      effectiveExpiresAt.getTime() <= Date.now()
    ) {
      return {
        statusCode: 410,
        html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SOS Tracking Revoked</title></head>
<body style="font-family:system-ui,sans-serif;background:#111827;color:#f9fafb;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
  <div style="max-width:440px;text-align:center;">
    <h1 style="color:#34d399;">SOS Link Ended</h1>
    <p>This live safety tracking link has been revoked or cancelled.</p>
  </div>
</body>
</html>`,
      };
    }

    const [user, partner] = await Promise.all([
      userRepository.findById(event.userId),
      event.partnerUserId
        ? userRepository.findById(event.partnerUserId)
        : Promise.resolve(null),
    ]);

    const userName = escapeHtml(user?.displayName ?? 'InstaDate User');
    const userPhone = user?.phoneE164 ? escapeHtml(user.phoneE164) : '';
    const hasCoords = event.latestLat != null && event.latestLng != null;
    const emergencyNum = resolveEmergencyNumber(
      undefined,
      hasCoords ? { lat: event.latestLat ?? null, lng: event.latestLng ?? null } : null
    );
    const isActive = event.status === 'ACTIVE';
    const mapsUrl = hasCoords
      ? `https://maps.google.com/?q=${encodeURIComponent(`${event.latestLat},${event.latestLng}`)}`
      : '';
    const deliveryLabel = escapeHtml(event.deliveryStatus ?? 'PENDING');
    const ackLabel = event.ackAt ? escapeHtml(event.ackAt.toISOString()) : null;
    const expiresLabel = escapeHtml(effectiveExpiresAt.toISOString());

    let partnerSection = '';
    if (partner) {
      const partnerName = escapeHtml(partner.displayName ?? 'Date Partner');
      const partnerAge = partner.dateOfBirth
        ? computeAge(partner.dateOfBirth)
        : null;
      const partnerPhoto =
        partner.media?.find((m) => m.slotIndex === 0)?.url ??
        partner.media?.[0]?.url ??
        '';
      const verifiedLabel = partner.isPhotoVerified
        ? 'Photo Verified'
        : 'Unverified';
      partnerSection = `
      <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;padding:16px;margin-top:16px;">
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#6b7280;margin-bottom:10px;">Date Partner Details</div>
        <div style="display:flex;gap:12px;align-items:center;">
          ${partnerPhoto ? `<img src="${escapeHtml(partnerPhoto)}" alt="${partnerName}" style="width:64px;height:64px;border-radius:12px;object-fit:cover;border:1px solid #e5e7eb;" />` : ''}
          <div>
            <div style="font-size:18px;font-weight:700;color:#111827;">${partnerName}${partnerAge !== null ? `, ${partnerAge}` : ''}</div>
            <div style="margin-top:4px;font-size:13px;color:${partner.isPhotoVerified ? '#059669' : '#d97706'};font-weight:600;">${verifiedLabel}</div>
            <div style="margin-top:4px;font-size:12px;color:#6b7280;">Ref ID: <code>${escapeHtml(partner.id)}</code></div>
          </div>
        </div>
      </div>`;
    }

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="refresh" content="30" />
  <title>${isActive ? 'LIVE SOS ALERT' : 'SOS Resolved'} - ${userName}</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f3f4f6;color:#111827;margin:0;padding:16px;">
  <div style="max-width:520px;margin:0 auto;">
    <div style="background:${isActive ? '#dc2626' : '#059669'};color:#ffffff;padding:18px;border-radius:16px;text-align:center;">
      <div style="font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">${isActive ? 'EMERGENCY SOS ACTIVE' : 'SOS CANCELLED / SAFE'}</div>
      <div style="font-size:22px;font-weight:800;margin-top:6px;">${userName}</div>
      <div style="font-size:13px;opacity:0.95;margin-top:4px;">Auto-refreshes every 30 seconds · Last update: ${escapeHtml(event.updatedAt.toISOString())}</div>
      <div style="font-size:12px;opacity:0.9;margin-top:4px;">Delivery status: ${deliveryLabel}${ackLabel ? ` (ACK: ${ackLabel})` : ''} · Link expires: ${expiresLabel}</div>
    </div>

    <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;padding:16px;margin-top:16px;">
      <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#6b7280;">Latest Live Location</div>
      ${hasCoords ? `<div style="font-size:16px;font-weight:600;margin-top:6px;">${event.latestLat!.toFixed(6)}, ${event.latestLng!.toFixed(6)}</div>
      <a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:10px;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:600;font-size:14px;">Open Map Pin</a>` : `<div style="font-size:16px;font-weight:600;margin-top:6px;color:#b45309;">Location unavailable (GPS signal not captured)</div>`}
    </div>

    ${partnerSection}

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:16px;">
      ${userPhone ? `<a href="tel:${userPhone}" style="display:block;text-align:center;background:#111827;color:#ffffff;text-decoration:none;padding:14px;border-radius:12px;font-weight:700;">Call ${userName}</a>` : `<div style="background:#e5e7eb;color:#4b5563;text-align:center;padding:14px;border-radius:12px;font-weight:600;">No Phone Listed</div>`}
      ${emergencyNum ? `<a href="tel:${emergencyNum}" style="display:block;text-align:center;background:#b91c1c;color:#ffffff;text-decoration:none;padding:14px;border-radius:12px;font-weight:700;">Call ${emergencyNum} Emergency</a>` : `<div style="background:#b91c1c;color:#ffffff;text-align:center;padding:14px;border-radius:12px;font-weight:700;">Dial Local Emergency Services</div>`}
    </div>
  </div>
</body>
</html>`;

    return { statusCode: 200, html };
  },
};
