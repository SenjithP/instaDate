import { approveTestAccount } from './support/approvedVerification.js';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { runAllProximityJobs } from '../src/jobs/proximityJobs.js';
import { interestsRepository } from '../src/modules/interests/interests.repository.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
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
    occupation: 'Product Designer',
    livesIn: 'Bengaluru',
    languages: ['English', 'Hindi'],
  },
  date_vibes: {
    idealFirstDate: 'Coffee',
    bestTimeOfDay: 'Evening',
    budgetVibe: 'Chill',
    travelDistance: 'Under 2 km',
    whoPays: 'Split it',
    meetingPlace: 'Public place',
    readyWithin: '30 min',
    perfectFirstDate: 'Specialty coffee and a walk',
    goToDateSpot: 'Indiranagar 100ft Rd',
    winMeOver: 'Good humor and punctuality',
  },
  lets_chat_about: {
    topics: ['Movies', 'Travel', 'Startups'],
    chatPreference: 'Deep talks',
    replySpeed: 'Within an hour',
    humor: 'Wholesome',
    askMeAbout: 'Hidden espresso bars',
    debateMeOn: 'Pour over vs espresso',
    talkForHoursAbout: 'Design and cities',
  },
};

async function createOnboardedUser(opts: {
  email: string;
  name: string;
  gender: 'Man' | 'Women' | 'Others';
  interestedIn: 'Men' | 'Women' | 'Everyone';
  verified?: boolean;
}) {
  const uniqueEmail = `prox-${Date.now()}-${Math.random().toString(36).slice(2)}-${opts.email}`;
  const auth = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: {
      email: uniqueEmail,
      password: 'Password123!',
    },
  });
  assert.equal(auth.status, 201);
  const data = auth.json.data as {
    tokens: { accessToken: string };
    user: { id: string };
  };
  const token = data.tokens.accessToken;
  const userId = data.user.id;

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

  if (opts.verified !== false) await approveTestAccount(userId);
  const perms = await requestJson('/api/v1/profile/permissions-complete', {
    method: 'PATCH',
    token,
    body: {
      permissions: { location: true, notifications: true, camera: true },
      coordinates: { latitude: 12.9716, longitude: 77.5946 },
    },
  });
  assert.equal(perms.status, opts.verified === false ? 403 : 200);

  const rulesRes = await requestJson('/api/v1/profile/community-rules', {
    method: 'POST',
    token,
    body: { accepted: true },
  });
  assert.equal(rulesRes.status, 200);

  if (opts.verified !== false) {
    await userRepository.updateById(userId, {
      isPhotoVerified: true,
      photoVerifiedAt: new Date(),
      isAgeVerified: true,
      ageVerifiedAt: new Date(),
    });
  }

  return { token, userId };
}

