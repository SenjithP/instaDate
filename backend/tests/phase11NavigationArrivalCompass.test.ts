import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { initCache } from '../src/config/cache.js';
import { DateInviteModel } from '../src/modules/dates/dateInvite.model.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import { datesService } from '../src/modules/dates/dates.service.js';
import { GoogleRoutesService, routesService } from '../src/modules/dates/routing.service.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import {
  resetPlaceValidatorForTests,
  setPlaceValidatorForTests,
} from '../src/modules/meetups/meetups.service.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { UserLiveLocationModel } from '../src/modules/radar/radar.model.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';

let mongod: MongoMemoryServer;
let server: Server;
let baseUrl = '';

const ORIG_LAT = 12.9716;
const ORIG_LNG = 77.5946;

async function requestJson(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, json: text ? (JSON.parse(text) as Record<string, unknown>) : {} };
}

async function createEligibleUser(tag: string, gender: 'Man' | 'Women', interestedIn: 'Men' | 'Women') {
  const email = `p11-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  assert.equal(reg.status, 201);
  const data = reg.json.data as { tokens: { accessToken: string }; user: { id: string } };
  await userRepository.updateById(data.user.id, {
    displayName: `User ${tag}`,
    dateOfBirth: '1995-05-10',
    gender,
    interestedIn,
    isProfileComplete: true,
    isPhotoVerified: true,
    isAgeVerified: true,
    isOnboardingComplete: true,
    onboardingStep: 'ONBOARDING_COMPLETED',
    communityRulesAcceptedAt: new Date(),
  });
  await radarRepository.upsertLocation({
    userId: data.user.id,
    exactLat: ORIG_LAT,
    exactLng: ORIG_LNG,
    fuzzedLat: ORIG_LAT,
    fuzzedLng: ORIG_LNG,
    geohash: 'tdr1y',
    accuracyMeters: 15,
    capturedAt: new Date(),
    updatedAt: new Date(),
  });
  return { id: data.user.id, token: data.tokens.accessToken };
}

describe('Phase 11 — Directions, Independent Arrival Status & Compass Privacy (isolated MongoDB)', () => {
  const origComputeRoute = routesService.computeRoute.bind(routesService);

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([
      UserModel.init(),
      MatchModel.init(),
      DateInviteModel.init(),
      DatePlanModel.init(),
      UserLiveLocationModel.init(),
    ]);
    initCache();
    setPlaceValidatorForTests(async (placeId: string) => ({
      placeId,
      name: 'Third Wave Coffee',
      address: 'Church Street, Bengaluru',
      category: 'cafe',
      lat: 12.975,
      lng: 77.605,
      provider: 'google_places',
      businessStatus: 'OPERATIONAL',
      openNow: true,
    }));

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    routesService.computeRoute = origComputeRoute;
    resetPlaceValidatorForTests();
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('11A/11B: enforces confirmed-plan gate for Directions & Arrival, parses query params, and persists per-user Arrival Status independently', async () => {
    const a = await createEligibleUser('dir-a', 'Man', 'Women');
    const b = await createEligibleUser('dir-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);

    const futureIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const createRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: a.token,
      body: {
        matchId: match.id,
        placeId: 'gp-cafe-1',
        spotName: 'Third Wave Coffee',
        scheduledTime: 'Tomorrow evening',
        scheduledFor: futureIso,
        activity: 'Coffee',
        budgetTier: '$$',
      },
    });
    assert.equal(createRes.status, 201);
    const inviteId = (createRes.json.data as { dateInvite: { id: string } }).dateInvite.id;

    // Pending date MUST reject Directions and Arrival Status BEFORE confirmation
    const pendingDirRes = await requestJson(
      `/api/v1/dates/${inviteId}/directions?originLat=12.9716&originLng=77.5946`,
      { token: a.token }
    );
    assert.equal(pendingDirRes.status, 400);
    assert.equal((pendingDirRes.json.error as { code: string }).code, 'DATE_NOT_CONFIRMED');

    const pendingArrRes = await requestJson(`/api/v1/dates/${inviteId}/arrival`, {
      method: 'PATCH',
      token: a.token,
      body: { status: 'EN_ROUTE' },
    });
    assert.equal(pendingArrRes.status, 400);
    assert.equal((pendingArrRes.json.error as { code: string }).code, 'INVALID_DATE_STATUS');

    // User B accepts -> date is now CONFIRMED
    const acceptRes = await requestJson(`/api/v1/dates/${inviteId}/respond`, {
      method: 'PATCH',
      token: b.token,
      body: { action: 'ACCEPT', version: 1 },
    });
    assert.equal(acceptRes.status, 200);

    // Stub Google Routes API for deterministic Directions verification
    routesService.computeRoute = async (input) => {
      assert.equal(input.originLat, 12.9716);
      assert.equal(input.originLng, 77.5946);
      assert.equal(input.destinationLat, 12.975);
      assert.equal(input.destinationLng, 77.605);
      const arrival = input.arrivalTime ?? new Date();
      return {
        durationSeconds: 720,
        distanceMeters: 1800,
        departureTime: new Date(arrival.getTime() - 720_000),
        arrivalTime: arrival,
        recommendedDepartureTime: new Date(arrival.getTime() - 1_020_000),
        steps: [
          {
            instruction: 'Head east on MG Road',
            distanceMeters: 1800,
            durationSeconds: 720,
            startLocation: { lat: 12.9716, lng: 77.5946 },
            endLocation: { lat: 12.975, lng: 77.605 },
          },
        ],
        trafficConditions: 'LIGHT',
      };
    };

    // Directions GET with query string coordinates succeeds and includes verified venue details
    const dirRes = await requestJson(
      `/api/v1/dates/${inviteId}/directions?originLat=12.9716&originLng=77.5946&travelMode=DRIVING`,
      { token: a.token }
    );
    assert.equal(dirRes.status, 200);
    const dirData = dirRes.json.data as {
      durationSeconds: number;
      distanceMeters: number;
      venue: { name: string; address: string; directionsUrl: string };
    };
    assert.equal(dirData.durationSeconds, 720);
    assert.equal(dirData.distanceMeters, 1800);
    assert.equal(dirData.venue.name, 'Third Wave Coffee');
    assert.equal(dirData.venue.address, 'Church Street, Bengaluru');
    assert.ok(dirData.venue.directionsUrl.includes('destination_place_id=gp-cafe-1'));

    // Concurrent independent Arrival Status updates from A and B do NOT overwrite each other
    const [arrA, arrB] = await Promise.all([
      requestJson(`/api/v1/dates/${inviteId}/arrival`, {
        method: 'PATCH',
        token: a.token,
        body: { status: 'EN_ROUTE' },
      }),
      requestJson(`/api/v1/dates/${inviteId}/arrival`, {
        method: 'PATCH',
        token: b.token,
        body: { status: 'ARRIVED' },
      }),
    ]);
    assert.equal(arrA.status, 200);
    assert.equal(arrB.status, 200);

    // Restoring details for both users returns independent persisted statuses
    const detailsA = await requestJson(`/api/v1/dates/${inviteId}`, { token: a.token });
    const detailsB = await requestJson(`/api/v1/dates/${inviteId}`, { token: b.token });
    assert.equal(detailsA.status, 200);
    assert.equal((detailsA.json.data as { myArrivalStatus: string }).myArrivalStatus, 'EN_ROUTE');
    assert.equal((detailsA.json.data as { peerArrivalStatus: string }).peerArrivalStatus, 'ARRIVED');
    assert.equal((detailsB.json.data as { myArrivalStatus: string }).myArrivalStatus, 'ARRIVED');
    assert.equal((detailsB.json.data as { peerArrivalStatus: string }).peerArrivalStatus, 'EN_ROUTE');
  });

  it('11C: Compass matches GPS by explicit userId (never reversed), enforces max duration, hides stale GPS, and never leaks distance', async () => {
    const southUser = await createEligibleUser('comp-s', 'Man', 'Women');
    const northUser = await createEligibleUser('comp-n', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(southUser.id, northUser.id);

    // Place northUser strictly North of southUser (even if inserted first)
    await radarRepository.upsertLocation({
      userId: northUser.id,
      exactLat: 13.05,
      exactLng: 77.5946,
      fuzzedLat: 13.05,
      fuzzedLng: 77.5946,
      geohash: 'tdr1z',
      accuracyMeters: 10,
      capturedAt: new Date(),
      updatedAt: new Date(),
    });
    await radarRepository.upsertLocation({
      userId: southUser.id,
      exactLat: 12.95,
      exactLng: 77.5946,
      fuzzedLat: 12.95,
      fuzzedLng: 77.5946,
      geohash: 'tdr1x',
      accuracyMeters: 10,
      capturedAt: new Date(),
      updatedAt: new Date(),
    });

    // Reject durationMinutes > server-configured maximum (60 min default)
    const excessiveDurRes = await requestJson(`/api/v1/matches/${match.id}/location-consent`, {
      method: 'POST',
      token: southUser.token,
      body: { enabled: true, durationMinutes: 1440 },
    });
    assert.equal(excessiveDurRes.status, 400);

    // Both users consent within valid duration
    const c1 = await requestJson(`/api/v1/matches/${match.id}/location-consent`, {
      method: 'POST',
      token: southUser.token,
      body: { enabled: true, durationMinutes: 30 },
    });
    const c2 = await requestJson(`/api/v1/matches/${match.id}/location-consent`, {
      method: 'POST',
      token: northUser.token,
      body: { enabled: true, durationMinutes: 30 },
    });
    assert.equal(c1.status, 200);
    assert.equal(c2.status, 200);

    // Verify directions are strictly opposite and never swapped
    const sView = await requestJson(`/api/v1/matches/${match.id}/location-consent`, {
      token: southUser.token,
    });
    const nView = await requestJson(`/api/v1/matches/${match.id}/location-consent`, {
      token: northUser.token,
    });
    assert.equal(sView.status, 200);
    assert.equal(nView.status, 200);

    const sData = sView.json.data as Record<string, unknown>;
    const nData = nView.json.data as Record<string, unknown>;
    assert.equal(sData.cardinalDirection, 'N');
    assert.equal(nData.cardinalDirection, 'S');

    // Privacy: distance and exact coordinates MUST NOT be exposed
    const serialized = JSON.stringify([sData, nData]);
    assert.equal(serialized.includes('distance'), false);
    assert.equal(serialized.includes('exactLat'), false);
    assert.equal(serialized.includes('exactLng'), false);

    // Stale GPS (> freshness threshold) hides bearing
    await UserLiveLocationModel.updateOne(
      { userId: northUser.id },
      { $set: { updatedAt: new Date(Date.now() - 10 * 60 * 1000) } }
    );
    const staleView = await requestJson(`/api/v1/matches/${match.id}/location-consent`, {
      token: southUser.token,
    });
    const staleData = staleView.json.data as Record<string, unknown>;
    assert.equal(staleData.active, true);
    assert.equal(staleData.compassAvailable, false);
    assert.equal(staleData.bearingDeg, undefined);
  });

  it('11D: GoogleRoutesService sends exact v2 travelMode values, supports (0, 0) coordinates, and arrival update rejects concurrent cancellation atomically', async () => {
    // 1. Verify Google Routes API v2 request contract (DRIVE/WALK/BICYCLE/TRANSIT + TRAFFIC_AWARE_OPTIMAL only on DRIVE)
    const capturedBodies: Array<Record<string, unknown>> = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      if (init?.body && typeof init.body === 'string') {
        capturedBodies.push(JSON.parse(init.body) as Record<string, unknown>);
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          routes: [
            {
              duration: '600s',
              distanceMeters: 2500,
              polyline: { encodedPolyline: 'abc' },
              legs: [{ steps: [] }],
            },
          ],
        }),
      } as unknown as Response;
    }) as typeof fetch;

    try {
      const testRouter = new GoogleRoutesService();
      (testRouter as unknown as { apiKey: string }).apiKey = 'test-google-routes-key';

      await testRouter.computeRoute({
        originLat: 0,
        originLng: 0,
        destinationLat: 0.01,
        destinationLng: 0.01,
        travelMode: 'DRIVING',
      });
      await testRouter.computeRoute({
        originLat: 0,
        originLng: 0,
        destinationLat: 0.01,
        destinationLng: 0.01,
        travelMode: 'WALKING',
      });
      await testRouter.computeRoute({
        originLat: 0,
        originLng: 0,
        destinationLat: 0.01,
        destinationLng: 0.01,
        travelMode: 'BICYCLING',
      });
      await testRouter.computeRoute({
        originLat: 0,
        originLng: 0,
        destinationLat: 0.01,
        destinationLng: 0.01,
        travelMode: 'TRANSIT',
      });

      assert.equal(capturedBodies.length, 4);
      assert.equal(capturedBodies[0].travelMode, 'DRIVE');
      assert.equal(capturedBodies[0].routingPreference, 'TRAFFIC_AWARE_OPTIMAL');

      assert.equal(capturedBodies[1].travelMode, 'WALK');
      assert.equal(capturedBodies[1].routingPreference, undefined);

      assert.equal(capturedBodies[2].travelMode, 'BICYCLE');
      assert.equal(capturedBodies[2].routingPreference, undefined);

      assert.equal(capturedBodies[3].travelMode, 'TRANSIT');
      assert.equal(capturedBodies[3].routingPreference, undefined);
    } finally {
      globalThis.fetch = origFetch;
    }

    // 2. Verify (0, 0) venue coordinates are accepted for Directions and atomic arrival rejects cancelled plans
    const userA = await createEligibleUser('zero-a', 'Man', 'Women');
    const userB = await createEligibleUser('zero-b', 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(userA.id, userB.id);

    setPlaceValidatorForTests(async (placeId) => ({
      placeId,
      name: 'Null Island Cafe',
      address: '0, 0 Equator',
      lat: 0,
      lng: 0,
      isOpenNow: true,
    }));

    const inviteRes = await requestJson('/api/v1/dates/invite', {
      method: 'POST',
      token: userA.token,
      body: {
        matchId: match.id,
        placeId: 'gp-zero-island',
        spotName: 'Null Island Cafe',
        scheduledTime: 'Tomorrow evening',
        scheduledFor: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        activity: 'Coffee',
        budgetTier: '$$',
      },
    });
    assert.equal(inviteRes.status, 201);
    const dateId = (inviteRes.json.data as { dateInvite: { id: string } }).dateInvite.id;

    const acceptRes = await requestJson(`/api/v1/dates/${dateId}/respond`, {
      method: 'PATCH',
      token: userB.token,
      body: { action: 'ACCEPT', version: 1 },
    });
    assert.equal(acceptRes.status, 200);

    routesService.computeRoute = async () => ({
      durationSeconds: 300,
      distanceMeters: 500,
      departureTime: new Date(),
      arrivalTime: new Date(Date.now() + 300_000),
      recommendedDepartureTime: new Date(),
      steps: [],
      trafficConditions: 'LIGHT',
    });

    const zeroDirRes = await requestJson(
      `/api/v1/dates/${dateId}/directions?originLat=0&originLng=0`,
      { token: userA.token }
    );
    assert.equal(zeroDirRes.status, 200);
    const zeroVenue = (zeroDirRes.json.data as { venue: { lat: number; lng: number } }).venue;
    assert.equal(zeroVenue.lat, 0);
    assert.equal(zeroVenue.lng, 0);

    // 3. Verify atomic repository guard rejects non-CONFIRMED plans and service throws on null write
    const planDoc = await DatePlanModel.findOne({ legacySourceId: dateId }).lean();
    assert.ok(planDoc);
    await DatePlanModel.updateOne({ _id: planDoc._id }, { $set: { status: 'CANCELLED' } });
    const atomicDenied = await datePlanRepository.setArrivalStatus(
      String(planDoc._id),
      userA.id,
      'EN_ROUTE'
    );
    assert.equal(atomicDenied, null);

    // Restore CONFIRMED plan, then test simultaneous duplicate arrival updates -> only 1 succeeds with duplicate:false
    await DatePlanModel.updateOne({ _id: planDoc._id }, { $set: { status: 'CONFIRMED' } });
    const concurrentResults = await Promise.all([
      datesService.updateArrivalStatus(userA.id, dateId, { status: 'ARRIVED' }),
      datesService.updateArrivalStatus(userA.id, dateId, { status: 'ARRIVED' }),
      datesService.updateArrivalStatus(userA.id, dateId, { status: 'ARRIVED' }),
      datesService.updateArrivalStatus(userA.id, dateId, { status: 'ARRIVED' }),
      datesService.updateArrivalStatus(userA.id, dateId, { status: 'ARRIVED' }),
    ]);
    const nonDuplicates = concurrentResults.filter((r) => !r.duplicate);
    const duplicates = concurrentResults.filter((r) => r.duplicate);
    assert.equal(nonDuplicates.length, 1);
    assert.equal(duplicates.length, 4);

    // Simulate concurrent cancellation during updateArrivalStatus
    const origSetArrival = datePlanRepository.setArrivalStatus;
    datePlanRepository.setArrivalStatus = async () => null;
    try {
      await assert.rejects(
        () => datesService.updateArrivalStatus(userA.id, dateId, { status: 'EN_ROUTE' }),
        (err: Error & { code?: string }) => err.code === 'INVALID_DATE_STATUS'
      );
    } finally {
      datePlanRepository.setArrivalStatus = origSetArrival;
    }
  });
});
