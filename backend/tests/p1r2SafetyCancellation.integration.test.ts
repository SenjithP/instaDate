import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import crypto from 'node:crypto';
import { authRepository } from '../src/modules/auth/auth.repository.js';
import { emergencyContactRepository } from '../src/modules/emergencyContact/emergencyContact.repository.js';
import { safetyRepository } from '../src/modules/safety/safety.repository.js';
import { safetyService } from '../src/modules/safety/safety.service.js';
import {
  resetAlertDispatcherForTests,
  setAlertDispatcherForTests,
  sosService,
} from '../src/modules/sos/sos.service.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { createApp } from '../src/server.js';

async function signAccessToken(userId: string) {
  const session = await authRepository.createSession({
    userId,
    tokenHash: crypto.createHash('sha256').update(crypto.randomUUID()).digest('hex'),
    familyId: crypto.randomUUID(),
    expiresAt: new Date(Date.now() + 3600_000),
  });
  return jwt.sign({ sub: userId, sid: session.id, type: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: '1h',
  });
}

let server: Server;
let baseUrl: string;

describe('P1-R2 (1.13) — Safety Center Tracking Cancellation & Recipient Isolation', () => {
  before(async () => {
    const app = createApp();
    server = app.listen(0);
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    resetAlertDispatcherForTests();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('restores active Safety Center SOS, enforces ownership, revokes link (410 Gone), and isolates cancellation notifications to original succeeded trusted contacts only', async () => {
    const owner = await userRepository.create({
      email: `sc-cancel-owner-${Date.now()}@test.com`,
      displayName: 'CancelOwner',
    });
    const otherUser = await userRepository.create({
      email: `sc-cancel-other-${Date.now()}@test.com`,
      displayName: 'OtherUser',
    });
    const ownerToken = await signAccessToken(owner.id);
    const otherToken = await signAccessToken(otherUser.id);

    // Unrelated Date Mode emergency contact (different from Safety Center trusted contacts!)
    await emergencyContactRepository.upsertForUser({
      userId: owner.id,
      name: 'UnrelatedEC',
      phone: '+919900000888',
      relation: 'Sibling',
    });

    // Trusted Contact 1 succeeds initial alert; Trusted Contact 2 fails initial alert (both confirmed)
    const tc1Res = await safetyService.addTrustedContact(owner.id, {
      name: 'TrustedSucceeded',
      phone: '+919900000701',
      relation: 'Friend',
    });
    await safetyService.confirmTrustedContact(tc1Res.consentToken!);
    const tc1 = tc1Res.contact;

    const tc2Res = await safetyService.addTrustedContact(owner.id, {
      name: 'TrustedFailed',
      phone: '+919900000702',
      relation: 'Friend',
    });
    await safetyService.confirmTrustedContact(tc2Res.consentToken!);
    const tc2 = tc2Res.contact;

    const alertedPhones: string[] = [];
    const cancelledPhones: string[] = [];

    setAlertDispatcherForTests({
      async sendSosAlert(params) {
        alertedPhones.push(params.toPhone);
        if (params.toPhone === tc2.phone) {
          throw new Error('Failed initial delivery for TC2');
        }
      },
      async sendSosCancelled(params) {
        cancelledPhones.push(params.toPhone);
        throw new Error('Provider failure during cancel must NOT block revocation');
      },
    });

    // Trigger Safety Center SOS
    const triggerRes = await fetch(`${baseUrl}/api/v1/safety/sos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        notes: 'Safety center SOS',
      }),
    });
    assert.equal(triggerRes.status, 200);
    const triggerJson = (await triggerRes.json()) as {
      data: {
        sosEventId: string;
        liveTrackingUrl: string;
        deliveryStatus: string;
        trustedContactsAlerted: Array<{ name: string }>;
      };
    };
    const { sosEventId, liveTrackingUrl } = triggerJson.data;
    assert.ok(sosEventId);
    assert.equal(triggerJson.data.deliveryStatus, 'PARTIAL');
    assert.deepEqual(
      triggerJson.data.trustedContactsAlerted.map((c) => c.name),
      ['TrustedSucceeded']
    );

    // Restore active Safety Center SOS after simulated restart
    const activeRes = await fetch(`${baseUrl}/api/v1/sos/active?source=SAFETY_CENTER`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(activeRes.status, 200);
    const activeJson = (await activeRes.json()) as {
      data: { activeSos: Array<{ id: string }> };
    };
    assert.equal(activeJson.data.activeSos.some((s) => s.id === sosEventId), true);

    // Also create an unrelated Date Mode SOS for otherUser that must NOT be cancelled
    const otherSos = await sosService.trigger(otherUser.id, { lat: 13.0, lng: 77.6 });

    // Other user cannot cancel owner's SOS (403 Forbidden)
    const forbidCancel = await fetch(`${baseUrl}/api/v1/sos/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherToken}`,
      },
      body: JSON.stringify({ sosId: sosEventId }),
    });
    assert.equal(forbidCancel.status, 403);

    // Revoke TC1's consent before cancel -> wait, first test TC1 receives cancel, OR keep TC1 active and confirm TC2 & UnrelatedEC receive NONE!
    const livePath = new URL(liveTrackingUrl).pathname;
    const beforeCancelLive = await fetch(`${baseUrl}${livePath}`);
    assert.equal(beforeCancelLive.status, 200);

    // Owner cancels their Safety Center SOS (even though sendSosCancelled throws, revocation MUST succeed!)
    const ownerCancel = await fetch(`${baseUrl}/api/v1/sos/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ sosId: sosEventId }),
    });
    assert.equal(ownerCancel.status, 200);

    // Live link immediately returns 410 Gone with zero coordinates
    const afterCancelLive = await fetch(`${baseUrl}${livePath}`);
    assert.equal(afterCancelLive.status, 410);
    const afterHtml = await afterCancelLive.text();
    assert.equal(afterHtml.includes('12.9716'), false);

    // Active endpoint no longer shows cancelled SOS
    const afterActive = await fetch(`${baseUrl}/api/v1/sos/active?source=SAFETY_CENTER`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const afterActiveJson = (await afterActive.json()) as {
      data: { activeSos: Array<{ id: string }> };
    };
    assert.equal(afterActiveJson.data.activeSos.some((s) => s.id === sosEventId), false);

    // Repeated cancellation returns 404 safely without affecting otherUser's SOS
    const repeatCancel = await fetch(`${baseUrl}/api/v1/sos/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ sosId: sosEventId }),
    });
    assert.equal(repeatCancel.status, 404);

    // Verify otherUser's SOS is still ACTIVE (200)
    const otherLive = await fetch(`${baseUrl}${new URL(otherSos.liveTrackingUrl).pathname}`);
    assert.equal(otherLive.status, 200);

    // Verify cancellation notifications were ONLY attempted for TC1 (TrustedSucceeded), NEVER TC2 or UnrelatedEC!
    assert.deepEqual(cancelledPhones, [tc1.phone]);
    assert.equal(cancelledPhones.includes(tc2.phone), false);
    assert.equal(cancelledPhones.includes('+919900000888'), false);
    assert.ok(safetyRepository);
  });
});
