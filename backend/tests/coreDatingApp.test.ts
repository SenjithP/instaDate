import { approveTestAccount } from './support/approvedVerification.js';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import {
  resetPlaceValidatorForTests,
  resetPlacesServiceForTests,
  setPlaceValidatorForTests,
  setPlacesServiceForTests,
} from '../src/modules/meetups/meetups.service.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';

let server: Server;
let baseUrl: string;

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

  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json };
}

function makeMediaItem(userId: string, slotIndex: number) {
  return {
    slotIndex,
    publicId: `users/${userId}/onboarding/slot-${slotIndex}`,
    url: `https://res.cloudinary.com/demo/image/upload/users/${userId}/onboarding/slot-${slotIndex}.jpg`,
    type: 'image' as const,
    mimeType: 'image/jpeg' as const,
    sizeBytes: 1024 * 400,
  };
}

const VALID_PROMPTS = {
  about_me: {
    relationshipGoal: 'Long-term partner',
    drinking: 'Socially',
    smoking: 'Non-smoker',
    workout: 'Often',
    pets: 'Dog',
    diet: 'Veg',
    occupation: 'Designer',
    livesIn: 'Bengaluru',
    languages: ['English', 'Hindi'],
  },
  date_vibes: {
    idealFirstDate: 'Coffee',
    bestTimeOfDay: 'Evening',
    budgetVibe: 'Chill',
    travelDistance: '2-5 km',
    whoPays: 'Split it',
    meetingPlace: 'Public place',
    readyWithin: 'Tonight',
    perfectFirstDate: 'Coffee followed by a walk in the park.',
    goToDateSpot: 'Third Wave Coffee',
    winMeOver: 'Good humor and curiosity.',
  },
  lets_chat_about: {
    topics: ['Movies', 'Tech', 'Travel'],
    chatPreference: 'Deep talks',
    replySpeed: 'Within an hour',
    humor: 'Wholesome',
    askMeAbout: 'Sci-fi movies and indie travel',
    debateMeOn: 'Pineapple belongs on pizza',
    talkForHoursAbout: 'Great food and side projects',
  },
};

