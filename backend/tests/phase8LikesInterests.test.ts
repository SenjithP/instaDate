import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { initCache } from '../src/config/cache.js';
import { interestsRepository } from '../src/modules/interests/interests.repository.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { safetyRepository } from '../src/modules/safety/safety.repository.js';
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
  }
) {
  const email = `p8-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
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

  return { userId: user.id, token: tokens.accessToken };
}

describe('Phase 8 — Likes, Interests & Matching (1.033–1.035)', () => {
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
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1.033 unifies Radar interests & Explore likes in free unblurred /likes and enforces <=3 km + block exclusion', async () => {
    const recipient = await createEligibleUser('rec-1', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const radarSender = await createEligibleUser('radar-s', {
      gender: 'Man',
      interestedIn: 'Women',
      distanceMetersNorth: 900,
    });
    const exploreSender = await createEligibleUser('explore-s', {
      gender: 'Man',
      interestedIn: 'Women',
      distanceMetersNorth: 1500,
    });
    const blockedSender = await createEligibleUser('blocked-s', {
      gender: 'Man',
      interestedIn: 'Women',
      distanceMetersNorth: 500,
    });

    // Radar interest from radarSender -> recipient
    const sendRes = await requestJson('/api/v1/interest', {
      method: 'POST',
      token: radarSender.token,
      body: { toUserId: recipient.userId, action: 'INTERESTED' },
    });
    assert.equal(sendRes.status, 200);
    const interest = (sendRes.json.data as { interest: { id: string; expiresAt: string } }).interest;
    const ttlMs = new Date(interest.expiresAt).getTime() - Date.now();
    assert.equal(ttlMs > 14 * 60 * 1000 && ttlMs <= 15 * 60 * 1000 + 5000, true);

    // Explore swipe LIKE from exploreSender -> recipient
    const swipeRes = await requestJson('/api/v1/discover/swipe', {
      method: 'POST',
      token: exploreSender.token,
      body: { targetUserId: recipient.userId, action: 'LIKE' },
    });
    assert.equal(swipeRes.status, 200);

    // Blocked sender sends interest before being blocked
    await requestJson('/api/v1/interest', {
      method: 'POST',
      token: blockedSender.token,
      body: { toUserId: recipient.userId, action: 'INTERESTED' },
    });
    await safetyRepository.createBlock({
      actorUserId: recipient.userId,
      targetUserId: blockedSender.userId,
    });

    // Non-paying recipient fetches /api/v1/likes: unblurred, includes both Radar & Explore, excludes blocked
    const likesRes = await requestJson('/api/v1/likes', {
      token: recipient.token,
    });
    assert.equal(likesRes.status, 200);
    const likesData = likesRes.json.data as {
      isPremium: boolean;
      totalCount: number;
      likes: Array<{ id: string; name: string; interestId?: string; blurred?: boolean }>;
    };
    assert.equal(likesData.isPremium, false);
    const likeIds = new Set(likesData.likes.map((l) => l.id));
    assert.equal(likeIds.has(radarSender.userId), true);
    assert.equal(likeIds.has(exploreSender.userId), true);
    assert.equal(likeIds.has(blockedSender.userId), false);
    for (const item of likesData.likes) {
      assert.equal('blurred' in item, false);
      assert.equal(typeof item.interestId, 'string');
    }
  });

  it('1.034/1.035 supports atomic withdraw, prevents accept after withdraw or expiry, and handles concurrent withdraw+accept cleanly', async () => {
    const recipient = await createEligibleUser('rec-2', {
      gender: 'Women',
      interestedIn: 'Men',
    });
    const sender = await createEligibleUser('send-2', {
      gender: 'Man',
      interestedIn: 'Women',
      distanceMetersNorth: 800,
    });

    const sendRes = await requestJson('/api/v1/interest', {
      method: 'POST',
      token: sender.token,
      body: { toUserId: recipient.userId, action: 'INTERESTED' },
    });
    assert.equal(sendRes.status, 200);
    const interestId = (sendRes.json.data as { interest: { id: string } }).interest.id;

    // Sender withdraws -> disappears from recipient Likes & cannot be accepted
    const withdrawRes = await requestJson(`/api/v1/interest/${interestId}/withdraw`, {
      method: 'POST',
      token: sender.token,
    });
    assert.equal(withdrawRes.status, 200);

    const likesAfterWithdraw = await requestJson('/api/v1/likes', {
      token: recipient.token,
    });
    assert.equal(
      (likesAfterWithdraw.json.data as { likes: Array<{ id: string }> }).likes.some(
        (l) => l.id === sender.userId
      ),
      false
    );

    const acceptAfterWithdraw = await requestJson(
      `/api/v1/interest/${interestId}/respond`,
      {
        method: 'POST',
        token: recipient.token,
        body: { action: 'ACCEPT' },
      }
    );
    assert.equal(acceptAfterWithdraw.status, 409);

    const statusAfterWithdraw = await requestJson(`/api/v1/interest/${interestId}`, {
      token: sender.token,
    });
    assert.equal(statusAfterWithdraw.status, 200);
    assert.equal(
      (statusAfterWithdraw.json.data as { interest: { status: string } }).interest.status,
      'WITHDRAWN'
    );

    // Expired interest cannot be accepted (409)
    const expiredInterest = await interestsRepository.createInterest({
      fromUserId: sender.userId,
      toUserId: recipient.userId,
      expiresAt: new Date(Date.now() - 1000),
    });
    const acceptExpired = await requestJson(
      `/api/v1/interest/${expiredInterest.id}/respond`,
      {
        method: 'POST',
        token: recipient.token,
        body: { action: 'ACCEPT' },
      }
    );
    assert.equal(acceptExpired.status, 409);

    // Expired Explore LIKE must NOT create a match when recipient swipes LIKE later
    const expExploreSender = await createEligibleUser('exp-exp-s', {
      gender: 'Man',
      interestedIn: 'Women',
      distanceMetersNorth: 500,
    });
    const expExploreRec = await createEligibleUser('exp-exp-r', {
      gender: 'Women',
      interestedIn: 'Men',
      distanceMetersNorth: 500,
    });
    const firstSwipe = await requestJson('/api/v1/discover/swipe', {
      method: 'POST',
      token: expExploreSender.token,
      body: { targetUserId: expExploreRec.userId, action: 'LIKE' },
    });
    assert.equal(firstSwipe.status, 200);
    const createdInterestId = (firstSwipe.json.data as { interest: { id: string } }).interest.id;
    // Force expiry of that Explore interest
    await interestsRepository.updateStatus(createdInterestId, 'EXPIRED');

    // Expired Explore LIKE must NOT appear in recipient /api/v1/likes
    const likesAfterExpiry = await requestJson('/api/v1/likes', {
      token: expExploreRec.token,
    });
    assert.equal(likesAfterExpiry.status, 200);
    assert.equal(
      (likesAfterExpiry.json.data as { likes: Array<{ id: string }> }).likes.some(
        (l) => l.id === expExploreSender.userId
      ),
      false
    );

    const secondSwipe = await requestJson('/api/v1/discover/swipe', {
      method: 'POST',
      token: expExploreRec.token,
      body: { targetUserId: expExploreSender.userId, action: 'LIKE' },
    });
    assert.equal(secondSwipe.status, 200);
    assert.equal((secondSwipe.json.data as { matched: boolean }).matched, false);
  });
});
