import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import pino from 'pino';
import { Writable } from 'node:stream';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { LOG_REDACT_PATHS, redactUrlForLog } from '../src/config/logger.js';
import { authRepository } from '../src/modules/auth/auth.repository.js';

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
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { meetupsRepository } from '../src/modules/meetups/meetups.repository.js';
import { meetupsService } from '../src/modules/meetups/meetups.service.js';
import { sosService } from '../src/modules/sos/sos.service.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';
import { DateModeCheckinSyncController } from '../../frontend/src/utils/dateModeCheckinSync.js';

let server: Server;
let baseUrl: string;

async function reqJson(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, text, json: text ? JSON.parse(text) : {} };
}

describe('P1-R2 (1.1 & 1.13) — Participant Check-In Privacy, Auth Restoration & Log Redaction', () => {
  before(async () => {
    const app = createApp();
    server = app.listen(0);
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('keeps NEED_HELP strictly private from the partner across REST endpoints and restores authenticated own state cleanly', async () => {
    const userA = await userRepository.create({
      email: `priv-a-${Date.now()}@test.com`,
      displayName: 'PrivA',
    });
    const userB = await userRepository.create({
      email: `priv-b-${Date.now()}@test.com`,
      displayName: 'PrivB',
    });
    const tokenA = await signAccessToken(userA.id);
    const tokenB = await signAccessToken(userB.id);

    const match = await matchesRepository.createOrGetMatch(userA.id, userB.id);
    const c1 = await meetupsService.confirm(userA.id, {
      matchId: match.id,
      venueId: 'v-priv',
      venueName: 'Safe Cafe',
      lat: 12.9716,
      lng: 77.5946,
    });
    await meetupsService.confirm(userB.id, {
      matchId: match.id,
      venueId: 'v-priv',
      venueName: 'Safe Cafe',
      lat: 12.9716,
      lng: 77.5946,
      version: c1.version,
    });
    const active = await meetupsService.startDateMode(c1.id, userA.id);

    // A submits NEED_HELP via REST
    const helpRes = await reqJson(`/api/v1/meetup/${active.id}/checkin`, {
      method: 'POST',
      token: tokenA,
      body: { status: 'NEED_HELP', cycleNumber: 1 },
    });
    assert.equal(helpRes.status, 200);
    assert.equal(helpRes.json.data.sosRecommended, true);

    // B retrieves meetup via REST -> MUST NOT see A's NEED_HELP, lastCheckinStatus, or A's history
    const bGet = await reqJson(`/api/v1/meetup/${active.id}`, { token: tokenB });
    assert.equal(bGet.status, 200);
    assert.equal(bGet.json.data.lastCheckinStatus, undefined);
    assert.equal(bGet.json.data.checkinHistory, undefined);
    assert.equal(bGet.json.data.participantCheckIns?.[userA.id], undefined);
    assert.equal(bGet.json.data.myCheckIn?.status, 'PENDING');
    assert.equal(
      JSON.stringify(bGet.json.data).includes('NEED_HELP'),
      false,
      'Partner response must not disclose NEED_HELP anywhere'
    );

    // A retrieves meetup via REST -> sees A's own NEED_HELP
    const aGet = await reqJson(`/api/v1/meetup/${active.id}`, { token: tokenA });
    assert.equal(aGet.status, 200);
    assert.equal(aGet.json.data.myCheckIn?.status, 'NEED_HELP');
    assert.equal(aGet.json.data.participantCheckIns?.[userA.id]?.status, 'NEED_HELP');

    // Internal stored record preserves NEED_HELP evidence
    const rawStored = await meetupsRepository.findById(active.id);
    assert.equal(rawStored?.participantCheckIns?.[userA.id]?.status, 'NEED_HELP');

    // Authenticated controller restores A's own status and clears on account switch to B
    const controller = new DateModeCheckinSyncController({
      getMeetup: async (id) => {
        const tok = controller.getState().meetupId ? (activeUser === 'A' ? tokenA : tokenB) : tokenA;
        const r = await reqJson(`/api/v1/meetup/${id}`, { token: tok });
        return r.json.data;
      },
      checkinMeetup: async (id, status, cycleNumber) => {
        const r = await reqJson(`/api/v1/meetup/${id}/checkin`, {
          method: 'POST',
          token: activeUser === 'A' ? tokenA : tokenB,
          body: { status, ...(cycleNumber !== undefined ? { cycleNumber } : {}) },
        });
        return r.json.data;
      },
      onSosRequested: async () => ({ sosEventId: 'sos-priv' }),
    });
    let activeUser: 'A' | 'B' = 'A';
    controller.setSession(active.id, userA.id);
    await controller.refreshAuthoritativeState();
    assert.equal(controller.getState().participantStatus, 'NEED_HELP');

    // Account switch to B clears A's state and loads B's PENDING state
    activeUser = 'B';
    controller.setSession(active.id, userB.id);
    assert.equal(controller.getState().participantStatus, null);
    await controller.refreshAuthoritativeState();
    assert.equal(controller.getState().participantStatus, 'PENDING');
    controller.dispose();
  });

  it('redacts SOS tracking tokens, share-date IDs, phone numbers, and raw coordinates from serialized logs', async () => {
    const loggedLines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        loggedLines.push(chunk.toString('utf8'));
        cb();
      },
    });
    const testLogger = pino(
      {
        level: 'debug',
        redact: {
          paths: LOG_REDACT_PATHS,
          censor: '[REDACTED]',
        },
      },
      sink
    );

    const syntheticToken = 'tok_secret_9876543210abcdef';
    const syntheticPhone = '+919999888877';
    const redactedUrl = redactUrlForLog(`/sos/live/${syntheticToken}?lat=12.9716&lng=77.5946`);
    const redactedShareUrl = redactUrlForLog('/api/v1/safety/share-date/share_secret_123');

    assert.equal(redactedUrl?.includes(syntheticToken), false);
    assert.equal(redactedUrl?.includes('12.9716'), false);
    assert.equal(redactedShareUrl?.includes('share_secret_123'), false);

    testLogger.info(
      {
        req: { method: 'GET', url: redactedUrl },
        toPhone: syntheticPhone,
        liveTrackingUrl: `http://localhost:4000/sos/live/${syntheticToken}`,
        lat: 12.9716,
        lng: 77.5946,
      },
      'Synthetic log check'
    );

    const combined = loggedLines.join('\n');
    assert.equal(combined.includes(syntheticToken), false);
    assert.equal(combined.includes(syntheticPhone), false);
    assert.equal(combined.includes('12.9716'), false);
    assert.ok(combined.includes('[REDACTED]'));
    assert.ok(combined.includes('Synthetic log check'));

    // Also verify real HTTP /sos/live/:token endpoint returns 404/410 without leaking token into response
    const notFoundRaw = await fetch(`${baseUrl}/sos/live/unknown_${syntheticToken}`);
    const notFoundText = await notFoundRaw.text();
    assert.equal(notFoundRaw.status, 404);
    assert.equal(notFoundText.includes(syntheticToken), false);

    const owner = await userRepository.create({
      email: `log-owner-${Date.now()}@test.com`,
      displayName: 'LogOwner',
    });
    const sos = await sosService.trigger(owner.id, { lat: 12.9716, lng: 77.5946 });
    assert.ok(sos.liveTrackingUrl.includes('/sos/live/'));
    await sosService.cancel(owner.id, { sosId: sos.sosEvent.id });
  });
});
