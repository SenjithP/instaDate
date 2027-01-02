import { randomBytes, randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { cache } from '../../config/cache.js';
import { logger, summarizeErrorForLog } from '../../config/logger.js';
import { emergencyContactRepository } from '../emergencyContact/emergencyContact.repository.js';
import { sosRepository } from '../sos/sos.repository.js';
import {
  alertDispatcher,
  dispatchSosAlertsToConfirmedContacts,
  isDevLogAlertDispatcher,
  resolveEmergencyNumber,
  SOS_LINK_TTL_MS,
} from '../sos/sos.service.js';
import { emitToMatch, evictUsersFromMatchRoom } from '../../realtime/socket.js';
import {
  BadRequestError,
  ForbiddenError,
  GoneError,
  NotFoundError,
} from '../../utils/errors.js';
import { getDiscoveryCacheKey } from '../discovery/discovery.service.js';
import { datePlanRepository } from '../dates/datePlan.repository.js';
import { dateModeSessionRepository } from '../dates/dateModeSession.repository.js';
import { pendingOperationRepository } from '../dates/pendingOperation.model.js';
import { interestsRepository } from '../interests/interests.repository.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { meetupsRepository } from '../meetups/meetups.repository.js';
import { getProfileCacheKey } from '../profile/profile.service.js';
import { userRepository } from '../users/user.repository.js';
import { evidenceService } from './evidence.service.js';
import {
  safetyRepository,
  type TrustedContactRecord,
  type BlockRecord,
  type SafetyReportRecord,
  type PublicTrustedContact,
} from './safety.repository.js';

const MAX_TRUSTED_CONTACTS = 3;
const DEFAULT_SHARE_PLAN_EXPIRY_HOURS = 4;

type OptInDeliveryStatus =
  | 'SENT'
  | 'DEV_LOGGED'
  | 'PROVIDER_UNCONFIGURED'
  | 'PROVIDER_FAILED';

async function sendOptInSmsForContact(
  userId: string,
  contact: TrustedContactRecord
): Promise<OptInDeliveryStatus> {
  if (!contact.consentToken) return 'PROVIDER_FAILED';
  if (env.isProduction && isDevLogAlertDispatcher()) {
    logger.error(
      { userId, contactId: contact.id },
      'Opt-in SMS provider not configured in production'
    );
    return 'PROVIDER_UNCONFIGURED';
  }
  const user = await userRepository.findById(userId);
  const baseUrl = env.SOS_TRACKING_BASE_URL.replace(/\/+$/, '');
  const confirmUrl = `${baseUrl}/api/v1/safety/trusted-contacts/confirm/${contact.consentToken}`;
  try {
    await alertDispatcher.sendTrustedContactOptIn?.({
      toPhone: contact.phoneE164,
      contactName: contact.name,
      userName: user?.displayName ?? 'Your InstaDate contact',
      confirmUrl,
    });
    return isDevLogAlertDispatcher() ? 'DEV_LOGGED' : 'SENT';
  } catch (err) {
    logger.error(
      { ...summarizeErrorForLog(err), userId, contactId: contact.id },
      'Trusted contact opt-in SMS delivery failed'
    );
    return 'PROVIDER_FAILED';
  }
}

function serializePublicContact(c: TrustedContactRecord): PublicTrustedContact {
  return {
    id: c.id,
    name: c.name,
    phone: c.phoneE164,
    ...(c.relation ? { relation: c.relation } : {}),
    consentConfirmed: c.consentStatus === 'CONFIRMED',
    ...(c.confirmedAt ? { confirmedAt: c.confirmedAt } : {}),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

const migratedLegacyContactUserIds = new Set<string>();

export async function hasCompletedLegacyContactMigration(userId: string): Promise<boolean> {
  if (migratedLegacyContactUserIds.has(userId)) return true;
  const user = await userRepository.findById(userId).catch(() => null);
  if (user?.legacyEmergencyContactMigratedAt) {
    migratedLegacyContactUserIds.add(userId);
    return true;
  }
  return false;
}

async function markLegacyContactMigrationComplete(userId: string): Promise<void> {
  await userRepository.updateById(userId, {
    legacyEmergencyContactMigratedAt: new Date(),
  });
  migratedLegacyContactUserIds.add(userId);
}

async function reconcileAndConfirmMigratedContacts(
  userId: string,
  contacts: TrustedContactRecord[]
): Promise<TrustedContactRecord[]> {
  const legacy = await emergencyContactRepository.findByUserId(userId);
  if (legacy?.consentConfirmed) {
    const pendingMatch = contacts.find(
      (c) => c.phoneE164 === legacy.phone && c.consentStatus === 'PENDING'
    );
    if (pendingMatch) {
      const confirmed = await safetyRepository.updateTrustedContactConsentById(
        userId,
        pendingMatch.id,
        'CONFIRMED'
      );
      if (confirmed) {
        await markLegacyContactMigrationComplete(userId);
        return contacts.map((c) => (c.id === confirmed.id ? confirmed : c));
      }
    }
  }
  await markLegacyContactMigrationComplete(userId);
  return contacts;
}

export async function ensureLegacyEmergencyContactMigrated(
  userId: string
): Promise<TrustedContactRecord[]> {
  const existing = await safetyRepository.listTrustedContacts(userId);
  if (await hasCompletedLegacyContactMigration(userId)) {
    return existing;
  }

  if (existing.length > 0) {
    return reconcileAndConfirmMigratedContacts(userId, existing);
  }

  const legacy = await emergencyContactRepository.findByUserId(userId);
  if (!legacy) {
    await markLegacyContactMigrationComplete(userId);
    return [];
  }

  let created: TrustedContactRecord;
  try {
    created = await safetyRepository.addTrustedContact({
      userId,
      name: legacy.name,
      phoneE164: legacy.phone,
      ...(legacy.relation ? { relation: legacy.relation } : {}),
    });
  } catch (err) {
    const afterRace = await safetyRepository.listTrustedContacts(userId);
    if (afterRace.length > 0) {
      return reconcileAndConfirmMigratedContacts(userId, afterRace);
    }
    throw err;
  }

  let finalRecord = created;
  if (legacy.consentConfirmed) {
    const confirmed = await safetyRepository.updateTrustedContactConsentById(
      userId,
      created.id,
      'CONFIRMED'
    );
    if (confirmed) {
      finalRecord = confirmed;
    }
  }
  await markLegacyContactMigrationComplete(userId);
  return [finalRecord];
}

export function getShareDateCacheKey(shareId: string): string {
  return `safety:share:${shareId}`;
}

async function executeBlockSideEffects(
  actorUserId: string,
  targetUserId: string
): Promise<void> {
  const [userMatches] = await Promise.all([
    matchesRepository.findForUser(actorUserId),
    interestsRepository.terminatePendingInterestsBetween(actorUserId, targetUserId),
    cache.del(getDiscoveryCacheKey(actorUserId)),
    cache.del(getDiscoveryCacheKey(targetUserId)),
    cache.del(getProfileCacheKey(actorUserId)),
    cache.del(getProfileCacheKey(targetUserId)),
  ]);

  for (const m of userMatches) {
    if (
      m.users.includes(targetUserId) &&
      m.status !== 'EXPIRED' &&
      m.status !== 'UNMATCHED'
    ) {
      await matchesRepository.unmatch(m.id, actorUserId);
      await pendingOperationRepository.markReconciledByMatchId(m.id);
      await meetupsRepository.cancelByMatchId(m.id);
      await dateModeSessionRepository.endActiveByMatchId(m.id, actorUserId);
      const { gamesService } = await import('../games/games.service.js');
      await gamesService.handleMatchTerminated(m.id, 'USER_BLOCKED');
      const { questsService } = await import('../quests/quests.service.js');
      await questsService.terminateHuntsForUsers(
        actorUserId,
        targetUserId,
        'USER_BLOCKED'
      );
      emitToMatch(m.id, 'location_share_stopped', {
        matchId: m.id,
        stoppedBy: actorUserId,
      });
      emitToMatch(m.id, 'match_unmatched', {
        matchId: m.id,
        unmatchedBy: actorUserId,
      });
      evictUsersFromMatchRoom([actorUserId, targetUserId], m.id);
    }
  }
}

export const safetyService = {
  async listTrustedContacts(userId: string) {
    const contacts = await ensureLegacyEmergencyContactMigrated(userId);
    // Explicit field serialization - whitelist only public fields (never consentToken)
    const sanitizedContacts: PublicTrustedContact[] = contacts.map(serializePublicContact);
    return { contacts: sanitizedContacts };
  },

  async addTrustedContact(
    userId: string,
    input: { name: string; phone: string; relation: string }
  ) {
    const existing = await safetyRepository.listTrustedContacts(userId);
    if (existing.length >= MAX_TRUSTED_CONTACTS) {
      throw new BadRequestError(
        `You can add up to ${MAX_TRUSTED_CONTACTS} trusted contacts`,
        'MAX_TRUSTED_CONTACTS_REACHED'
      );
    }

    const phoneE164 = input.phone.trim();
    const contact = await safetyRepository.addTrustedContact({
      userId,
      name: input.name,
      phoneE164,
      relation: input.relation,
    });
    const optInDeliveryStatus = await sendOptInSmsForContact(userId, contact);
    const publicContact = serializePublicContact(contact);
    return {
      contact: publicContact,
      optInDeliveryStatus,
      ...(env.isProduction ? {} : { consentToken: contact.consentToken }),
    };
  },

  async updateTrustedContact(
    userId: string,
    contactId: string,
    input: { name?: string; phone?: string; relation?: string }
  ) {
    const result = await safetyRepository.updateTrustedContact(userId, contactId, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.phone !== undefined ? { phoneE164: input.phone.trim() } : {}),
      ...(input.relation !== undefined ? { relation: input.relation } : {}),
    });
    if (!result) {
      throw new NotFoundError(
        'Trusted contact not found',
        'TRUSTED_CONTACT_NOT_FOUND'
      );
    }
    const { record, phoneChanged } = result;
    const optInDeliveryStatus = phoneChanged
      ? await sendOptInSmsForContact(userId, record)
      : undefined;

    return {
      contact: serializePublicContact(record),
      phoneChanged,
      consentStatus: record.consentStatus,
      ...(optInDeliveryStatus ? { optInDeliveryStatus } : {}),
      ...(phoneChanged && !env.isProduction ? { consentToken: record.consentToken } : {}),
    };
  },

  async resendTrustedContactOptIn(userId: string, contactId: string) {
    const existing = await safetyRepository.findTrustedContactById(userId, contactId);
    if (!existing) {
      throw new NotFoundError(
        'Trusted contact not found',
        'TRUSTED_CONTACT_NOT_FOUND'
      );
    }
    if (existing.consentStatus === 'CONFIRMED') {
      return {
        contact: serializePublicContact(existing),
        optInDeliveryStatus: 'SENT' as OptInDeliveryStatus,
        alreadyConfirmed: true,
      };
    }
    const refreshed = await safetyRepository.refreshTrustedContactToken(userId, contactId);
    if (!refreshed) {
      throw new NotFoundError(
        'Trusted contact not found',
        'TRUSTED_CONTACT_NOT_FOUND'
      );
    }
    const optInDeliveryStatus = await sendOptInSmsForContact(userId, refreshed);
    return {
      contact: serializePublicContact(refreshed),
      optInDeliveryStatus,
      ...(env.isProduction ? {} : { consentToken: refreshed.consentToken }),
    };
  },

  async confirmTrustedContact(token: string) {
    const updated = await safetyRepository.confirmTrustedContactByToken(token);
    if (!updated) {
      throw new NotFoundError(
        'Trusted contact confirmation token is invalid or expired',
        'INVALID_CONSENT_TOKEN'
      );
    }
    return {
      confirmed: true,
      consentStatus: updated.consentStatus,
      confirmedAt: updated.confirmedAt?.toISOString() ?? null,
    };
  },

  async updateTrustedContactPhone(
    userId: string,
    contactId: string,
    phone: string
  ) {
    const updated = await safetyRepository.updateTrustedContactPhone(
      userId,
      contactId,
      phone.trim()
    );
    if (!updated) {
      throw new NotFoundError(
        'Trusted contact not found',
        'TRUSTED_CONTACT_NOT_FOUND'
      );
    }
    return {
      contact: {
        id: updated.id,
        name: updated.name,
        phone: updated.phoneE164,
        ...(updated.relation ? { relation: updated.relation } : {}),
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      },
      consentStatus: updated.consentStatus,
      ...(env.isProduction ? {} : { consentToken: updated.consentToken }),
    };
  },

  async deleteTrustedContact(userId: string, contactId: string) {
    const existing = await safetyRepository.listTrustedContacts(userId);
    const target = existing.find((c) => c.id === contactId);
    const deleted = await safetyRepository.deleteTrustedContact(
      userId,
      contactId
    );
    if (!deleted) {
      throw new NotFoundError(
        'Trusted contact not found',
        'TRUSTED_CONTACT_NOT_FOUND'
      );
    }
    await markLegacyContactMigrationComplete(userId);
    if (target) {
      const legacy = await emergencyContactRepository.findByUserId(userId).catch(() => null);
      if (legacy && legacy.phone === target.phoneE164) {
        await emergencyContactRepository.deleteForUser(userId).catch(() => undefined);
      }
    }
    return { deleted: true };
  },

  async shareDatePlan(
    userId: string,
    input: {
      matchId: string;
      spotName: string;
      scheduledTime: string;
      planId?: string;
      planVersion?: number;
      expiryHours?: 1 | 4 | 8 | 24;
      recipientContactIds?: string[];
    }
  ) {
    const match = await matchesRepository.findById(input.matchId);
    if (!match || !match.users.includes(userId)) {
      throw new NotFoundError('Match not found', 'MATCH_NOT_FOUND');
    }

    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
    const [me, peer, contacts] = await Promise.all([
      userRepository.findById(userId),
      userRepository.findById(peerId),
      ensureLegacyEmergencyContactMigrated(userId),
    ]);

    const blocked = await safetyRepository.getAllBlockedPeerIds(userId);
    if (blocked.includes(peerId) || ['UNMATCHED', 'EXPIRED'].includes(match.status)) {
      throw new ForbiddenError('Sharing is unavailable', 'SHARE_UNAVAILABLE');
    }
    const plan = input.planId ? await datePlanRepository.findById(input.planId) : null;
    if (input.planId) {
      if (!plan || plan.matchId !== match.id || !plan.users.includes(userId) ||
          plan.status !== 'CONFIRMED' || plan.version !== input.planVersion) {
        throw new BadRequestError('Refresh this plan before sharing.', 'STALE_PLAN');
      }
      input = { ...input, spotName: plan.venue.name, scheduledTime: plan.scheduledFor.toISOString() };
    }

    const confirmedContacts = contacts.filter((c) => c.consentStatus === 'CONFIRMED');
    if (!input.recipientContactIds || input.recipientContactIds.length === 0) {
      throw new BadRequestError(
        'Select at least one confirmed trusted contact to share with.',
        'RECIPIENT_SELECTION_REQUIRED'
      );
    }
    const confirmedById = new Map(confirmedContacts.map((c) => [c.id, c]));
    const invalidIds = input.recipientContactIds.filter((id) => !confirmedById.has(id));
    if (invalidIds.length > 0) {
      throw new BadRequestError(
        'Selected recipients must be confirmed trusted contacts.',
        'INVALID_SHARE_RECIPIENTS'
      );
    }
    const selectedRecipients = input.recipientContactIds.map((id) => confirmedById.get(id)!);

    const expiryHours = input.expiryHours ?? DEFAULT_SHARE_PLAN_EXPIRY_HOURS;
    const ttlSeconds = expiryHours * 60 * 60;
    const shareId = randomUUID();
    const expiresAtDate = new Date(Date.now() + ttlSeconds * 1000);
    const expiresAt = expiresAtDate.toISOString();
    const baseUrl = env.SOS_TRACKING_BASE_URL.replace(/\/+$/, '');
    const shareUrl = `${baseUrl}/safety/share/${shareId}`;

    await safetyRepository.createSharedDateLink({
      ...(plan ? { planId: plan.id, planVersion: plan.version } : {}),
      shareId,
      matchId: input.matchId,
      ownerUserId: userId,
      ownerFirstName: me?.displayName ?? 'User',
      matchFirstName: peer?.displayName ?? 'Date',
      spotName: input.spotName,
      scheduledTime: input.scheduledTime,
      expiresAt: expiresAtDate,
    });

    const planSummary = {
      shareId,
      shareUrl,
      ownerUserId: userId,
      ownerFirstName: me?.displayName ?? 'User',
      matchFirstName: peer?.displayName ?? 'Date',
      spotName: input.spotName,
      scheduledTime: input.scheduledTime,
      expiresAt,
      expiryHours,
      revokedAt: null as string | null,
    };

    await cache.set(
      getShareDateCacheKey(shareId),
      planSummary,
      ttlSeconds
    );

    let deliveryStatus:
      | 'SENT'
      | 'PARTIAL'
      | 'DEV_LOGGED'
      | 'PROVIDER_UNCONFIGURED'
      | 'NO_CONTACTS'
      | 'PROVIDER_FAILED' = 'NO_CONTACTS';
    const deliveredNames: string[] = [];
    let failedCount = 0;

    if (selectedRecipients.length > 0) {
      if (env.isProduction && isDevLogAlertDispatcher()) {
        deliveryStatus = 'PROVIDER_UNCONFIGURED';
      } else {
        const results = await Promise.allSettled(
          selectedRecipients.map(async (c) => {
            await alertDispatcher.sendDatePlanShare?.({
              toPhone: c.phoneE164,
              contactName: c.name,
              userName: me?.displayName ?? 'Your contact',
              spotName: input.spotName,
              scheduledTime: input.scheduledTime,
              shareUrl,
            });
            return c;
          })
        );
        for (const r of results) {
          if (r.status === 'fulfilled') {
            deliveredNames.push(r.value.name);
          } else {
            failedCount += 1;
          }
        }
        if (deliveredNames.length > 0 && failedCount > 0) {
          deliveryStatus = 'PARTIAL';
        } else if (deliveredNames.length > 0) {
          deliveryStatus = isDevLogAlertDispatcher() ? 'DEV_LOGGED' : 'SENT';
        } else {
          deliveryStatus = 'PROVIDER_FAILED';
        }
      }
    }

    await safetyRepository.logSafetyEvent({
      userId,
      type: 'SHARE_DATE',
      details: `Shared date plan with ${selectedRecipients.length} confirmed trusted contacts (${deliveryStatus})`,
    });

    const { ownerUserId: _owner, revokedAt: _revoked, ...publicSummary } = planSummary;
    return {
      ...publicSummary,
      trustedContactsCount: selectedRecipients.length,
      deliveryStatus,
      deliveredCount: deliveredNames.length,
      failedCount,
      deliveredToNames: deliveredNames,
    };
  },

  async listActiveShareDatePlans(userId: string, matchId: string) {
    const links = await safetyRepository.findActiveSharedDateLinksByMatch(userId, matchId);
    const baseUrl = env.SOS_TRACKING_BASE_URL.replace(/\/+$/, '');
    return {
      links: links.map((l) => ({
        shareId: l.shareId,
        shareUrl: `${baseUrl}/safety/share/${l.shareId}`,
        matchId: l.matchId,
        spotName: l.spotName,
        scheduledTime: l.scheduledTime,
        expiresAt: l.expiresAt.toISOString(),
        createdAt: l.createdAt.toISOString(),
      })),
    };
  },

  async renderSharedDateHtml(shareId: string): Promise<{ statusCode: number; html: string }> {
    const escapeHtml = (v: string) =>
      v
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
    try {
      const plan = await this.getShareDatePlan(shareId);
      const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shared Date Plan - InstaDate</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:24px;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;">
    <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#16a34a;">InstaDate Safety Plan</div>
    <h1 style="font-size:22px;margin:8px 0 12px;">${escapeHtml(plan.ownerFirstName)}&apos;s Date Plan</h1>
    <p style="margin:6px 0;"><strong>Meeting:</strong> ${escapeHtml(plan.matchFirstName)}</p>
    <p style="margin:6px 0;"><strong>Location:</strong> ${escapeHtml(plan.spotName)}</p>
    <p style="margin:6px 0;"><strong>Time:</strong> ${escapeHtml(plan.scheduledTime)}</p>
    <p style="margin:14px 0 0;font-size:13px;color:#64748b;">Link active until: ${escapeHtml(new Date(plan.expiresAt).toLocaleString())}</p>
  </div>
</body>
</html>`;
      return { statusCode: 200, html };
    } catch (err) {
      const status = err instanceof GoneError ? 410 : 404;
      const msg =
        err instanceof GoneError
          ? 'This shared date-plan link has expired or been revoked.'
          : 'Shared date plan not found.';
      return {
        statusCode: status,
        html: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Date Plan Unavailable</title></head><body style="font-family:system-ui,sans-serif;background:#111827;color:#f9fafb;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;"><div style="max-width:420px;text-align:center;"><h1>Link Unavailable</h1><p>${escapeHtml(msg)}</p></div></body></html>`,
      };
    }
  },

  async getShareDatePlan(shareId: string) {
    // Always consult durable authoritative repository so cache eviction never returns 404
    // and stale cached state never bypasses revocation or expiry.
    const record = await safetyRepository.findSharedDateLink(shareId);

    if (!record) {
      throw new NotFoundError('Shared date plan not found', 'SHARE_DATE_NOT_FOUND');
    }
    const plan = record.planId ? await datePlanRepository.findById(record.planId) : null;
    const match = await matchesRepository.findById(record.matchId);
    const blocked = await safetyRepository.getAllBlockedPeerIds(record.ownerUserId);
    if (record.revokedAt || !match || !match.users.includes(record.ownerUserId) ||
        ['EXPIRED', 'UNMATCHED'].includes(match.status) || match.users.some(id => blocked.includes(id)) ||
        (record.planId && (!plan || plan.status !== 'CONFIRMED' ||
          plan.matchId !== record.matchId || plan.version !== record.planVersion))) {
      await cache.del(getShareDateCacheKey(shareId));
      throw new GoneError('This shared date-plan link has been revoked', 'SHARE_DATE_REVOKED');
    }
    if (record.expiresAt.getTime() <= Date.now()) {
      await cache.del(getShareDateCacheKey(shareId));
      throw new GoneError('This shared date-plan link has expired', 'SHARE_DATE_EXPIRED');
    }

    return {
      shareId: record.shareId,
      ownerFirstName: record.ownerFirstName,
      matchFirstName: record.matchFirstName,
      spotName: record.spotName,
      scheduledTime: record.scheduledTime,
      expiresAt: record.expiresAt.toISOString(),
    };
  },

  async revokeShareDatePlan(userId: string, shareId: string) {
    const key = getShareDateCacheKey(shareId);
    const existing = await safetyRepository.findSharedDateLink(shareId);

    if (!existing) {
      throw new NotFoundError('Shared date plan not found', 'SHARE_DATE_NOT_FOUND');
    }
    if (existing.ownerUserId !== userId) {
      throw new ForbiddenError('Not authorized to revoke this shared date plan', 'FORBIDDEN');
    }

    const updated = await safetyRepository.revokeSharedDateLink(shareId, userId, new Date());
    const revokedAt = (updated?.revokedAt ?? existing.revokedAt ?? new Date()).toISOString();
    await cache.del(key);
    return { revoked: true, shareId, revokedAt };
  },

  async triggerSos(
    userId: string,
    input: {
      dateId?: string;
      clientOperationId?: string;
      coordinates?: { latitude: number; longitude: number };
      notes?: string;
    }
  ) {
    const user = await userRepository.findById(userId);
    const trackingToken = randomBytes(24).toString('hex');
    const hasCoords =
      input.coordinates?.latitude !== undefined &&
      input.coordinates?.longitude !== undefined;
    const { event: sosEvent, created } = await sosRepository.createEvent({
      userId,
      ...(input.clientOperationId ? { clientOperationId: input.clientOperationId } : {}),
      source: 'SAFETY_CENTER',
      trackingToken,
      ...(hasCoords
        ? {
            lat: input.coordinates!.latitude,
            lng: input.coordinates!.longitude,
          }
        : { locationUnavailable: true }),
      expiresAt: new Date(Date.now() + SOS_LINK_TTL_MS),
    });

    if (sosEvent.status !== 'ACTIVE') {
      throw new BadRequestError('SOS is no longer active.', 'SOS_INACTIVE');
    }
    const event = created
      ? await safetyRepository.logSafetyEvent({
          userId,
          type: 'SOS',
          ...(input.dateId ? { dateId: input.dateId } : {}),
          ...(input.coordinates ? { coordinates: input.coordinates } : {}),
          ...(input.notes ? { details: input.notes } : {}),
        })
      : { id: sosEvent.id };

    const baseUrl = env.SOS_TRACKING_BASE_URL.replace(/\/+$/, '');
    const liveTrackingUrl = `${baseUrl}/sos/live/${sosEvent.trackingToken}`;

    const needsDispatch =
      created ||
      (sosEvent.status === 'ACTIVE' &&
        (sosEvent.deliveryStatus === 'PENDING' ||
          sosEvent.deliveryStatus === 'PARTIAL' ||
          sosEvent.deliveryStatus === 'PROVIDER_FAILED' ||
          sosEvent.deliveryStatus === 'PROVIDER_UNCONFIGURED'));

    const dispatchResult = needsDispatch
      ? await dispatchSosAlertsToConfirmedContacts({
          sosEventId: sosEvent.id,
          newlyCreated: created,
          userId,
          userName: user?.displayName ?? 'Your contact',
          liveTrackingUrl,
          existingRecipients: sosEvent.dispatchedRecipients ?? [],
        })
      : {
          alertDispatched:
            (sosEvent.dispatchedRecipients ?? []).some((r) => r.status === 'SENT') ||
            sosEvent.deliveryStatus === 'DEV_LOGGED',
          deliveryStatus: sosEvent.deliveryStatus ?? 'SENT',
          ackAt: sosEvent.ackAt ? sosEvent.ackAt.toISOString() : null,
          dispatchedCount: (sosEvent.dispatchedRecipients ?? []).filter((r) => r.status === 'SENT')
            .length,
          failedCount: (sosEvent.dispatchedRecipients ?? []).filter((r) => r.status === 'FAILED')
            .length,
          trustedContactsCount: (sosEvent.dispatchedRecipients ?? []).length,
          succeededContacts: (sosEvent.dispatchedRecipients ?? [])
            .filter((r) => r.status === 'SENT')
            .map((r) => ({ contactId: r.contactId, name: r.name, phoneE164: r.phoneE164 })),
          failedContacts: (sosEvent.dispatchedRecipients ?? [])
            .filter((r) => r.status === 'FAILED')
            .map((r) => ({ contactId: r.contactId, name: r.name, phoneE164: r.phoneE164 })),
        };

    logger.error(
      {
        userId,
        eventId: event.id,
        sosEventId: sosEvent.id,
        trustedContactsCount: dispatchResult.trustedContactsCount,
        deliveryStatus: dispatchResult.deliveryStatus,
        dispatchedCount: dispatchResult.dispatchedCount,
        failedCount: dispatchResult.failedCount,
      },
      'EMERGENCY SOS RECORDED'
    );

    return {
      sosTriggered: true,
      eventId: event.id,
      sosEventId: sosEvent.id,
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
        input.coordinates
          ? { lat: input.coordinates.latitude, lng: input.coordinates.longitude }
          : null
      ),
      trustedContactsAlerted:
        dispatchResult.alertDispatched && !isDevLogAlertDispatcher()
          ? dispatchResult.succeededContacts.map((c) => ({
              id: c.contactId ?? '',
              name: c.name,
              phone: c.phoneE164,
            }))
          : [],
    };
  },

  /**
   * Create an independent safety report (reporting alone does NOT create a block)
   * This is the recommended method for reporting user misconduct
   */
  async report(
    userId: string,
    input: {
      targetUserId: string;
      matchId?: string;
      datePlanId?: string;
      clientSubmissionId?: string;
      reason: string;
      details?: string;
      evidenceUrls?: string[];
    }
  ): Promise<SafetyReportRecord> {
    if (input.targetUserId === userId) {
      throw new BadRequestError(
        'Cannot report yourself',
        'INVALID_TARGET'
      );
    }

    const validatedEvidence = await evidenceService.validateEvidenceUrls(
      userId,
      input.evidenceUrls,
      'safety-evidence'
    );

    let resolvedMatchId = input.matchId;
    let resolvedDatePlanId = input.datePlanId;

    if (resolvedDatePlanId) {
      const plan = await datePlanRepository.findById(resolvedDatePlanId);
      if (
        !plan ||
        !plan.users.includes(userId) ||
        !plan.users.includes(input.targetUserId)
      ) {
        throw new ForbiddenError(
          'Not authorized to reference this date plan',
          'FORBIDDEN'
        );
      }
      if (!resolvedMatchId) {
        resolvedMatchId = plan.matchId;
      }
    }

    if (resolvedMatchId) {
      const match = await matchesRepository.findById(resolvedMatchId);
      if (
        !match ||
        !match.users.includes(userId) ||
        !match.users.includes(input.targetUserId)
      ) {
        throw new ForbiddenError(
          'Not authorized to reference this match',
          'FORBIDDEN'
        );
      }
      if (!resolvedDatePlanId) {
        const userPlans = await datePlanRepository.findForUser(userId);
        const linked = userPlans.find((p) => p.matchId === resolvedMatchId);
        if (linked) {
          resolvedDatePlanId = linked.id;
        }
      }
    }

    const report = await safetyRepository.createSafetyReport({
      reporterUserId: userId,
      reportedUserId: input.targetUserId,
      ...(resolvedMatchId ? { matchId: resolvedMatchId } : {}),
      ...(resolvedDatePlanId ? { datePlanId: resolvedDatePlanId } : {}),
      ...(input.clientSubmissionId ? { clientSubmissionId: input.clientSubmissionId } : {}),
      reason: input.reason,
      ...(input.details ? { details: input.details } : {}),
      ...(validatedEvidence.length > 0 ? { evidenceUrls: validatedEvidence } : {}),
    });

    return report;
  },

  async listMyReports(userId: string) {
    const reports = await safetyRepository.listSafetyReportsByReporter(userId);
    return reports.map((r) => ({
      id: r.id,
      reportedUserId: r.reportedUserId,
      ...(r.matchId ? { matchId: r.matchId } : {}),
      ...(r.datePlanId ? { datePlanId: r.datePlanId } : {}),
      reason: r.reason,
      ...(r.details ? { details: r.details } : {}),
      evidenceUrls: r.evidenceUrls,
      status: r.status,
      ...(r.moderationDecision ? { moderationDecision: r.moderationDecision } : {}),
      ...(r.reviewStartedAt ? { reviewStartedAt: r.reviewStartedAt } : {}),
      ...(r.resolvedAt ? { resolvedAt: r.resolvedAt } : {}),
      ...(r.reviewedAt ? { reviewedAt: r.reviewedAt } : {}),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  },

  async listModerationActionsAgainstMe(userId: string) {
    const reports = await safetyRepository.listSafetyReportsByReported(userId);
    return reports
      .filter((r) => r.status === 'RESOLVED' || r.status === 'APPEALED' || r.status === 'APPEAL_DECIDED')
      .map((r) => ({
        reportId: r.id,
        status: r.status,
        moderationDecision: r.moderationDecision ?? null,
        publicExplanation:
          r.publicExplanation ??
          (r.moderationDecision === 'DISMISSED'
            ? 'After review, no policy action was taken on your account.'
            : 'A moderation action was recorded on your account. You may submit an appeal within 48 hours.'),
        appealable: Boolean(r.appealable && r.status === 'RESOLVED'),
        reviewedAt: r.reviewedAt ?? null,
        createdAt: r.createdAt,
      }));
  },

  /**
   * Create an independent block (blocking alone does NOT create a report)
   * This is the recommended method for blocking a user
   */
  async block(
    userId: string,
    input: {
      targetUserId: string;
      reason?: string;
    }
  ): Promise<BlockRecord> {
    if (input.targetUserId === userId) {
      throw new BadRequestError(
        'Cannot block yourself',
        'INVALID_TARGET'
      );
    }

    const { block, created } = await safetyRepository.createBlockWithStatus({
      actorUserId: userId,
      targetUserId: input.targetUserId,
      ...(input.reason ? { reason: input.reason } : {}),
    });

    if (!block) {
      throw new NotFoundError('Block not found', 'BLOCK_NOT_FOUND');
    }

    // Execute cleanup for newly created blocks OR incomplete cleanup retries, atomically claimed
    if (created || !block.cleanupCompletedAt) {
      const claimed = await safetyRepository.claimBlockCleanup(block.id);
      if (claimed) {
        try {
          await executeBlockSideEffects(userId, input.targetUserId);
          await safetyRepository.markBlockCleanupCompleted(block.id);
        } catch (err) {
          await safetyRepository.releaseBlockCleanup(block.id);
          throw err;
        }
      }
    }

    return block;
  },

  /**
   * Legacy method: Combined report and block operation
   * Creates both a safety report AND a block when blockUser === true
   * When blockUser === false or undefined: report only, never auto-unblock
   *
   * IMPORTANT: Existing active blocks are preserved.
   * - Reporting never resurrects an old block
   * - Reporting never auto-unblocks an existing block
   * - Auto-unmatch only occurs when a NEW block is created (blockUser === true)
   *
   * For new code, prefer using report() and block() methods separately
   * @deprecated Use report() and/or block() methods for new code
   */
  async reportAndBlock(
    userId: string,
    input: {
      targetUserId: string;
      reason: string;
      details?: string;
      blockUser?: boolean;
    }
  ) {
    if (input.targetUserId === userId) {
      throw new BadRequestError(
        'Cannot report or block yourself',
        'INVALID_TARGET'
      );
    }

    const { block, report, blockCreated } = await safetyRepository.upsertReportBlock({
      actorUserId: userId,
      targetUserId: input.targetUserId,
      reason: input.reason,
      ...(input.details ? { details: input.details } : {}),
      ...(input.blockUser !== undefined ? { blockUser: input.blockUser } : {}),
    });

    // Auto-unmatch ONLY when a NEW block is created (blockCreated === true)
    // This ensures:
    // 1. Reporting doesn't auto-unmatch if user was already blocked
    // 2. Reporting doesn't revive an old/unblocked relationship
    // 3. Auto-unmatch only happens once when creating a new block
    // 4. Concurrent reportAndBlock calls only execute unmatch once
    if (blockCreated) {
      await executeBlockSideEffects(userId, input.targetUserId);
    }

    return {
      reported: !!report,
      blocked: !!block,
      blockId: block?.id,
      reportId: report?.id,
      targetUserId: input.targetUserId,
    };
  },

  async listBlocked(userId: string) {
    const blocks = await safetyRepository.listBlockedByUser(userId);
    const users = await userRepository.findByIds(
      blocks.map((b) => b.targetUserId)
    );
    const userMap = new Map(users.map((u) => [u.id, u]));

    return {
      blocked: blocks.map((b) => ({
        targetUserId: b.targetUserId,
        name: userMap.get(b.targetUserId)?.displayName ?? 'User',
        reason: b.reason,
        blockedAt: b.createdAt.toISOString(),
      })),
    };
  },

  async unblock(userId: string, targetUserId: string) {
    if (userId === targetUserId) {
      throw new BadRequestError('Cannot unblock yourself', 'INVALID_TARGET');
    }
    const unblocked = await safetyRepository.unblockUser(userId, targetUserId);
    return {
      unblocked: true,
      alreadyUnblocked: !unblocked,
      targetUserId,
    };
  },
};
