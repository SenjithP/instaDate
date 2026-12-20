import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { initCache } from '../src/config/cache.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';

let server: Server;
let baseUrl = '';

const ORIGIN_LAT = 12.9716;
const ORIGIN_LNG = 77.5946;

function destinationPointNorth(latDeg: number, lngDeg: number, meters: number) {
  const R = 6_371_000;
  const deltaLatRad = meters / R;
  return {
    lat: latDeg + (deltaLatRad * 180) / Math.PI,
    lng: lngDeg,
  };
}

async function requestJson(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  return { status: res.status, json };
}

async function createEligibleUser(
  tag: string,
  options: {
    gender: 'Man' | 'Women';
    interestedIn: 'Men' | 'Women';
    distanceMetersNorth?: number;
    skipLocation?: boolean;
  }
) {
  const email = `p9-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  assert.equal(reg.status, 201);
  const tokens = (reg.json.data as { tokens: { accessToken: string } }).tokens;
  const user = (reg.json.data as { user: { id: string } }).user;

  const now = new Date();
  await userRepository.updateById(user.id, {
    displayName: `User ${tag}`,
    dateOfBirth: new Date('1996-05-10'),
    gender: options.gender,
    interestedIn: options.interestedIn,
    communityRulesAccepted: true,
    communityRulesAcceptedAt: now,
    communityRulesVersion: '1.0',
    isProfileComplete: true,
    isOnboardingComplete: true,
    onboardingStep: 'ONBOARDING_COMPLETED',
    isAgeVerified: true,
    ageVerificationStatus: 'VERIFIED',
    isPhotoVerified: true,
    photoVerificationStatus: 'VERIFIED',
    isPremium: false,
    intentions: ['Friendship'],
    relationshipStructure: 'Monogamous',
    reciprocalPreferences: ['Monogamous'],
    availabilityWindow: 'NOW',
    preferredActivity: 'Coffee now',
    media: [
      {
        slotIndex: 0,
        url: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
        publicId: `sample-${tag}`,
      },
    ],
  });

  if (!options.skipLocation) {
    const coords =
      options.distanceMetersNorth && options.distanceMetersNorth > 0
        ? destinationPointNorth(ORIGIN_LAT, ORIGIN_LNG, options.distanceMetersNorth)
        : { lat: ORIGIN_LAT, lng: ORIGIN_LNG };

    await radarRepository.upsertLocation({
      userId: user.id,
      exactLat: coords.lat,
      exactLng: coords.lng,
      fuzzedLat: coords.lat,
      fuzzedLng: coords.lng,
      geohash: 'tdr1y',
      accuracyMeters: 15,
      capturedAt: now,
      source: 'LIVE_GPS',
      updatedAt: now,
    });
  }

  return { userId: user.id, token: tokens.accessToken };
}

describe('Phase 9 — Chat & Communication (1.036–1.039)', () => {
  before(async () => {
    await initCache();
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('allows existing matches to message at 60km+ and even when location is unavailable', async () => {
    const alice = await createEligibleUser('alice-dist', {
      gender: 'Women',
      interestedIn: 'Men',
      distanceMetersNorth: 0,
    });
    const bob = await createEligibleUser('bob-dist', {
      gender: 'Man',
      interestedIn: 'Women',
      distanceMetersNorth: 60_000, // 60 km away
    });

    const match = await matchesRepository.createOrGetMatch(alice.userId, bob.userId);

    const send60km = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      method: 'POST',
      token: alice.token,
      body: { text: 'Hey from 60km away!' },
    });
    assert.equal(send60km.status, 201);

    // Also allow messaging when a user has no location at all
    const charlie = await createEligibleUser('charlie-noloc', {
      gender: 'Man',
      interestedIn: 'Women',
      skipLocation: true,
    });
    const matchNoLoc = await matchesRepository.createOrGetMatch(alice.userId, charlie.userId);
    const sendNoLoc = await requestJson(`/api/v1/chats/${matchNoLoc.id}/messages`, {
      method: 'POST',
      token: charlie.token,
      body: { text: 'Messaging without GPS!' },
    });
    assert.equal(sendNoLoc.status, 201);
  });

  it('prevents duplicate messages on retry using clientMessageId', async () => {
    const alice = await createEligibleUser('alice-dup', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const bob = await createEligibleUser('bob-dup', {
      gender: 'Man',
      interestedIn: 'Women',
    });
    const match = await matchesRepository.createOrGetMatch(alice.userId, bob.userId);

    const clientMessageId = `retry-id-${Date.now()}`;
    const first = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      method: 'POST',
      token: alice.token,
      body: { text: 'Retry safe hello', clientMessageId },
    });
    assert.equal(first.status, 201);
    const firstMsgId = (first.json.data as { message: { id: string } }).message.id;

    const retry = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      method: 'POST',
      token: alice.token,
      body: { text: 'Retry safe hello', clientMessageId },
    });
    assert.equal(retry.status, 201);
    const retryMsgId = (retry.json.data as { message: { id: string } }).message.id;
    assert.equal(retryMsgId, firstMsgId);

    const history = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      token: bob.token,
    });
    assert.equal(history.status, 200);
    const messages = (history.json.data as { messages: Array<{ id: string }> }).messages;
    assert.equal(messages.length, 1);
  });

  it('rejects muting unauthorized or non-existent match IDs and persists authorized mutes', async () => {
    const alice = await createEligibleUser('alice-mute', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const bob = await createEligibleUser('bob-mute', {
      gender: 'Man',
      interestedIn: 'Women',
    });
    const carol = await createEligibleUser('carol-mute', {
      gender: 'Women',
      interestedIn: 'Men',
    });

    const aliceBobMatch = await matchesRepository.createOrGetMatch(alice.userId, bob.userId);
    const carolBobMatch = await matchesRepository.createOrGetMatch(carol.userId, bob.userId);

    // Unauthorized: non-existent match ID
    const badFake = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: alice.token,
      body: { notifications: { mutedMatchIds: ['nonexistent-match-123'] } },
    });
    assert.equal(badFake.status, 403);

    // Unauthorized: someone else's match ID
    const badOther = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: alice.token,
      body: { notifications: { mutedMatchIds: [carolBobMatch.id] } },
    });
    assert.equal(badOther.status, 403);

    // Authorized: mute own match
    const okMute = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: alice.token,
      body: { notifications: { mutedMatchIds: [aliceBobMatch.id] } },
    });
    assert.equal(okMute.status, 200);
    const mutedIds = (
      okMute.json.data as { settings: { notifications: { mutedMatchIds: string[] } } }
    ).settings.notifications.mutedMatchIds;
    assert.deepEqual(mutedIds, [aliceBobMatch.id]);
  });

  it('keeps Report, Block, and Unmatch independent', async () => {
    const alice = await createEligibleUser('alice-safety', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const bob = await createEligibleUser('bob-safety', {
      gender: 'Man',
      interestedIn: 'Women',
    });
    const match = await matchesRepository.createOrGetMatch(alice.userId, bob.userId);

    // Report only (blockUser: false) leaves match active
    const reportRes = await requestJson('/api/v1/safety/report-block', {
      method: 'POST',
      token: alice.token,
      body: {
        targetUserId: bob.userId,
        reason: 'Unsafe',
        details: 'Report only test',
        blockUser: false,
      },
    });
    assert.equal(reportRes.status, 200);

    const stillActive = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      method: 'POST',
      token: alice.token,
      body: { text: 'Still matched after report-only' },
    });
    assert.equal(stillActive.status, 201);

    // Unmatch independently ends the match without blocking
    const unmatchRes = await requestJson(`/api/v1/matches/${match.id}/unmatch`, {
      method: 'POST',
      token: alice.token,
    });
    assert.equal(unmatchRes.status, 200);

    const afterUnmatch = await requestJson(`/api/v1/chats/${match.id}/messages`, {
      method: 'POST',
      token: alice.token,
      body: { text: 'Should fail after unmatch' },
    });
    assert.equal(afterUnmatch.status, 400);

    // Block independently via /api/v1/safety/block without creating a report
    const carol = await createEligibleUser('carol-block', {
      gender: 'Man',
      interestedIn: 'Women',
    });
    const blockOnlyRes = await requestJson('/api/v1/safety/block', {
      method: 'POST',
      token: alice.token,
      body: { targetUserId: carol.userId, reason: 'Blocked from chat options' },
    });
    assert.equal(blockOnlyRes.status, 201);
    assert.equal(
      (blockOnlyRes.json.data as { targetUserId?: string }).targetUserId,
      carol.userId
    );
    assert.equal('reported' in (blockOnlyRes.json.data as Record<string, unknown>), false);
  });
});