async function createCompletedUser(opts: {
  name: string;
  gender: 'Man' | 'Women';
  interestedIn: 'Men' | 'Women' | 'Everyone';
  lat?: number;
  lon?: number;
}): Promise<{ token: string; userId: string }> {
  const email = `core-${opts.name.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  assert.equal(reg.status, 201);
  const { tokens, user } = reg.json.data as {
    tokens: { accessToken: string };
    user: { id: string };
  };
  const token = tokens.accessToken;
  const userId = user.id;

  const basic = await requestJson('/api/v1/profile/onboarding', {
    method: 'PATCH',
    token,
    body: {
      name: opts.name,
      dateOfBirth: '1997-05-10',
      gender: opts.gender,
      showGenderOnProfile: true,
      interestedIn: opts.interestedIn,
    },
  });
  assert.equal(basic.status, 200);

  const rules = await requestJson('/api/v1/profile/community-rules', {
    method: 'POST',
    token,
    body: { accepted: true },
  });
  assert.equal(rules.status, 200);

  const media = await requestJson('/api/v1/profile/media-prompts', {
    method: 'PATCH',
    token,
    body: {
      media: [0, 1, 2, 3].map((i) => makeMediaItem(userId, i)),
      prompts: VALID_PROMPTS,
    },
  });
  assert.equal(media.status, 200);

  await approveTestAccount(userId);
  const perms = await requestJson('/api/v1/profile/permissions-complete', {
    method: 'PATCH',
    token,
    body: {
      permissions: { location: true, notifications: true, camera: true },
      coordinates: {
        latitude: opts.lat ?? 12.9716,
        longitude: opts.lon ?? 77.5946,
      },
    },
  });
  assert.equal(perms.status, 200);

  const rulesRes = await requestJson('/api/v1/profile/community-rules', {
    method: 'POST',
    token,
    body: { accepted: true },
  });
  assert.equal(rulesRes.status, 200);

  // TASK 1: Must also update radar location with accurate metadata for Phase 5 validation
  const { radarRepository } = await import('../src/modules/radar/radar.repository.js');
  const now = new Date();
  await radarRepository.upsertLocation({
    userId,
    fuzzedLat: opts.lat ?? 12.9716,
    fuzzedLng: opts.lon ?? 77.5946,
    exactLat: opts.lat ?? 12.9716,
    exactLng: opts.lon ?? 77.5946,
    accuracyMeters: 10,
    geohash: 'tdr1y',
    capturedAt: now,
    updatedAt: now,
  });

  await userRepository.updateById(userId, {
    isPhotoVerified: true,
    photoVerifiedAt: new Date(),
    isAgeVerified: true,
    ageVerifiedAt: new Date(),
  });

  return { token, userId };
}

describe('Core Dating App Modules A–E Suite', () => {
  before(async () => {
    setPlacesServiceForTests({
      async findPublicMidpointVenues(midLat, midLng) {
        return [
          {
            venueId: 'gp-1',
            name: 'Third Wave Roasters Café',
            category: 'cafe',
            address: '100 Main St',
            lat: midLat,
            lng: midLng,
            isOpenNow: true,
            distanceFromMidpointMeters: 200,
            hours: 'Open now',
            accessibility: 'Public, well-lit venue',
            provider: 'google_places',
          },
          {
            venueId: 'gp-2',
            name: 'Central Promenade Park',
            category: 'park',
            address: '200 Park Ave',
            lat: midLat,
            lng: midLng,
            isOpenNow: true,
            distanceFromMidpointMeters: 400,
            hours: 'Open 6 AM - 9 PM',
            accessibility: 'Wheelchair accessible path',
            provider: 'google_places',
          },
          {
            venueId: 'gp-3',
            name: 'Cornerstone Bistro',
            category: 'restaurant',
            address: '300 Market St',
            lat: midLat,
            lng: midLng,
            isOpenNow: true,
            distanceFromMidpointMeters: 500,
            hours: 'Open now',
            accessibility: 'Step-free entrance',
            provider: 'google_places',
          },
        ];
      },
    });
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    resetPlacesServiceForTests();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('runs full Discover → Swipe → Match → Date Invite → Accept → Check-In → Feedback → Chat flow', async () => {
    const alice = await createCompletedUser({
      name: 'Alice',
      gender: 'Women',
      interestedIn: 'Men',
      lat: 12.9716,
      lon: 77.5946,
    });
    const bob = await createCompletedUser({
      name: 'Bob',
      gender: 'Man',
      interestedIn: 'Women',
      lat: 12.975,
      lon: 77.599,
    });

    // Bob turns on Free Now and updates discovery filters
    const fnRes = await requestJson('/api/v1/discover/free-now', {
      method: 'PATCH',
      token: bob.token,
      body: { enabled: true },
    });
    assert.equal(fnRes.status, 200);
    assert.equal((fnRes.json.data as { isFreeNow: boolean }).isFreeNow, true);

    const filterRes = await requestJson('/api/v1/discover/filters', {
      method: 'PATCH',
      token: alice.token,
      body: {
        maxDistanceKm: 3,
        minAge: 21,
        maxAge: 35,
        freeNowOnly: true,
      },
    });
    assert.equal(filterRes.status, 200);

    // Alice sees Bob in Discover
    const discRes = await requestJson('/api/v1/discover', {
      token: alice.token,
    });
    assert.equal(discRes.status, 200);
    const profiles = (discRes.json.data as { profiles: Array<{ id: string }> })
      .profiles;
    assert.ok(profiles.some((p) => p.id === bob.userId));

    // Alice likes Bob -> no match yet, Bob sees blurred like
    const swipe1 = await requestJson('/api/v1/discover/swipe', {
      method: 'POST',
      token: alice.token,
      body: { targetUserId: bob.userId, action: 'LIKE' },
    });
    assert.equal(swipe1.status, 200);
    assert.equal((swipe1.json.data as { matched: boolean }).matched, false);

    // Duplicate swipe rejected
    const dupSwipe = await requestJson('/api/v1/discover/swipe', {
      method: 'POST',
      token: alice.token,
      body: { targetUserId: bob.userId, action: 'LIKE' },
    });
    assert.equal(dupSwipe.status, 409);

    const bobLikesFree = await requestJson('/api/v1/likes', {
      token: bob.token,
    });
    assert.equal(bobLikesFree.status, 200);
    assert.equal(
      (bobLikesFree.json.data as { isPremium: boolean; totalCount: number })
        .isPremium,
      false
    );
    assert.ok(
      (bobLikesFree.json.data as { totalCount: number }).totalCount >= 1
    );

    // Bob likes Alice -> mutual match!
    const swipe2 = await requestJson('/api/v1/discover/swipe', {
      method: 'POST',
      token: bob.token,
      body: { targetUserId: alice.userId, action: 'LIKE' },
    });
    assert.equal(swipe2.status, 200);
    const matchData = swipe2.json.data as {
      matched: boolean;
      match: { id: string; status: string };
    };
    assert.equal(matchData.matched, true);
    assert.equal(matchData.match.status, 'PENDING_DATE');
    const matchId = matchData.match.id;

    // Matches list includes active match
    const matchesRes = await requestJson('/api/v1/matches', {
      token: alice.token,
    });
    assert.equal(matchesRes.status, 200);
    assert.ok(
      (
        matchesRes.json.data as {
          activeMatches: Array<{ id: string }>;
        }
      ).activeMatches.some((m) => m.id === matchId)
    );

    // Suggested date spots
    const spotsRes = await requestJson(`/api/v1/dates/spots?matchId=${matchId}`, {
      token: alice.token,
    });
    assert.equal(spotsRes.status, 200);
    const spots = (spotsRes.json.data as { spots: Array<{ id: string; spotName: string; safetyTag: string }> }).spots;
    assert.ok(spots.length >= 2);
    assert.equal(spots[0]?.safetyTag, 'Google Places listing');

    // Send date invite
    setPlaceValidatorForTests(async (placeId) => ({
      placeId,
      name: spots[0]!.spotName,
      address: 'Church Street, Bengaluru',
      lat: 12.974,
      lng: 77.601,
      provider: 'google_places',
    }));
    const inviteRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: alice.token,
      body: {
        matchId,
        placeId: spots[0]!.id,
        spotName: spots[0]!.spotName,
        spotCategory: 'Café',
        distanceKm: 1.2,
        scheduledTime: 'Tomorrow evening',
        activity: 'Coffee',
        budgetTier: '$$',
        provider: 'google_places',
      },
    });
    assert.equal(inviteRes.status, 201);
    resetPlaceValidatorForTests();
    const dateId = (
      inviteRes.json.data as { dateInvite: { id: string } }
    ).dateInvite.id;

    // Bob accepts invite -> CONFIRMED
    const acceptRes = await requestJson(`/api/v1/dates/${dateId}/respond`, {
      method: 'PATCH',
      token: bob.token,
      body: { action: 'ACCEPT', version: 1 },
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(
      (acceptRes.json.data as { match: { status: string } }).match.status,
      'CONFIRMED'
    );

    // Chat messages
    const msgRes = await requestJson(`/api/v1/chats/${matchId}/messages`, {
      method: 'POST',
      token: alice.token,
      body: { text: 'Looking forward to coffee!' },
    });
    assert.equal(msgRes.status, 201);

    const chatsList = await requestJson('/api/v1/chats', { token: bob.token });
    assert.equal(chatsList.status, 200);
    const convs = (
      chatsList.json.data as {
        conversations: Array<{ matchId: string; unreadCount: number }>;
      }
    ).conversations;
    assert.equal(convs.find((c) => c.matchId === matchId)?.unreadCount, 1);

    const historyRes = await requestJson(`/api/v1/chats/${matchId}/messages`, {
      token: bob.token,
    });
    assert.equal(historyRes.status, 200);
    assert.equal(
      (historyRes.json.data as { messages: unknown[] }).messages.length,
      1
    );

    // Mid-date check-in & post-date feedback
    const checkInRes = await requestJson(`/api/v1/dates/${dateId}/checkin`, {
      method: 'POST',
      token: alice.token,
      body: { status: 'GOING_GREAT' },
    });
    assert.equal(checkInRes.status, 200);
    assert.equal((checkInRes.json.data as { urgent: boolean }).urgent, false);

    const planForFeedback = await datePlanRepository.findByLegacySource('dateinvites', dateId);
    if (planForFeedback) {
      await datePlanRepository.updatePlan(planForFeedback.id, { status: 'COMPLETED' });
    }

    const fbRes = await requestJson(`/api/v1/dates/${dateId}/feedback`, {
      method: 'POST',
      token: alice.token,
      body: {
        wouldMeetAgain: true,
        vibeRating: 'Fun',
        notes: 'Great conversation!',
      },
    });
    assert.equal(fbRes.status, 200);
  });

  it('preserves mutual matches as persistent without auto-expiring', async () => {
    const u1 = await createCompletedUser({
      name: 'Sam',
      gender: 'Man',
      interestedIn: 'Women',
    });
    const u2 = await createCompletedUser({
      name: 'Tara',
      gender: 'Women',
      interestedIn: 'Men',
    });

    const match = await matchesRepository.createOrGetMatch(
      u1.userId,
      u2.userId,
      new Date(Date.now() - 60_000)
    );

    const spotsRes = await requestJson(
      `/api/v1/dates/spots?matchId=${match.id}`,
      { token: u1.token }
    );
    assert.equal(spotsRes.status, 200);
  });

  it('supports Premium subscribe + boost, Edit Profile, Safety Center (contacts/SOS/block), and Settings/Delete', async () => {
    const userA = await createCompletedUser({
      name: 'Liam',
      gender: 'Man',
      interestedIn: 'Women',
    });
    const userB = await createCompletedUser({
      name: 'Nina',
      gender: 'Women',
      interestedIn: 'Men',
    });

    // Out-of-scope R1 paid subscribe & boost endpoints are isolated (410 Gone)
    const boostFail = await requestJson('/api/v1/premium/boost', {
      method: 'POST',
      token: userA.token,
    });
    assert.equal(boostFail.status, 410);
    assert.equal((boostFail.json.error as { code: string }).code, 'OUT_OF_SCOPE_R1');

    const subRes = await requestJson('/api/v1/premium/subscribe', {
      method: 'POST',
      token: userA.token,
      body: { plan: '3m' },
    });
    assert.equal(subRes.status, 410);
    assert.equal((subRes.json.error as { code: string }).code, 'OUT_OF_SCOPE_R1');

    // Edit profile prompts
    const editRes = await requestJson('/api/v1/profile/edit', {
      method: 'PATCH',
      token: userA.token,
      body: {
        about_me: {
          ...VALID_PROMPTS.about_me,
          occupation: 'Staff Engineer',
        },
      },
    });
    assert.equal(editRes.status, 200);

    // Safety Center: max 3 trusted contacts
    for (let i = 1; i <= 3; i += 1) {
      const addRes = await requestJson('/api/v1/safety/trusted-contacts', {
        method: 'POST',
        token: userA.token,
        body: {
          name: `Contact ${i}`,
          phone: `+91987654321${i}`,
          relation: 'Friend',
        },
      });
      assert.equal(addRes.status, 201);
      const token = (addRes.json.data as { consentToken?: string }).consentToken;
      if (token) {
        const confirmTc = await requestJson(`/api/v1/safety/trusted-contacts/confirm/${token}`);
        assert.equal(confirmTc.status, 200);
      }
    }
    const contact4 = await requestJson('/api/v1/safety/trusted-contacts', {
      method: 'POST',
      token: userA.token,
      body: {
        name: 'Contact 4',
        phone: '+919876543214',
        relation: 'Sibling',
      },
    });
    assert.equal(contact4.status, 400);

    // SOS
    const sosRes = await requestJson('/api/v1/safety/sos', {
      method: 'POST',
      token: userA.token,
      body: {
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
        notes: 'Need assistance',
      },
    });
    assert.equal(sosRes.status, 200);
    const sosData = sosRes.json.data as {
      deliveryStatus: string;
      trustedContactsCount: number;
      trustedContactsAlerted: unknown[];
    };
    assert.equal(sosData.deliveryStatus, 'DEV_LOGGED');
    assert.equal(sosData.trustedContactsCount, 3);
    assert.equal(sosData.trustedContactsAlerted.length, 0);

    // Report & block hides userB from userA's discover
    const blockRes = await requestJson('/api/v1/safety/report-block', {
      method: 'POST',
      token: userA.token,
      body: {
        targetUserId: userB.userId,
        reason: 'Spam',
        blockUser: true,
      },
    });
    assert.equal(blockRes.status, 200);

    const discAfterBlock = await requestJson('/api/v1/discover', {
      token: userA.token,
    });
    const remainingIds = (
      discAfterBlock.json.data as { profiles: Array<{ id: string }> }
    ).profiles.map((p) => p.id);
    assert.ok(!remainingIds.includes(userB.userId));

    // Unblock
    const unblockRes = await requestJson(
      `/api/v1/safety/blocked/${userB.userId}`,
      { method: 'DELETE', token: userA.token }
    );
    assert.equal(unblockRes.status, 200);

    // Pause & delete account
    const settingsRes = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: userA.token,
      body: { isPaused: true, privacy: { hideAge: true } },
    });
    assert.equal(settingsRes.status, 200);
    assert.equal((settingsRes.json.data as { isPaused: boolean }).isPaused, true);

    const reauthDelRes = await requestJson('/api/v1/auth/reauthenticate', {
      method: 'POST',
      token: userA.token,
      body: { action: 'DELETE_ACCOUNT', password: 'Password123!' },
    });
    assert.equal(reauthDelRes.status, 200);
    const reauthToken = (reauthDelRes.json.data as { reauthToken: string }).reauthToken;

    const deleteRes = await requestJson('/api/v1/settings/account', {
      method: 'DELETE',
      token: userA.token,
      body: { reauthToken },
    });
    assert.equal(deleteRes.status, 200);
    assert.equal((deleteRes.json.data as { deleted: boolean }).deleted, true);
  });
});