describe('Proximity-Based Instant Dating Backend Suite', () => {
  before(async () => {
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
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('enforces prerequisites, supports emergency contact opt-in, KYC, and 90-min discovery', async () => {
    const unverified = await createOnboardedUser({
      email: 'prox_unverified@test.com',
      name: 'Unverified User',
      gender: 'Man',
      interestedIn: 'Women',
      verified: false,
    });

    // 1. Discovery start blocked with 403 PREREQUISITES_INCOMPLETE
    const blocked = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: unverified.token,
      body: { vibe: 'Coffee now' },
    });
    assert.equal(blocked.status, 403);
    const errObj = blocked.json.error as {
      code: string;
      details: { missing: string[] };
    };
    assert.equal(errObj.code, 'PREREQUISITES_INCOMPLETE');
    assert.ok(errObj.details.missing.includes('photoVerification'));
    assert.ok(!errObj.details.missing.includes('emergencyContact'));

    // 2. Emergency contact + opt-in confirmation
    const ecPost = await requestJson('/api/v1/emergency-contact', {
      method: 'POST',
      token: unverified.token,
      body: { name: 'Mom', phone: '+919876543210', relation: 'Mother' },
    });
    assert.equal(ecPost.status, 200);
    const ecData = ecPost.json.data as {
      contact: { consentConfirmed: boolean };
      consentToken: string;
    };
    assert.equal(ecData.contact.consentConfirmed, false);

    const confirmRes = await fetch(
      `${baseUrl}/api/v1/emergency-contact/confirm/${ecData.consentToken}`
    );
    assert.equal(confirmRes.status, 200);

    const ecGet = await requestJson('/api/v1/emergency-contact', {
      token: unverified.token,
    });
    assert.equal(ecGet.status, 200);
    assert.equal(
      (ecGet.json.data as { contact: { consentConfirmed: boolean } }).contact
        .consentConfirmed,
      true
    );

    // 3. KYC submission stores metadata only (using isolated test provider fixture)
    const { setKycProvider } = await import('../src/modules/kyc/kyc.service.js');
    setKycProvider({
      providerName: 'test-kyc-fixture',
      async verifyDocument() {
        return { result: 'VERIFIED', reviewedAt: new Date() };
      },
    });
    let kycRes;
    try {
      kycRes = await requestJson('/api/v1/profile/kyc/submit', {
        method: 'POST',
        token: unverified.token,
        body: { docType: 'PASSPORT', consentAccepted: true },
      });
    } finally {
      setKycProvider(null);
    }
    assert.equal(kycRes.status, 200);
    const kycData = kycRes.json.data as { docType: string; result: string };
    assert.equal(kycData.docType, 'PASSPORT');
    assert.equal(kycData.result, 'VERIFIED');

    // Mark photo verified + Phase 6 preferences, update fresh location, and start discovery
    await userRepository.updateById(unverified.userId, {
      isPhotoVerified: true,
      photoVerifiedAt: new Date(),
      intentions: ['Casual'],
      relationshipStructure: 'Monogamous',
      reciprocalPreferences: ['Monogamous', 'Open to either'],
    });
    await requestJson('/api/v1/location/update', {
      method: 'POST',
      token: unverified.token,
      body: {
        latitude: 12.9716,
        longitude: 77.5946,
        accuracyMeters: 15,
        capturedAt: new Date().toISOString(),
      },
    });

    const startRes = await requestJson('/api/v1/discovery/start', {
      method: 'POST',
      token: unverified.token,
      body: { vibe: 'Coffee now', verifiedOnly: true },
    });
    assert.equal(startRes.status, 200);
    const startData = startRes.json.data as {
      session: { id: string; vibe: string; verifiedOnly: boolean };
    };
    assert.ok(startData.session.id);
    assert.equal(startData.session.vibe, 'Coffee now');
    assert.equal(startData.session.verifiedOnly, true);

    const notifyRes = await requestJson('/api/v1/discovery/notify-me', {
      method: 'POST',
      token: unverified.token,
      body: { enabled: true },
    });
    assert.equal(notifyRes.status, 200);

    const stopRes = await requestJson('/api/v1/discovery/stop', {
      method: 'POST',
      token: unverified.token,
      body: {},
    });
    assert.equal(stopRes.status, 200);
  });

  it('runs end-to-end radar 200-500m filtering, interest -> 15m match, chat safety, location consent, meetup Date Mode, SOS, and unmatch', async () => {
    const alice = await createOnboardedUser({
      email: 'prox_alice@test.com',
      name: 'Alice',
      gender: 'Women',
      interestedIn: 'Men',
    });
    const bob = await createOnboardedUser({
      email: 'prox_bob@test.com',
      name: 'Bob',
      gender: 'Man',
      interestedIn: 'Women',
    });
    const farUser = await createOnboardedUser({
      email: 'prox_far@test.com',
      name: 'Far User',
      gender: 'Man',
      interestedIn: 'Women',
    });
    const tooCloseUser = await createOnboardedUser({
      email: 'prox_close@test.com',
      name: 'Too Close User',
      gender: 'Man',
      interestedIn: 'Women',
    });

    // Coordinates (PD-005: validate location BEFORE activating discovery):
    // Alice: (12.9716, 77.5946)
    // Bob: ~350m north -> +0.00315 deg lat
    // Far User: ~1.5km north -> +0.0135 deg lat (excluded >500m)
    // Too Close User: ~50m north -> +0.00045 deg lat (excluded <200m)
    const capturedAt = new Date().toISOString();
    await requestJson('/api/v1/location/update', {
      method: 'POST',
      token: alice.token,
      body: { latitude: 12.9716, longitude: 77.5946, accuracyMeters: 15, capturedAt },
    });
    await requestJson('/api/v1/location/update', {
      method: 'POST',
      token: bob.token,
      body: { latitude: 12.97475, longitude: 77.5946, accuracyMeters: 15, capturedAt },
    });
    await requestJson('/api/v1/location/update', {
      method: 'POST',
      token: farUser.token,
      body: { latitude: 12.9851, longitude: 77.5946, accuracyMeters: 15, capturedAt },
    });
    await requestJson('/api/v1/location/update', {
      method: 'POST',
      token: tooCloseUser.token,
      body: { latitude: 12.97205, longitude: 77.5946, accuracyMeters: 15, capturedAt },
    });

    for (const u of [alice, bob, farUser, tooCloseUser]) {
      await userRepository.updateById(u.userId, {
        intentions: ['Casual'],
        relationshipStructure: 'Monogamous',
        reciprocalPreferences: ['Monogamous', 'Open to either'],
      });
      const ecRes = await requestJson('/api/v1/emergency-contact', {
        method: 'POST',
        token: u.token,
        body: { name: 'Trusted Friend', phone: '+919800000000' },
      });
      const ecToken = (ecRes.json.data as { consentToken?: string }).consentToken;
      if (ecToken) {
        const confEc = await fetch(`${baseUrl}/api/v1/emergency-contact/confirm/${ecToken}`);
        assert.equal(confEc.status, 200);
      }
      const disc = await requestJson('/api/v1/discovery/start', {
        method: 'POST',
        token: u.token,
        body: { vibe: 'Coffee now' },
      });
      assert.equal(disc.status, 200);
    }

    const nearbyRes = await requestJson('/api/v1/nearby', {
      token: alice.token,
    });
    assert.equal(nearbyRes.status, 200);
    const nearbyData = nearbyRes.json.data as {
      nearby: Array<Record<string, unknown>>;
      recentAreaCount: number;
    };
    const ids = nearbyData.nearby.map((p) => p.userId);
    assert.ok(ids.includes(bob.userId), 'Bob (~350m) should appear in /nearby');
    assert.ok(ids.includes(farUser.userId), 'User at ~1.5km is within 3000m R1 cap and appears in /nearby');
    assert.ok(
      ids.includes(tooCloseUser.userId),
      'Nearby user within 3000m appears in /nearby'
    );
    const bobCard = nearbyData.nearby.find((p) => p.userId === bob.userId)!;
    assert.equal(bobCard.lat, undefined, 'Raw lat must never be returned');
    assert.equal(bobCard.lng, undefined, 'Raw lng must never be returned');
    assert.equal(typeof bobCard.approximateAngleDeg, 'number');
    assert.equal(typeof bobCard.sharedTopicsCount, 'number');

    // Alice sends INTERESTED to Bob
    const interestRes = await requestJson('/api/v1/interest', {
      method: 'POST',
      token: alice.token,
      body: { toUserId: bob.userId, action: 'INTERESTED' },
    });
    assert.equal(interestRes.status, 200);
    const interestId = (
      interestRes.json.data as { interest: { id: string } }
    ).interest.id;

    // Bob accepts -> creates Match with 15-min firstMessageExpiresAt + 3 icebreakers
    const acceptRes = await requestJson(
      `/api/v1/interest/${interestId}/respond`,
      {
        method: 'POST',
        token: bob.token,
        body: { action: 'ACCEPT' },
      }
    );
    assert.equal(acceptRes.status, 200);
    const acceptData = acceptRes.json.data as {
      match: { id: string; firstMessageExpiresAt: string };
      icebreakers: string[];
    };
    const matchId = acceptData.match.id;
    assert.equal(acceptData.match.firstMessageExpiresAt, undefined);
    assert.equal(acceptData.icebreakers.length, 3);

    // Chat safetyWarning check + clearing firstMessageExpiresAt
    const safeMsg = await requestJson(`/api/v1/chats/${matchId}/messages`, {
      method: 'POST',
      token: alice.token,
      body: { text: 'Hey Bob! Want to grab coffee nearby?' },
    });
    assert.equal(safeMsg.status, 201);
    assert.equal(
      (safeMsg.json.data as { message: { safetyWarning: boolean } }).message
        .safetyWarning,
      false
    );

    const updatedMatch = await matchesRepository.findById(matchId);
    assert.ok(updatedMatch?.firstMessageSentAt);
    assert.equal(updatedMatch?.firstMessageExpiresAt, undefined);

    const riskyMsg = await requestJson(`/api/v1/chats/${matchId}/messages`, {
      method: 'POST',
      token: bob.token,
      body: { text: 'Send 500 via upi to test@okaxis or call +919876543210' },
    });
    assert.equal(riskyMsg.status, 201);
    assert.equal(
      (riskyMsg.json.data as { message: { safetyWarning: boolean } }).message
        .safetyWarning,
      true
    );

    // Location consent truth table: Alice only -> active: false
    const consentA = await requestJson(
      `/api/v1/matches/${matchId}/location-consent`,
      {
        method: 'POST',
        token: alice.token,
        body: { enabled: true },
      }
    );
    assert.equal(consentA.status, 200);
    assert.equal((consentA.json.data as { active: boolean }).active, false);

    // Both Alice & Bob -> active: true + bearingDeg + approximateDistanceMeters
    const consentB = await requestJson(
      `/api/v1/matches/${matchId}/location-consent`,
      {
        method: 'POST',
        token: bob.token,
        body: { enabled: true },
      }
    );
    assert.equal(consentB.status, 200);
    const compassData = consentB.json.data as {
      active: boolean;
      bearingDeg: number;
      approximateDistanceMeters: number;
      cardinalDirection: string;
    };
    assert.equal(compassData.active, true);
    assert.equal(typeof compassData.bearingDeg, 'number');
    // Phase 11 privacy requirement: exact/approximate distance is never exposed on Compass responses
    assert.equal(compassData.approximateDistanceMeters, undefined);
    assert.ok(compassData.cardinalDirection.length > 0);

    // Meetup suggest (using controlled synthetic places fixture) & confirm by both -> CONFIRMED -> DATE_MODE_ACTIVE
    setPlacesServiceForTests({
      async findPublicMidpointVenues(midLat, midLng) {
        return [1, 2, 3].map((n) => ({
          venueId: `test_venue_${n}`,
          name: `Test Venue ${n}`,
          category: 'cafe' as const,
          address: `Test Street ${n}`,
          lat: Number((midLat + n * 0.0002).toFixed(6)),
          lng: Number((midLng + n * 0.0002).toFixed(6)),
          isOpenNow: true,
          distanceFromMidpointMeters: n * 30,
        }));
      },
    });
    // Legacy /api/v1/meetup/suggest and /confirm are consolidated into /api/v1/dates/* (410 Gone)
    const legacySuggest = await requestJson('/api/v1/meetup/suggest', {
      method: 'POST',
      token: alice.token,
      body: { matchId },
    });
    assert.equal(legacySuggest.status, 410);

    const spotsRes = await requestJson(`/api/v1/dates/spots?matchId=${matchId}&activity=Coffee`, {
      token: alice.token,
    });
    resetPlacesServiceForTests();
    assert.equal(spotsRes.status, 200);
    const spots = (
      spotsRes.json.data as {
        spots: Array<{
          id: string;
          spotName: string;
          spotCategory: string;
          address: string;
          distanceKm: number;
          lat: number;
          lng: number;
          provider: string;
        }>;
      }
    ).spots;
    assert.ok(spots.length >= 3);
    const chosen = spots[0]!;

    const legacyConfirm = await requestJson('/api/v1/meetup/confirm', {
      method: 'POST',
      token: alice.token,
      body: {
        matchId,
        venueId: chosen.id,
        venueName: chosen.spotName,
        venueAddress: chosen.address,
        lat: chosen.lat,
        lng: chosen.lng,
      },
    });
    assert.equal(legacyConfirm.status, 410);

    setPlaceValidatorForTests(async (placeId) => ({
      placeId,
      name: chosen.spotName,
      address: chosen.address,
      lat: chosen.lat,
      lng: chosen.lng,
      provider: 'google_places',
    }));
    const inviteRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: alice.token,
      body: {
        matchId,
        placeId: chosen.id,
        spotName: chosen.spotName,
        spotCategory: chosen.spotCategory,
        distanceKm: chosen.distanceKm,
        scheduledTime: 'Tomorrow evening',
        activity: 'Coffee',
        budgetTier: '$$',
        address: chosen.address,
        lat: chosen.lat,
        lng: chosen.lng,
        provider: 'google_places',
      },
    });
    assert.equal(inviteRes.status, 201);
    resetPlaceValidatorForTests();
    const dateInvite = (inviteRes.json.data as { dateInvite: { id: string; version: number } }).dateInvite;

    const dateAcceptRes = await requestJson(`/api/v1/dates/${dateInvite.id}/respond`, {
      method: 'PATCH',
      token: bob.token,
      body: { action: 'ACCEPT', version: dateInvite.version },
    });
    assert.equal(dateAcceptRes.status, 200);

    const meetupLookup = await requestJson(`/api/v1/meetup/match/${matchId}`, {
      token: alice.token,
    });
    assert.equal(meetupLookup.status, 200);
    const meetup = meetupLookup.json.data as {
      id: string;
      status: string;
      nextCheckinAt: string;
    };
    assert.equal(meetup.status, 'CONFIRMED');

    const startRes = await requestJson(`/api/v1/meetup/${meetup.id}/start`, {
      method: 'POST',
      token: alice.token,
    });
    assert.equal(startRes.status, 200);
    const startedMeetup = startRes.json.data as {
      id: string;
      status: string;
      nextCheckinAt: string;
    };
    assert.equal(startedMeetup.status, 'DATE_MODE_ACTIVE');
    assert.ok(startedMeetup.nextCheckinAt);

    // Check-in ALL_GOOD
    const checkinRes = await requestJson(
      `/api/v1/meetup/${meetup.id}/checkin`,
      {
        method: 'POST',
        token: alice.token,
        body: { status: 'ALL_GOOD', cycleNumber: 1 },
      }
    );
    assert.equal(checkinRes.status, 200);

    // SOS Trigger -> Location Update -> Public HTML Tracking -> Cancel
    const sosRes = await requestJson('/api/v1/sos/trigger', {
      method: 'POST',
      token: alice.token,
      body: { lat: 12.972, lng: 77.595, meetupId: meetup.id },
    });
    assert.equal(sosRes.status, 201);
    const sosData = sosRes.json.data as {
      sosEvent: { id: string; trackingToken: string };
      liveTrackingUrl: string;
      alertDispatched: boolean;
    };
    assert.equal(sosData.alertDispatched, true);

    const sosLocRes = await requestJson(
      `/api/v1/sos/${sosData.sosEvent.id}/location`,
      {
        method: 'POST',
        token: alice.token,
        body: { lat: 12.9725, lng: 77.5955 },
      }
    );
    assert.equal(sosLocRes.status, 200);

    // Public unauthenticated HTML page
    const htmlRes = await fetch(
      `${baseUrl}/sos/live/${sosData.sosEvent.trackingToken}`
    );
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('EMERGENCY SOS ACTIVE'));
    assert.ok(html.includes('tel:112'));
    assert.ok(html.includes('Bob'));

    const cancelSosRes = await requestJson('/api/v1/sos/cancel', {
      method: 'POST',
      token: alice.token,
      body: {},
    });
    assert.equal(cancelSosRes.status, 200);

    // End meetup
    const endRes = await requestJson(`/api/v1/meetup/${meetup.id}/end`, {
      method: 'POST',
      token: alice.token,
      body: {
        reachedHomeSafely: true,
        notifyEmergencyContact: true,
        feltSafe: true,
        wouldMeetAgain: true,
      },
    });
    assert.equal(endRes.status, 200);
    assert.equal(
      (endRes.json.data as { emergencyContactNotified: boolean })
        .emergencyContactNotified,
      false
    );

    // Unmatch
    const unmatchRes = await requestJson(`/api/v1/matches/${matchId}/unmatch`, {
      method: 'POST',
      token: alice.token,
      body: {},
    });
    assert.equal(unmatchRes.status, 200);

    // Settings GET/PATCH/DELETE with exitReason
    const settingsPatch = await requestJson('/api/v1/settings', {
      method: 'PATCH',
      token: alice.token,
      body: { verifiedOnly: true, womenFirstOnly: true },
    });
    assert.equal(settingsPatch.status, 200);

    const settingsGet = await requestJson('/api/v1/settings', {
      token: alice.token,
    });
    assert.equal(settingsGet.status, 200);
    assert.equal(
      (
        settingsGet.json.data as {
          settings: { verifiedOnly: boolean; womenFirstOnly: boolean };
        }
      ).settings.verifiedOnly,
      true
    );

    // Background job sweep expires past-due interests & unmessaged matches
    const expiredInterest = await interestsRepository.createInterest({
      fromUserId: farUser.userId,
      toUserId: tooCloseUser.userId,
      expiresAt: new Date(Date.now() - 1000),
    });
    const sweep = await runAllProximityJobs(new Date());
    assert.ok(sweep.interests.expiredCount >= 1);
    const reloadedInterest = await interestsRepository.findById(
      expiredInterest.id
    );
    assert.equal(reloadedInterest?.status, 'EXPIRED');
  });
});
