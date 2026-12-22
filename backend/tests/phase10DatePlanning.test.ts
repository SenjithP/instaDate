import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createDateInviteSchema, respondDateInviteSchema } from '../src/modules/dates/dates.schemas.js';
import { initCache } from '../src/config/cache.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import { pendingOperationRepository } from '../src/modules/dates/pendingOperation.model.js';
import {
  reconcilePendingDateCreateOperation,
  expireStaleProposals,
  isTodayEveningAvailableServer,
} from '../src/modules/dates/dates.service.js';
import { datesRepository } from '../src/modules/dates/dates.repository.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import {
  buildGoogleDirectionsUrl,
  formatOpeningHoursLabel,
  mapGooglePlaceTypesToCategory,
  resetPlaceValidatorForTests,
  resetPlacesServiceForTests,
  setPlaceValidatorForTests,
  setPlacesServiceForTests,
  type SuggestedVenue,
} from '../src/modules/meetups/meetups.service.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';
import { BadRequestError } from '../src/utils/errors.js';

let server: Server;
let baseUrl = '';

const ORIGIN_LAT = 12.9716;
const ORIGIN_LNG = 77.5946;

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
  assert.match(res.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/);
  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  return { status: res.status, json };
}

async function createEligibleUser(
  tag: string,
  gender: 'Man' | 'Women',
  interestedIn: 'Men' | 'Women'
) {
  const email = `p10-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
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
    gender,
    interestedIn,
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

  await radarRepository.upsertLocation({
    userId: user.id,
    exactLat: ORIGIN_LAT,
    exactLng: ORIGIN_LNG,
    fuzzedLat: ORIGIN_LAT,
    fuzzedLng: ORIGIN_LNG,
    geohash: 'tdr1y',
    accuracyMeters: 20,
  });

  return {
    id: user.id,
    token: tokens.accessToken,
  };
}

const mockVenues: SuggestedVenue[] = [
  {
    placeId: 'gp-cafe-1',
    name: 'Third Wave Coffee',
    category: 'cafe',
    address: 'Church Street, Bengaluru',
    lat: 12.974,
    lng: 77.601,
    rating: 4.6,
    isOpenNow: true,
    hours: 'Open now · Closes 11:00 PM',
    accessibility: 'Wheelchair-accessible entrance',
    provider: 'google_places',
    verifiedStatus: 'VERIFIED',
  },
  {
    placeId: 'gp-park-2',
    name: 'Cubbon Park Pavilion',
    category: 'park',
    address: 'Kasturba Road, Bengaluru',
    lat: 12.976,
    lng: 77.593,
    rating: 4.7,
    isOpenNow: true,
    hours: 'Open 24 hours',
    accessibility: 'Step-free access',
    provider: 'google_places',
    verifiedStatus: 'VERIFIED',
  },
];

describe('Phase 10 — Date Planning (1.040–1.047)', () => {
  before(async () => {
    setPlaceValidatorForTests(async (placeId) => ({
      placeId,
      name: placeId === 'gp-park-2' ? 'Cubbon Park Pavilion' : 'Third Wave Coffee',
      address: 'Church Street, Bengaluru',
      lat: 12.974,
      lng: 77.601,
      provider: 'google_places',
      businessStatus: 'OPERATIONAL',
      openNow: true,
      hours: 'Open now',
    }));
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
    resetPlaceValidatorForTests();
    resetPlacesServiceForTests();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('fails closed when Google Places is unavailable and returns provider venues when available', async () => {
    const a = await createEligibleUser('places-a', 'Man', 'Women');
    const b = await createEligibleUser('places-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);

    setPlacesServiceForTests({
      async findPublicMidpointVenues() {
        throw new Error('GOOGLE_PLACES_API_KEY not configured');
      },
    });

    const failRes = await requestJson(
      `/api/v1/dates/spots?matchId=${match.id}&activity=Coffee`,
      { token: a.token }
    );
    assert.equal(failRes.status, 503);

    setPlacesServiceForTests({
      async findPublicMidpointVenues() {
        return mockVenues;
      },
    });

    const okRes = await requestJson(
      `/api/v1/dates/spots?matchId=${match.id}&activity=Coffee`,
      { token: a.token }
    );
    assert.equal(okRes.status, 200);
    const spots = (okRes.json.data as { spots: Array<Record<string, unknown>> }).spots;
    assert.equal(spots.length, 2);
    assert.equal(spots[0].provider, 'google_places');
    assert.equal(spots[0].address, 'Church Street, Bengaluru');
  });

  it('enforces PD-008 expiry, prevents self-approval, enforces PD-009 max 3 revisions, confirms, lists upcoming, and cancels safely', async () => {
    const a = await createEligibleUser('flow-a', 'Man', 'Women');
    const b = await createEligibleUser('flow-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);

    const futureIso = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const createRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        placeId: 'gp-cafe-1',
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.1,
        scheduledTime: 'Tomorrow 6:00 PM',
        scheduledFor: futureIso,
        mode: 'LATER',
        activity: 'Coffee',
        budgetTier: '$$',
        address: 'Church Street, Bengaluru',
        hours: 'Open now · Closes 11:00 PM',
        accessibility: 'Wheelchair-accessible entrance',
        lat: 12.974,
        lng: 77.601,
        provider: 'google_places',
      },
    });
    assert.equal(createRes.status, 201);
    const invite = (createRes.json.data as { dateInvite: Record<string, unknown> }).dateInvite;
    assert.equal(invite.status, 'PENDING');
    assert.equal(invite.proposerId, a.id);

    // Self-approval must be forbidden
    const selfAccept = await requestJson(`/api/v1/dates/${invite.id}/respond`, {
      method: 'PATCH',
      token: a.token,
      body: { action: 'ACCEPT', version: 1 },
    });
    assert.equal(selfAccept.status, 403);

    // 3 counterproposals allowed (PD-009), 4th rejected
    let currentVersion = 1;
    let currentActor = b.token;
    for (let rev = 1; rev <= 3; rev += 1) {
      const counterRes = await requestJson(
        `/api/v1/dates/${invite.id}/respond`,
        {
          method: 'PATCH',
          token: currentActor,
          body: {
            action: 'RESCHEDULE',
            version: currentVersion,
            scheduledTime: `Revised slot ${rev}`,
            scheduledFor: futureIso,
            budgetTier: '$$$',
          },
        }
      );
      assert.equal(counterRes.status, 200);
      const updated = (counterRes.json.data as { dateInvite: Record<string, unknown> }).dateInvite;
      assert.equal(updated.revisionCount, rev);
      currentVersion = Number(updated.version);
      currentActor = currentActor === b.token ? a.token : b.token;
    }

    const fourthCounter = await requestJson(
      `/api/v1/dates/${invite.id}/respond`,
      {
        method: 'PATCH',
        token: currentActor,
        body: {
          action: 'RESCHEDULE',
          version: currentVersion,
          scheduledTime: 'Fourth revision should fail',
        },
      }
    );
    assert.equal(fourthCounter.status, 400);

    // After 3rd counterproposal (from b -> a -> b), currentActor is a
    const acceptRes = await requestJson(
      `/api/v1/dates/${invite.id}/respond`,
      {
        method: 'PATCH',
        token: currentActor,
        body: { action: 'ACCEPT', version: currentVersion },
      }
    );
    assert.equal(acceptRes.status, 200);
    const accepted = (acceptRes.json.data as { dateInvite: Record<string, unknown> }).dateInvite;
    assert.equal(accepted.status, 'ACCEPTED');

    // Details & Upcoming Dates
    const detailsRes = await requestJson(`/api/v1/dates/${invite.id}`, {
      token: a.token,
    });
    assert.equal(detailsRes.status, 200);
    assert.equal((detailsRes.json.data as { bothApproved: boolean }).bothApproved, true);
    assert.equal((detailsRes.json.data as { dateModeActive: boolean }).dateModeActive, false);

    const upcomingRes = await requestJson('/api/v1/dates/upcoming', {
      token: a.token,
    });
    assert.equal(upcomingRes.status, 200);
    const upcoming = (upcomingRes.json.data as { dates: Array<Record<string, unknown>> }).dates;
    assert.equal(upcoming.some((d) => d.dateId === invite.id), true);

    const tcAdd = await requestJson('/api/v1/safety/trusted-contacts', {
      method: 'POST',
      token: a.token,
      body: { name: 'Safety Friend', phone: '+14155550192', relation: 'Friend' },
    });
    assert.equal(tcAdd.status, 201);
    const tcData = tcAdd.json.data as { contact: { id: string }; consentToken?: string };
    await requestJson(`/api/v1/safety/trusted-contacts/confirm/${tcData.consentToken}`);

    const shared = await requestJson('/api/v1/safety/share-date', {
      method: 'POST', token: a.token,
      body: { matchId: match.id, planId: upcoming.find(d => d.dateId === invite.id)?.planId,
        planVersion: accepted.version, spotName: 'Incorrect venue', scheduledTime: 'Incorrect time',
        recipientContactIds: [tcData.contact.id] },
    });
    assert.equal(shared.status, 201);
    const share = shared.json.data as { shareId: string; spotName: string };
    assert.equal(share.spotName, accepted.spotName);
    const link = '/api/v1/safety/share-date/' + share.shareId;
    assert.equal((await requestJson(link, { token: a.token })).status, 200);

    // Cancel Date removes from upcoming and keeps match ACTIVE
    const cancelRes = await requestJson(`/api/v1/dates/${invite.id}/cancel`, {
      method: 'POST',
      token: a.token,
    });
    assert.equal(cancelRes.status, 200);
    assert.equal((await requestJson(link, { token: a.token })).status, 410);

    const upcomingAfter = await requestJson('/api/v1/dates/upcoming', {
      token: a.token,
    });
    const datesAfter = (upcomingAfter.json.data as { dates: Array<Record<string, unknown>> }).dates;
    assert.equal(datesAfter.some((d) => d.dateId === invite.id), false);

    const matchAfter = await matchesRepository.findById(match.id);
    assert.equal(matchAfter?.status, 'PENDING_DATE');
  });

  it('restores every plan detail when the second counterproposal write fails', async () => {
    const a = await createEligibleUser('rollback-a', 'Man', 'Women');
    const b = await createEligibleUser('rollback-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);
    const create = await requestJson('/api/v1/dates/invite', {
      method: 'POST', token: a.token,
      body: { matchId: match.id, placeId: 'gp-cafe-1', spotName: 'Third Wave Coffee',
        scheduledTime: 'Tomorrow evening', scheduledFor: new Date(Date.now() + 36 * 3600000).toISOString(),
        activity: 'Coffee', budgetTier: '$$', mode: 'LATER' },
    });
    assert.equal(create.status, 201);
    const { dateInvite } = create.json.data as { dateInvite: { id: string; datePlanId: string } };
    const path = '/api/v1/dates/' + dateInvite.id + '/respond';
    const before = await datePlanRepository.findById(dateInvite.datePlanId);
    assert.ok(before);
    const write = datesRepository.transitionInviteAtomically;
    try {
      datesRepository.transitionInviteAtomically = async () => { throw new Error('interrupted invite update'); };
      const failed = await requestJson(path, { method: 'PATCH', token: b.token, body: {
        action: 'RESCHEDULE', version: 1, budgetTier: 'Free', activity: 'Walk',
        placeId: 'gp-park-2', spotName: 'Cubbon Park Pavilion', scheduledTime: 'In 1 hour',
        scheduledFor: new Date(Date.now() + 3600000).toISOString(),
      } });
      assert.equal(failed.status, 500);
    } finally {
      datesRepository.transitionInviteAtomically = write;
    }
    const restored = await datePlanRepository.findById(before.id);
    assert.ok(restored);
    assert.deepEqual({ ...restored, updatedAt: before.updatedAt }, before);
    const accepted = await requestJson(path, { method: 'PATCH', token: b.token,
      body: { action: 'ACCEPT', version: 1 } });
    assert.equal(accepted.status, 200);
    const confirmed = await datePlanRepository.findById(before.id);
    assert.equal(confirmed?.status, 'CONFIRMED');
    assert.deepEqual(confirmed?.venue, before.venue);
    assert.equal(confirmed?.budgetTier, before.budgetTier);
  });

  it('serializes competing proposal writes and safely retires an orphaned first version', async () => {
    const a = await createEligibleUser('race-a', 'Man', 'Women');
    const b = await createEligibleUser('race-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);
    const body = { clientProposalId: 'c9a77b5c-d671-47a9-a3a8-20d093a8b099', matchId: match.id,
      placeId: 'gp-park-2', spotName: 'Park', scheduledTime: 'In 1 hour',
      scheduledFor: new Date(Date.now() + 3600000).toISOString(), mode: 'NOW',
      activity: 'Walk', budgetTier: 'Free', timezoneOffsetMinutes: 0 };
    const send = () => requestJson('/api/v1/dates/invite', { method: 'POST', token: a.token, body });
    const original = datePlanRepository.createPlan;
    let calls = 0;
    try {
      datePlanRepository.createPlan = async (...args) => {
        if (++calls > 1) throw new Error('competing write must never reach the repository');
        await new Promise(resolve => setTimeout(resolve, 100));
        return original.apply(datePlanRepository, args);
      };
      assert.deepEqual((await Promise.all([send(), send()])).map(r => r.status), [201, 201]);
    } finally {
      datePlanRepository.createPlan = original;
    }
    assert.equal(calls, 1);
    const plan = await datePlanRepository.findActiveByMatchId(match.id);
    assert.ok(plan?.legacySourceId);
    const entityId = plan.legacySourceId;
    assert.ok(await datesRepository.findById(entityId));
    await datesRepository.deletePendingInviteById(entityId);
    const later = new Date(Date.now() + 180_000);
    const op = (await pendingOperationRepository.listOrphanedDateCreates(later))
      .find(item => item.entityId === entityId);
    assert.ok(op);
    assert.equal(op.status, 'RECONCILED');
    assert.equal(await reconcilePendingDateCreateOperation(op), 'RECONCILED_NONE');
    assert.equal((await datePlanRepository.findById(plan.id))?.status, 'CANCELLED');
    assert.equal((await matchesRepository.findById(match.id))?.status, 'PENDING_DATE');
    assert.equal((await pendingOperationRepository.listPending()).some(x => x.operationKey === op.operationKey), false);
    assert.equal((await pendingOperationRepository.listOrphanedDateCreates(later))
      .some(x => x.operationKey === op.operationKey), false);
  });

  it('resumes a partial proposal write once and validates offsets at both ends', async () => {
    const a = await createEligibleUser('resume-a', 'Man', 'Women');
    const b = await createEligibleUser('resume-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);
    const body = { clientProposalId: 'c9a77b5c-d671-47a9-a3a8-20d093a8b09b', matchId: match.id, placeId: 'gp-park-2', spotName: 'Park',
      scheduledTime: 'In 1 hour', scheduledFor: new Date(Date.now() + 3600000).toISOString(),
      mode: 'NOW', activity: 'Walk', budgetTier: 'Free', timezoneOffsetMinutes: -840 };
    for (const timezoneOffsetMinutes of [-840, -780, -330, 720, 721, -841]) {
      const valid = timezoneOffsetMinutes >= -840 && timezoneOffsetMinutes <= 720;
      assert.equal(createDateInviteSchema.safeParse({ ...body, timezoneOffsetMinutes }).success, valid);
      assert.equal(respondDateInviteSchema.safeParse({
        action: 'RESCHEDULE', budgetTier: '$', timezoneOffsetMinutes,
      }).success, valid);
    }
    const send = () => requestJson('/api/v1/dates/invite', { method: 'POST', token: a.token, body });
    const createPlan = datePlanRepository.createPlan;
    try {
      datePlanRepository.createPlan = async () => { throw new Error('write interrupted'); };
      assert.equal((await send()).status, 500);
    } finally { datePlanRepository.createPlan = createPlan; }
    const retried = await Promise.all([send(), send()]);
    assert.deepEqual(retried.map(result => result.status), [201, 201]);
    const updateMatch = matchesRepository.updateStatusIfActive;
    let replayWrites = 0;
    try {
      matchesRepository.updateStatusIfActive = async (...args) => {
        replayWrites++;
        return updateMatch.apply(matchesRepository, args);
      };
      assert.equal((await send()).status, 201);
      assert.equal(replayWrites, 0);
    } finally {
      matchesRepository.updateStatusIfActive = updateMatch;
    }
    const plans = await datePlanRepository.findByMatchId(match.id);
    assert.equal(plans.length, 1);
    assert.equal(plans[0]?.approvals[a.id]?.approved, true);
    const cancel = await requestJson('/api/v1/dates/' + plans[0]?.legacySourceId + '/respond',
      { method: 'PATCH', token: a.token, body: { action: 'CANCEL' } });
    assert.equal(cancel.status, 200);
    assert.equal((await send()).status, 409);
    body.clientProposalId = 'c3c69bba-7df4-4053-9fd3-40ee0d2fc6a6';
    assert.equal((await send()).status, 201);
    assert.equal((await datePlanRepository.findByMatchId(match.id)).length, 2);
  });

  it('expires stale PENDING proposals via expireStaleProposals while keeping match active', async () => {
    const a = await createEligibleUser('exp-a', 'Man', 'Women');
    const b = await createEligibleUser('exp-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);

    const createRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        placeId: 'gp-park-2',
        spotName: 'Cubbon Park Pavilion',
        spotCategory: 'Park',
        distanceKm: 0.9,
        scheduledTime: 'In 1 hour',
        scheduledFor: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        mode: 'NOW',
        activity: 'Walk',
        budgetTier: 'Free',
        provider: 'google_places',
      },
    });
    assert.equal(createRes.status, 201);
    const invite = (createRes.json.data as { dateInvite: Record<string, unknown> }).dateInvite;

    const plan = await datePlanRepository.findById(String(invite.datePlanId));
    assert.ok(plan);
    await datePlanRepository.transitionPlanAtomically({
      planId: plan.id,
      expectedVersion: plan.version,
      allowedStatuses: ['PROPOSED'],
      set: { expiresAt: new Date(Date.now() - 1000) },
    });

    const original = datesRepository.updateInvite;
    try {
      datesRepository.updateInvite = async () => { throw new Error('injected write interruption'); };
      assert.ok(await expireStaleProposals(new Date()) >= 1);
      assert.equal((await datePlanRepository.findById(plan.id))?.needsSync, true);
    } finally {
      datesRepository.updateInvite = original;
    }
    await expireStaleProposals(new Date());
    assert.equal((await datePlanRepository.findById(plan.id))?.needsSync, false);

    const reloaded = await datesRepository.findById(String(invite.id));
    assert.equal(reloaded?.status, 'EXPIRED');

    const matchAfter = await matchesRepository.findById(match.id);
    assert.equal(matchAfter?.status, 'PENDING_DATE');
  });

  it('rejects past dates, unverified venues, missing activity/budget, and allows rescheduling a confirmed date', async () => {
    const a = await createEligibleUser('strict-a', 'Man', 'Women');
    const b = await createEligibleUser('strict-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);

    const futureIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const pastIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();

    // Past date rejected
    const pastRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.1,
        scheduledTime: 'Yesterday',
        scheduledFor: pastIso,
        activity: 'Coffee',
        budgetTier: '$$',
        provider: 'google_places',
      },
    });
    assert.equal(pastRes.status, 400);

    // Unverified venue rejected (google_places without placeId or unknown provider)
    const unverifiedRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        spotName: 'Random Unverified Spot',
        spotCategory: 'Café',
        distanceKm: 1.1,
        scheduledTime: 'Tomorrow evening',
        scheduledFor: futureIso,
        activity: 'Coffee',
        budgetTier: '$$',
        provider: 'google_places',
      },
    });
    assert.equal(unverifiedRes.status, 400);

    // Missing activity/budget rejected
    const missingDetailsRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.1,
        scheduledTime: 'Tomorrow evening',
        scheduledFor: futureIso,
        provider: 'google_places',
      },
    });
    assert.equal(missingDetailsRes.status, 400);

    // Valid invite -> accept -> reschedule confirmed date in-place
    const createRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        placeId: 'gp-cafe-1',
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.1,
        scheduledTime: 'Tomorrow evening',
        scheduledFor: futureIso,
        activity: 'Coffee',
        budgetTier: '$$',
        provider: 'google_places',
      },
    });
    assert.equal(createRes.status, 201);
    const invite = (createRes.json.data as { dateInvite: { id: string; version: number } }).dateInvite;

    const acceptRes = await requestJson(`/api/v1/dates/${invite.id}/respond`, {
      method: 'PATCH',
      token: b.token,
      body: { action: 'ACCEPT', version: invite.version },
    });
    assert.equal(acceptRes.status, 200);

    // Either participant can reschedule a confirmed date, resetting mutual approval
    const reschedRes = await requestJson(`/api/v1/dates/${invite.id}/respond`, {
      method: 'PATCH',
      token: a.token,
      body: {
        action: 'RESCHEDULE',
        version: invite.version,
        rescheduleConfirmed: true,
        scheduledTime: 'This weekend',
        scheduledFor: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
        budgetTier: '$$$',
      },
    });
    assert.equal(reschedRes.status, 200);
    const reschedInvite = (reschedRes.json.data as { dateInvite: { status: string; version: number } }).dateInvite;
    assert.equal(reschedInvite.status, 'RESCHEDULED');
    assert.equal(reschedInvite.version, 2);

    const detailsRes = await requestJson(`/api/v1/dates/${invite.id}`, { token: a.token });
    assert.equal((detailsRes.json.data as { bothApproved: boolean }).bothApproved, false);
  });

  it('rejects manual provider and client-supplied venue data fallback', async () => {
    const a = await createEligibleUser('sec-a', 'Man', 'Women');
    const b = await createEligibleUser('sec-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);

    const futureIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    // Test 1: Manual provider should be rejected
    const manualRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.1,
        scheduledTime: 'Tomorrow evening',
        scheduledFor: futureIso,
        activity: 'Coffee',
        budgetTier: '$$',
        provider: 'manual',
        placeId: 'gp-cafe-1',
      },
    });
    assert.equal(manualRes.status, 400);
    assert.equal(manualRes.json.error?.code, 'UNVERIFIED_VENUE');

    // Test 2: No provider with placeId should work (defaults to google_places after validation)
    // But the schema now requires explicit provider: 'google_places' or undefined
    // Let's test without provider (should work since placeId validates)
    const validRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        placeId: 'gp-cafe-1',
        spotName: 'Third Wave Coffee',
        spotCategory: 'Café',
        distanceKm: 1.1,
        scheduledTime: 'Tomorrow evening',
        scheduledFor: futureIso,
        activity: 'Coffee',
        budgetTier: '$$',
        // no provider specified
      },
    });
    assert.equal(validRes.status, 201);
    const invite = (validRes.json.data as { dateInvite: Record<string, unknown> }).dateInvite;
    // Provider should be google_places from verified place
    assert.equal(invite.provider, 'google_places');
  });

  it('derives venue category and distance authoritatively on create and counterproposal, rejecting invalid Place IDs and post-6PM Today evening', async () => {
    const a = await createEligibleUser('authz-a', 'Man', 'Women');
    const b = await createEligibleUser('authz-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);

    // 1. Invalid Place ID rejected cleanly
    setPlaceValidatorForTests(async () => {
      throw new BadRequestError('Venue not found', 'PLACE_NOT_FOUND');
    });
    const badPlaceRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        placeId: 'invalid-place-id',
        spotName: 'Ghost Venue',
        spotCategory: 'Café',
        distanceKm: 1.0,
        scheduledTime: 'Tomorrow evening',
        scheduledFor: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        activity: 'Coffee',
        budgetTier: '$$',
      },
    });
    assert.equal(badPlaceRes.status, 400);

    // Restore verified place validator returning cafe at exact origin (distance <= 0.1 km)
    setPlaceValidatorForTests(async (placeId: string) => ({
      placeId,
      name: placeId === 'gp-park-1' ? 'Cubbon Park' : 'Third Wave Coffee',
      address: 'Church Street, Bengaluru',
      category: placeId === 'gp-park-1' ? 'park' : 'cafe',
      lat: ORIGIN_LAT,
      lng: ORIGIN_LNG,
      provider: 'google_places',
      businessStatus: 'OPERATIONAL',
      openNow: true,
    }));

    // 2. Client submits invented category + 99 km distance -> overridden by backend verified category & distance
    const futureIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const createRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        placeId: 'gp-cafe-1',
        spotName: 'Third Wave Coffee',
        spotCategory: 'Helicopter Pad',
        distanceKm: 99,
        scheduledTime: 'Tomorrow evening',
        scheduledFor: futureIso,
        activity: 'Coffee',
        budgetTier: '$$',
      },
    });
    assert.equal(createRes.status, 201);
    const createdInvite = (createRes.json.data as { dateInvite: Record<string, unknown> }).dateInvite;
    assert.equal(createdInvite.spotCategory, 'Café');
    assert.notEqual(createdInvite.distanceKm, 99);
    assert.ok(Number(createdInvite.distanceKm) <= 0.2);

    // 3. Counterproposal with invented category + 99 km distance -> also overridden
    const counterRes = await requestJson(`/api/v1/dates/${createdInvite.id as string}/respond`, {
      method: 'PATCH',
      token: b.token,
      body: {
        action: 'RESCHEDULE',
        version: 1,
        placeId: 'gp-park-1',
        spotName: 'Cubbon Park',
        spotCategory: 'Space Station',
        distanceKm: 99,
        scheduledTime: 'Tomorrow afternoon',
        scheduledFor: futureIso,
      },
    });
    assert.equal(counterRes.status, 200);
    const counteredInvite = (counterRes.json.data as { dateInvite: Record<string, unknown> }).dateInvite;
    assert.equal(counteredInvite.spotCategory, 'Park walk');
    assert.notEqual(counteredInvite.distanceKm, 99);

    // 4. Scheduling cutoff boundary: 17:59 available, 18:00 unavailable
    assert.equal(isTodayEveningAvailableServer(new Date(2026, 11, 20, 17, 59, 59)), true);
    assert.equal(isTodayEveningAvailableServer(new Date(2026, 11, 20, 18, 0, 0)), false);
  });

  it('rejects private/residential addresses, respects user-local timezone cutoff, and builds hours & directions', async () => {
    const a = await createEligibleUser('priv-a', 'Man', 'Women');
    const b = await createEligibleUser('priv-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);

    // 1. Private/residential & unsupported types return null (never default to cafe)
    assert.equal(mapGooglePlaceTypesToCategory(['street_address', 'premise']), null);
    assert.equal(mapGooglePlaceTypesToCategory(['subpremise', 'route']), null);
    assert.equal(mapGooglePlaceTypesToCategory(['point_of_interest']), null);
    assert.equal(mapGooglePlaceTypesToCategory([]), null);
    assert.equal(mapGooglePlaceTypesToCategory(['cafe', 'point_of_interest']), 'cafe');

    // 2. Private address Place ID rejected by /api/v1/dates/invite with UNVERIFIED_VENUE
    setPlaceValidatorForTests(async (placeId: string) => ({
      placeId,
      name: '42 Private Residence',
      address: '42 Residential Lane',
      types: ['street_address', 'premise'],
      lat: ORIGIN_LAT,
      lng: ORIGIN_LNG,
      provider: 'google_places',
    }));

    const privateRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        placeId: 'gp-private-home',
        spotName: '42 Private Residence',
        scheduledTime: 'Tomorrow evening',
        scheduledFor: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        activity: 'Coffee',
        budgetTier: '$$',
      },
    });
    assert.equal(privateRes.status, 400);
    assert.equal((privateRes.json.error as { code: string }).code, 'UNVERIFIED_VENUE');

    // 3. User-local timezone cutoff consistency (12:00 UTC is 12:00 UTC+0 [ok] vs 19:00 UTC+7 [cutoff])
    const noonUtc = new Date('2026-12-20T12:00:00.000Z');
    assert.equal(isTodayEveningAvailableServer(noonUtc, 0), true);
    assert.equal(isTodayEveningAvailableServer(noonUtc, -420), false);

    // 4. Opening hours & directions URL formatting
    const weekdayText = [
      'Monday: 8:00 AM – 10:00 PM',
      'Tuesday: 8:00 AM – 10:00 PM',
      'Wednesday: 8:00 AM – 10:00 PM',
      'Thursday: 8:00 AM – 10:00 PM',
      'Friday: 8:00 AM – 11:00 PM',
      'Saturday: 9:00 AM – 11:00 PM',
      'Sunday: 9:00 AM – 9:00 PM',
    ];
    const hoursLabel = formatOpeningHoursLabel(true, weekdayText, noonUtc);
    assert.ok(hoursLabel?.includes('Open now'));
    assert.ok(hoursLabel?.includes('Sunday: 9:00 AM – 9:00 PM'));
    assert.match(formatOpeningHoursLabel(undefined, weekdayText,
      new Date('2026-12-20T23:30:00Z'), 330) ?? '', /Monday/);
    const dirUrl = buildGoogleDirectionsUrl(12.9716, 77.5946, 'gp-cafe-1', 'Third Wave Coffee');
    assert.ok(dirUrl.includes('destination_place_id=gp-cafe-1'));
  });
});
