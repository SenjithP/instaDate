import { randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { emergencyContactRepository } from '../emergencyContact/emergencyContact.repository.js';
import { meetupsRepository } from '../meetups/meetups.repository.js';
import { computeAge } from '../profile/profile.service.js';
import { userRepository } from '../users/user.repository.js';
import { sosRepository } from './sos.repository.js';
import type {
  CancelSosInput,
  TriggerSosInput,
  UpdateSosLocationInput,
} from './sos.schemas.js';

export interface AlertDispatcher {
  sendSosAlert(params: {
    toPhone: string;
    contactName: string;
    userName: string;
    liveTrackingUrl: string;
  }): Promise<void>;
  sendSosCancelled(params: {
    toPhone: string;
    contactName: string;
    userName: string;
  }): Promise<void>;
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
}

export const alertDispatcher: AlertDispatcher = new DevLogAlertDispatcher();

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const sosService = {
  async trigger(userId: string, input: TriggerSosInput) {
    const [user, contact, meetup] = await Promise.all([
      userRepository.findById(userId),
      emergencyContactRepository.findByUserId(userId),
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
    const event = await sosRepository.createEvent({
      userId,
      ...(meetup ? { meetupId: meetup.id } : {}),
      ...(partnerUserId ? { partnerUserId } : {}),
      trackingToken,
      lat: input.lat,
      lng: input.lng,
    });

    const baseUrl = env.SOS_TRACKING_BASE_URL.replace(/\/+$/, '');
    const liveTrackingUrl = `${baseUrl}/sos/live/${trackingToken}`;

    let alertDispatched = false;
    if (contact) {
      await alertDispatcher.sendSosAlert({
        toPhone: contact.phone,
        contactName: contact.name,
        userName: user.displayName ?? 'Your contact',
        liveTrackingUrl,
      });
      alertDispatched = true;
    }

    return {
      sosEvent: event,
      liveTrackingUrl,
      alertDispatched,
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

    const updated = await sosRepository.appendLocation(
      sosId,
      input.lat,
      input.lng
    );
    return { sosEvent: updated };
  },

  async cancel(userId: string, input: CancelSosInput) {
    const cancelled = await sosRepository.cancelActiveForUser(
      userId,
      input.sosId
    );
    if (cancelled.length === 0) {
      throw new NotFoundError('No active SOS event found', 'SOS_NOT_FOUND');
    }

    const [user, contact] = await Promise.all([
      userRepository.findById(userId),
      emergencyContactRepository.findByUserId(userId),
    ]);

    if (contact) {
      await alertDispatcher.sendSosCancelled({
        toPhone: contact.phone,
        contactName: contact.name,
        userName: user?.displayName ?? 'Your contact',
      });
    }

    return {
      cancelledCount: cancelled.length,
      sosEvents: cancelled,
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
    <p>This live safety tracking link is invalid or has expired.</p>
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
    const isActive = event.status === 'ACTIVE';
    const mapsUrl = `https://maps.google.com/?q=${encodeURIComponent(`${event.latestLat},${event.latestLng}`)}`;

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
    </div>

    <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;padding:16px;margin-top:16px;">
      <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:#6b7280;">Latest Live Location</div>
      <div style="font-size:16px;font-weight:600;margin-top:6px;">${event.latestLat.toFixed(6)}, ${event.latestLng.toFixed(6)}</div>
      <a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:10px;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:600;font-size:14px;">Open Map Pin</a>
    </div>

    ${partnerSection}

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:16px;">
      ${userPhone ? `<a href="tel:${userPhone}" style="display:block;text-align:center;background:#111827;color:#ffffff;text-decoration:none;padding:14px;border-radius:12px;font-weight:700;">Call ${userName}</a>` : `<div style="background:#e5e7eb;color:#4b5563;text-align:center;padding:14px;border-radius:12px;font-weight:600;">No Phone Listed</div>`}
      <a href="tel:112" style="display:block;text-align:center;background:#b91c1c;color:#ffffff;text-decoration:none;padding:14px;border-radius:12px;font-weight:700;">Call 112 Emergency</a>
    </div>
  </div>
</body>
</html>`;

    return { statusCode: 200, html };
  },
};
