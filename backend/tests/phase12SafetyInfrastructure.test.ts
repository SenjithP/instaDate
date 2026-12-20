import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { initCache } from '../src/config/cache.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { EmergencyContactModel } from '../src/modules/emergencyContact/emergencyContact.model.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import {
  resetPlaceValidatorForTests,
  setPlaceValidatorForTests,
} from '../src/modules/meetups/meetups.service.js';
import { TrustedContactModel } from '../src/modules/safety/trustedContact.model.js';
import {
  detectCountryFromCoords,
  resetAlertDispatcherForTests,
  resolveEmergencyNumber,
  setAlertDispatcherForTests,
  type AlertDispatcher,
} from '../src/modules/sos/sos.service.js';
import { SosEventModel } from '../src/modules/sos/sosEvent.model.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { createApp } from '../src/server.js';

let mongod: MongoMemoryServer;
let server: Server;
let baseUrl = '';

async function requestJson(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; json: Record<string, unknown>; text: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  return { status: res.status, json, text };
}

async function createEligibleUser(
  tag: string,
  gender: 'Man' | 'Women',
  interestedIn: 'Men' | 'Women',
  phoneE164?: string
) {
  const email = `p12-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const reg = await requestJson('/api/v1/auth/email/register', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  assert.equal(reg.status, 201);
  const data = reg.json.data as { tokens: { accessToken: string }; user: { id: string } };
  await userRepository.updateById(data.user.id, {
    displayName: `Phase12 ${tag}`,
    dateOfBirth: '1995-05-10',
    gender,
    interestedIn,
    isProfileComplete: true,
    isPhotoVerified: true,
    isAgeVerified: true,
    photoVerifiedAt: new Date(),
    ageVerifiedAt: new Date(),
    isOnboardingComplete: true,
    onboardingStep: 'ONBOARDING_COMPLETED',
    ...(phoneE164 ? { phoneE164 } : {}),
  });
  return { userId: data.user.id, token: data.tokens.accessToken };
}

describe('Phase 12 — Safety Infrastructure', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mongod.getUri();
    process.env.NODE_ENV = 'test';
    await mongoose.connect(mongod.getUri());
    await initCache();

    setPlaceValidatorForTests({
      verifyPlace: async (placeId: string) => ({
        placeId,
        name: 'Safety Cafe',
        address: '42 Safety Blvd, Bengaluru',
        lat: 12.9716,
        lng: 77.5946,
        isOpenNow: true,
        openingHoursSummary: 'Open 08:00 - 23:00',
        wheelchairAccessibleEntrance: true,
        categories: ['cafe'],
      }),
    });

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    resetPlaceValidatorForTests();
    resetAlertDispatcherForTests();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('12A: migrates legacy EmergencyContact, sends opt-in SMS, and resets consent only on phone change', async () => {
    const user = await createEligibleUser('12A', 'Women', 'Men', '+14155550101');
    const optInCalls: { toPhone: string; confirmUrl: string }[] = [];

    const mockDispatcher: AlertDispatcher = {
      sendSosAlert: async () => ({ providerMessageId: 'msg-sos', ackAt: new Date().toISOString() }),
      sendSosCancelled: async () => ({ providerMessageId: 'msg-cancel', ackAt: new Date().toISOString() }),
      sendTrustedContactOptIn: async ({ toPhone, confirmUrl }) => {
        optInCalls.push({ toPhone, confirmUrl });
        return { providerMessageId: `optin-${optInCalls.length}`, ackAt: new Date().toISOString() };
      },
    };
    setAlertDispatcherForTests(mockDispatcher);

    // Seed legacy EmergencyContact (already confirmed)
    await EmergencyContactModel.create({
      userId: user.userId,
      name: 'Legacy Mom',
      phone: '+14155550199',
      relation: 'Parent',
      consentToken: 'legacy-tok-123',
      consentConfirmed: true,
      confirmedAt: new Date(),
    });

    // Listing trusted contacts triggers idempotent migration
    const list1 = await requestJson('/api/v1/safety/trusted-contacts', { token: user.token });
    assert.equal(list1.status, 200);
    const contacts1 = (list1.json.data as { contacts: Array<Record<string, unknown>> }).contacts;
    assert.equal(contacts1.length, 1);
    assert.equal(contacts1[0].name, 'Legacy Mom');
    assert.equal(contacts1[0].consentConfirmed, true);

    // Add second contact -> sends opt-in SMS
    const addRes = await requestJson('/api/v1/safety/trusted-contacts', {
      method: 'POST',
      token: user.token,
      body: { name: 'Alex Friend', phone: '+14155550200', relation: 'Friend' },
    });
    assert.equal(addRes.status, 201);
    const addedContact = (addRes.json.data as { contact: { id: string; consentConfirmed: boolean } }).contact;
    assert.equal(addedContact.consentConfirmed, false);
    assert.equal(optInCalls.length, 1);
    assert.equal(optInCalls[0].toPhone, '+14155550200');

    // Confirm via single-use token
    const tokenMatch = optInCalls[0].confirmUrl.match(/\/confirm\/([^/?#]+)/);
    assert.ok(tokenMatch?.[1]);
    const confirmRes1 = await requestJson(`/api/v1/safety/trusted-contacts/confirm/${tokenMatch[1]}`);
    assert.equal(confirmRes1.status, 200);
    assert.equal(confirmRes1.json.success, true);

    // Reusing the same token must fail (single-use)
    const confirmRes2 = await requestJson(`/api/v1/safety/trusted-contacts/confirm/${tokenMatch[1]}`);
    assert.equal(confirmRes2.status, 404);

    // Edit name only -> consent remains CONFIRMED, no new opt-in SMS
    const patchName = await requestJson(`/api/v1/safety/trusted-contacts/${addedContact.id}`, {
      method: 'PATCH',
      token: user.token,
      body: { name: 'Alex Bestie', relation: 'Sibling' },
    });
    assert.equal(patchName.status, 200);
    const patchedNameContact = (patchName.json.data as { contact: { name: string; consentConfirmed: boolean } }).contact;
    assert.equal(patchedNameContact.name, 'Alex Bestie');
    assert.equal(patchedNameContact.consentConfirmed, true);
    assert.equal(optInCalls.length, 1);

    // Edit phone -> resets consent to PENDING and sends new opt-in SMS
    const patchPhone = await requestJson(`/api/v1/safety/trusted-contacts/${addedContact.id}`, {
      method: 'PATCH',
      token: user.token,
      body: { phone: '+14155550201' },
    });
    assert.equal(patchPhone.status, 200);
    const patchedPhoneContact = (patchPhone.json.data as { contact: { phone: string; consentConfirmed: boolean } }).contact;
    assert.equal(patchedPhoneContact.phone, '+14155550201');
    assert.equal(patchedPhoneContact.consentConfirmed, false);
    assert.equal(optInCalls.length, 2);

    // Resend opt-in SMS
    const resendRes = await requestJson(`/api/v1/safety/trusted-contacts/${addedContact.id}/resend-opt-in`, {
      method: 'POST',
      token: user.token,
    });
    assert.equal(resendRes.status, 200);
    assert.equal(optInCalls.length, 3);
  });

  it('12B: shares date plan with expiry & confirmed recipients, renders public HTML, restores active links, and revokes', async () => {
    const alice = await createEligibleUser('12B-A', 'Women', 'Men');
    const bob = await createEligibleUser('12B-B', 'Man', 'Women');

    const [aId, bId] = [alice.userId, bob.userId].sort();
    const match = await MatchModel.create({
      users: [aId, bId],
      userPairKey: `${aId}:${bId}`,
      status: 'CONFIRMED',
      confirmedAt: new Date(),
    });
    const scheduledTime = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const plan = await DatePlanModel.create({
      matchId: String(match._id),
      users: [aId, bId],
      proposerId: alice.userId,
      status: 'CONFIRMED',
      scheduledFor: scheduledTime,
      activity: 'COFFEE',
      budgetTier: 'MODERATE',
      venue: {
        provider: 'GOOGLE_PLACES',
        externalId: 'place_safety_1',
        name: 'Safety Cafe',
        address: '42 Safety Blvd, Bengaluru',
        lat: 12.9716,
        lng: 77.5946,
      },
    });

    const shareCalls: { toPhone: string; shareUrl: string }[] = [];
    setAlertDispatcherForTests({
      sendSosAlert: async () => ({ providerMessageId: 'sos-1', ackAt: new Date().toISOString() }),
      sendSosCancelled: async () => ({ providerMessageId: 'cancel-1', ackAt: new Date().toISOString() }),
      sendDatePlanShare: async ({ toPhone, shareUrl }) => {
        shareCalls.push({ toPhone, shareUrl });
        return { providerMessageId: `share-${shareCalls.length}`, ackAt: new Date().toISOString() };
      },
    });

    const confirmedContact = await TrustedContactModel.create({
      userId: alice.userId,
      name: 'Confirmed Sister',
      phone: '+447911123456',
      relation: 'Sister',
      consentStatus: 'CONFIRMED',
      confirmedAt: new Date(),
    });
    const pendingContact = await TrustedContactModel.create({
      userId: alice.userId,
      name: 'Pending Friend',
      phone: '+447911123457',
      relation: 'Friend',
      consentStatus: 'PENDING',
    });

    // Reject unconfirmed recipient
    const badShare = await requestJson('/api/v1/safety/share-date', {
      method: 'POST',
      token: alice.token,
      body: {
        planId: String(plan._id),
        planVersion: 1,
        matchId: String(match._id),
        spotName: 'Safety Cafe',
        scheduledTime: scheduledTime.toISOString(),
        expiryHours: 8,
        recipientContactIds: [String(pendingContact._id)],
      },
    });
    assert.equal(badShare.status, 400);

    // Valid share with 8h expiry and confirmed recipient
    const goodShare = await requestJson('/api/v1/safety/share-date', {
      method: 'POST',
      token: alice.token,
      body: {
        planId: String(plan._id),
        planVersion: 1,
        matchId: String(match._id),
        spotName: 'Safety Cafe',
        scheduledTime: scheduledTime.toISOString(),
        expiryHours: 8,
        recipientContactIds: [String(confirmedContact._id)],
      },
    });
    assert.equal(goodShare.status, 201);
    const shareData = goodShare.json.data as {
      shareId: string;
      shareUrl: string;
      deliveryStatus: string;
      expiresAt: string;
    };
    assert.equal(shareData.deliveryStatus, 'SENT');
    assert.ok(shareData.shareUrl.includes(`/safety/share/${shareData.shareId}`));
    assert.equal(shareCalls.length, 1);

    // Public HTML route works without auth
    const htmlRes = await requestJson(`/safety/share/${shareData.shareId}`);
    assert.equal(htmlRes.status, 200);
    assert.ok(htmlRes.text.includes('Safety Cafe'));
    assert.ok(htmlRes.text.includes('Phase12'));

    // Active share plans endpoint restores the active link
    const activeRes = await requestJson(`/api/v1/safety/share-date/active/${String(match._id)}`, {
      token: alice.token,
    });
    assert.equal(activeRes.status, 200);
    const activeLinks = (activeRes.json.data as { links: Array<{ shareId: string }> }).links;
    assert.equal(activeLinks.length, 1);
    assert.equal(activeLinks[0].shareId, shareData.shareId);

    // Revoke link -> public HTML returns 410
    const revokeRes = await requestJson(`/api/v1/safety/share-date/${shareData.shareId}`, {
      method: 'DELETE',
      token: alice.token,
    });
    assert.equal(revokeRes.status, 200);

    const revokedHtml = await requestJson(`/safety/share/${shareData.shareId}`);
    assert.equal(revokedHtml.status, 410);
  });

  it('12C/12D/12E: dispatches SOS with ack persistence, idempotently retries failed recipients, and renders live link details', async () => {
    const user = await createEligibleUser('12CDE', 'Women', 'Men', '+14155550155');
    assert.equal(resolveEmergencyNumber('US'), '911');
    assert.equal(resolveEmergencyNumber('GB'), '999');
    assert.equal(resolveEmergencyNumber(undefined, { lat: 37.7749, lng: -122.4194 }), '911');
    assert.equal(resolveEmergencyNumber('ZZ', null), null);
    assert.equal(resolveEmergencyNumber(undefined), null);

    await TrustedContactModel.create([
      {
        userId: user.userId,
        name: 'Contact One',
        phone: '+14155550301',
        consentStatus: 'CONFIRMED',
        confirmedAt: new Date(),
      },
      {
        userId: user.userId,
        name: 'Contact Two',
        phone: '+14155550302',
        consentStatus: 'CONFIRMED',
        confirmedAt: new Date(),
      },
    ]);

    const sentPhones: string[] = [];
    let failSecondContact = true;
    setAlertDispatcherForTests({
      sendSosAlert: async ({ toPhone }) => {
        sentPhones.push(toPhone);
        if (failSecondContact && toPhone === '+14155550302') {
          throw new Error('PROVIDER_TIMEOUT');
        }
        return {
          providerMessageId: `sid-${toPhone.slice(-4)}-${sentPhones.length}`,
          ackAt: new Date().toISOString(),
        };
      },
      sendSosCancelled: async () => ({
        providerMessageId: 'sid-cancel',
        ackAt: new Date().toISOString(),
      }),
    });

    // Trigger SOS via Safety Center endpoint (delegates to unified SOS dispatcher)
    const triggerRes = await requestJson('/api/v1/safety/sos', {
      method: 'POST',
      token: user.token,
      body: { locationUnavailable: true },
    });
    assert.equal(triggerRes.status, 200);
    const triggerData = triggerRes.json.data as {
      sosEventId: string;
      deliveryStatus: string;
      dispatchedCount: number;
      failedCount: number;
      failedRecipients?: Array<{ id: string; name: string; phone: string }>;
      ackAt: string | null;
      emergencyNumber: string;
      trackingUrl: string;
    };
    assert.equal(triggerData.deliveryStatus, 'PARTIAL');
    assert.equal(triggerData.dispatchedCount, 1);
    assert.equal(triggerData.failedCount, 1);
    assert.equal(triggerData.failedRecipients?.length, 1);
    assert.equal(triggerData.failedRecipients?.[0]?.phone, '+14155550302');
    assert.ok(triggerData.ackAt);
    assert.equal(triggerData.emergencyNumber, null);
    assert.equal(sentPhones.length, 2);

    // Retry failed recipients only -> should send only to +14155550302, no duplicate SosEvent
    failSecondContact = false;
    const retryRes = await requestJson(`/api/v1/sos/${triggerData.sosEventId}/retry`, {
      method: 'POST',
      token: user.token,
    });
    assert.equal(retryRes.status, 200);
    const retryData = retryRes.json.data as {
      sosEvent: { id: string };
      liveTrackingUrl: string;
      deliveryStatus: string;
      dispatchedCount: number;
      failedCount: number;
    };
    assert.equal(retryData.sosEvent.id, triggerData.sosEventId);
    assert.equal(retryData.deliveryStatus, 'SENT');
    assert.equal(retryData.dispatchedCount, 2);
    assert.equal(retryData.failedCount, 0);
    assert.equal(sentPhones.filter((p) => p === '+14155550301').length, 1);
    assert.equal(sentPhones.filter((p) => p === '+14155550302').length, 2);

    const totalEvents = await SosEventModel.countDocuments({ userId: user.userId });
    assert.equal(totalEvents, 1);

    // Live tracking page shows deliveryStatus, expiry, and safe unknown-region emergency guidance
    const liveTokenMatch = retryData.liveTrackingUrl.match(/\/sos\/live\/([^/?#]+)/);
    assert.ok(liveTokenMatch?.[1]);
    const liveRes = await requestJson(`/sos/live/${liveTokenMatch[1]}`);
    assert.equal(liveRes.status, 200);
    assert.ok(liveRes.text.includes('SENT'));
    assert.ok(liveRes.text.includes('Dial Local Emergency Services'));
    assert.ok(/expires/i.test(liveRes.text));

    // Active SOS endpoint restores full delivery status, ackAt, counts, and liveTrackingUrl
    const activeSosRes = await requestJson('/api/v1/sos/active?source=SAFETY_CENTER', {
      token: user.token,
    });
    assert.equal(activeSosRes.status, 200);
    const restoredSos = (activeSosRes.json.data as {
      activeSos: Array<{
        id: string;
        deliveryStatus: string;
        ackAt: string | null;
        dispatchedCount: number;
        failedCount: number;
        liveTrackingUrl: string;
        emergencyNumber: string | null;
      }>;
    }).activeSos[0];
    assert.equal(restoredSos.id, triggerData.sosEventId);
    assert.equal(restoredSos.deliveryStatus, 'SENT');
    assert.ok(restoredSos.ackAt);
    assert.equal(restoredSos.dispatchedCount, 2);
    assert.equal(restoredSos.failedCount, 0);
    assert.ok(restoredSos.liveTrackingUrl.includes('/sos/live/'));
    assert.equal(restoredSos.emergencyNumber, null);
  });

  it('12-REGRESSION: rejects empty/missing share recipients, keeps deleted migrated contacts deleted, and blocks legacy SOS fallback', async () => {
    const user = await createEligibleUser('12REG', 'Women', 'Men', '+14155550177');
    const partner = await createEligibleUser('12REG-P', 'Man', 'Women');
    const [aId, bId] = [user.userId, partner.userId].sort();
    const match = await MatchModel.create({
      users: [aId, bId],
      userPairKey: `${aId}:${bId}`,
      status: 'CONFIRMED',
      confirmedAt: new Date(),
    });
    const scheduledTime = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const plan = await DatePlanModel.create({
      matchId: String(match._id),
      users: [aId, bId],
      proposerId: user.userId,
      status: 'CONFIRMED',
      scheduledFor: scheduledTime,
      activity: 'COFFEE',
      budgetTier: 'MODERATE',
      venue: {
        provider: 'GOOGLE_PLACES',
        externalId: 'place_reg_1',
        name: 'Regression Cafe',
        address: '100 Safe St',
        lat: 12.9716,
        lng: 77.5946,
      },
    });
    await TrustedContactModel.create({
      userId: user.userId,
      name: 'Confirmed Peer',
      phone: '+14155550401',
      consentStatus: 'CONFIRMED',
      confirmedAt: new Date(),
    });

    // 1. Missing or empty recipientContactIds must be rejected (400), never defaulting to all contacts
    const emptyShare = await requestJson('/api/v1/safety/share-date', {
      method: 'POST',
      token: user.token,
      body: {
        planId: String(plan._id),
        planVersion: 1,
        matchId: String(match._id),
        spotName: 'Regression Cafe',
        scheduledTime: scheduledTime.toISOString(),
        expiryHours: 4,
        recipientContactIds: [],
      },
    });
    assert.equal(emptyShare.status, 400);

    const omittedShare = await requestJson('/api/v1/safety/share-date', {
      method: 'POST',
      token: user.token,
      body: {
        planId: String(plan._id),
        planVersion: 1,
        matchId: String(match._id),
        spotName: 'Regression Cafe',
        scheduledTime: scheduledTime.toISOString(),
        expiryHours: 4,
      },
    });
    assert.equal(omittedShare.status, 400);

    // 2. Deleted migrated legacy contact must NOT be re-imported or used as SOS fallback
    const user2 = await createEligibleUser('12REG2', 'Women', 'Men', '+14155550188');
    await EmergencyContactModel.create({
      userId: user2.userId,
      name: 'Legacy Once',
      phone: '+14155550999',
      relation: 'Parent',
      consentToken: 'legacy-once-tok',
      consentConfirmed: true,
      confirmedAt: new Date(),
    });

    // First list migrates it once
    const listBefore = await requestJson('/api/v1/safety/trusted-contacts', { token: user2.token });
    assert.equal(listBefore.status, 200);
    const migratedContacts = (listBefore.json.data as { contacts: Array<{ id: string }> }).contacts;
    assert.equal(migratedContacts.length, 1);

    // Delete the migrated contact
    const delRes = await requestJson(`/api/v1/safety/trusted-contacts/${migratedContacts[0].id}`, {
      method: 'DELETE',
      token: user2.token,
    });
    assert.equal(delRes.status, 200);

    // Re-seed legacy row (simulating stale legacy doc) and list again -> stays deleted!
    await EmergencyContactModel.findOneAndUpdate(
      { userId: user2.userId },
      {
        userId: user2.userId,
        name: 'Legacy Once',
        phone: '+14155550999',
        consentConfirmed: true,
      },
      { upsert: true }
    );
    const listAfter = await requestJson('/api/v1/safety/trusted-contacts', { token: user2.token });
    assert.equal(listAfter.status, 200);
    assert.equal((listAfter.json.data as { contacts: unknown[] }).contacts.length, 0);

    // SOS must NOT fall back to legacy EmergencyContact after migration/deletion
    const sentPhones: string[] = [];
    setAlertDispatcherForTests({
      sendSosAlert: async ({ toPhone }) => {
        sentPhones.push(toPhone);
      },
      sendSosCancelled: async () => {},
    });
    const sosRes = await requestJson('/api/v1/safety/sos', {
      method: 'POST',
      token: user2.token,
      body: { locationUnavailable: true },
    });
    assert.equal(sosRes.status, 200);
    assert.equal((sosRes.json.data as { deliveryStatus: string }).deliveryStatus, 'NO_CONTACTS');
    assert.equal(sentPhones.length, 0);

    // 3. Interrupted legacy migration does NOT mark migration complete until contact is saved
    const user3 = await createEligibleUser('12REG3', 'Women', 'Men', '+14155550190');
    await EmergencyContactModel.create({
      userId: user3.userId,
      name: 'Retryable Legacy',
      phone: '+14155550888',
      relation: 'Sibling',
      consentToken: 'legacy-retry-tok',
      consentConfirmed: true,
      confirmedAt: new Date(),
    });
    const { safetyRepository } = await import('../src/modules/safety/safety.repository.js');
    const origAdd = safetyRepository.addTrustedContact.bind(safetyRepository);
    let failOnce = true;
    safetyRepository.addTrustedContact = async (input) => {
      if (failOnce && input.userId === user3.userId) {
        failOnce = false;
        throw new Error('DB_TRANSIENT_FAILURE');
      }
      return origAdd(input);
    };
    try {
      const failList = await requestJson('/api/v1/safety/trusted-contacts', { token: user3.token });
      assert.equal(failList.status, 500);
    } finally {
      safetyRepository.addTrustedContact = origAdd;
    }
    const retryList = await requestJson('/api/v1/safety/trusted-contacts', { token: user3.token });
    assert.equal(retryList.status, 200);
    const recovered = (retryList.json.data as { contacts: Array<{ name: string; consentConfirmed: boolean }> }).contacts;
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0].name, 'Retryable Legacy');
    assert.equal(recovered[0].consentConfirmed, true);

    // 4. Regional resolution excludes neighbouring countries, supports global regions, and recovers interrupted consent
    assert.equal(resolveEmergencyNumber('GB', null), '999');
    assert.equal(resolveEmergencyNumber('ZZ', null), null);
    assert.equal(resolveEmergencyNumber(undefined, { lat: 12.9716, lng: 77.5946 }), '112');
    // Neighbouring-country boundary checks
    assert.equal(resolveEmergencyNumber(undefined, { lat: 31.5204, lng: 74.3587 }), null); // Lahore, PK (not IN)
    assert.equal(resolveEmergencyNumber(undefined, { lat: 27.7172, lng: 85.324 }), null); // Kathmandu, NP (not IN)
    assert.equal(resolveEmergencyNumber(undefined, { lat: 53.3498, lng: -6.2603 }), '999'); // Dublin, IE
    assert.equal(resolveEmergencyNumber(undefined, { lat: 50.9513, lng: 1.8587 }), '112'); // Calais, FR (not GB)
    assert.equal(resolveEmergencyNumber(undefined, { lat: 51.5072, lng: -0.1276 }), '999'); // London, GB
    assert.equal(resolveEmergencyNumber(undefined, { lat: 43.6532, lng: -79.3832 }), '911'); // Toronto, CA
    assert.equal(resolveEmergencyNumber(undefined, { lat: 35.6762, lng: 139.6503 }), '110'); // Tokyo, JP
    assert.equal(resolveEmergencyNumber(undefined, { lat: -33.8688, lng: 151.2093 }), '000'); // Sydney, AU
    assert.equal(resolveEmergencyNumber(undefined, { lat: -36.8485, lng: 174.7633 }), '111'); // Auckland, NZ
    assert.equal(resolveEmergencyNumber(undefined, { lat: 52.52, lng: 13.405 }), '112'); // Berlin, DE
    assert.equal(resolveEmergencyNumber(undefined, { lat: 1.3521, lng: 103.8198 }), '999'); // Singapore, SG
    assert.equal(detectCountryFromCoords(50.8503, 4.3517), 'BE'); // Brussels, BE (not NL)
    assert.equal(resolveEmergencyNumber(undefined, { lat: 50.8503, lng: 4.3517 }), '112');
    assert.equal(detectCountryFromCoords(38.7223, -9.1393), 'PT'); // Lisbon, PT (not ES)
    assert.equal(resolveEmergencyNumber(undefined, { lat: 38.7223, lng: -9.1393 }), '112');
    assert.equal(detectCountryFromCoords(30, -40), null);
    assert.equal(resolveEmergencyNumber(undefined, { lat: 30, lng: -40 }), null);

    const user4 = await createEligibleUser('12REG4', 'Women', 'Men', '+14155550191');
    await EmergencyContactModel.create({
      userId: user4.userId,
      name: 'Consent Retry Legacy',
      phone: '+14155550777',
      relation: 'Friend',
      consentToken: 'legacy-consent-retry',
      consentConfirmed: true,
      confirmedAt: new Date(),
    });
    const origUpdateConsent = safetyRepository.updateTrustedContactConsentById.bind(safetyRepository);
    let failConsentOnce = true;
    safetyRepository.updateTrustedContactConsentById = async (uid, cid, status) => {
      if (failConsentOnce && uid === user4.userId) {
        failConsentOnce = false;
        throw new Error('CONSENT_WRITE_TRANSIENT_FAILURE');
      }
      return origUpdateConsent(uid, cid, status);
    };
    try {
      const failConsentRes = await requestJson('/api/v1/safety/trusted-contacts', { token: user4.token });
      assert.equal(failConsentRes.status, 500);
    } finally {
      safetyRepository.updateTrustedContactConsentById = origUpdateConsent;
    }
    const retryConsentRes = await requestJson('/api/v1/safety/trusted-contacts', { token: user4.token });
    assert.equal(retryConsentRes.status, 200);
    const recoveredConsent = (retryConsentRes.json.data as { contacts: Array<{ name: string; consentConfirmed: boolean }> }).contacts;
    assert.equal(recoveredConsent.length, 1);
    assert.equal(recoveredConsent[0].name, 'Consent Retry Legacy');
    assert.equal(recoveredConsent[0].consentConfirmed, true);

    // 5. Lost DB response during addTrustedContact still reconciles CONFIRMED consent in catch path without duplicates
    const user5 = await createEligibleUser('12REG5', 'Women', 'Men', '+14155550192');
    await EmergencyContactModel.create({
      userId: user5.userId,
      name: 'Lost Ack Legacy',
      phone: '+14155550778',
      relation: 'Sister',
      consentToken: 'legacy-lost-ack',
      consentConfirmed: true,
      confirmedAt: new Date(),
    });
    const origAddLostAck = safetyRepository.addTrustedContact.bind(safetyRepository);
    safetyRepository.addTrustedContact = async (input) => {
      const created = await origAddLostAck(input);
      if (input.userId === user5.userId) {
        throw new Error('LOST_DB_ACK_AFTER_INSERT');
      }
      return created;
    };
    try {
      const lostAckRes = await requestJson('/api/v1/safety/trusted-contacts', { token: user5.token });
      assert.equal(lostAckRes.status, 200);
      const lostAckContacts = (lostAckRes.json.data as { contacts: Array<{ name: string; consentConfirmed: boolean }> }).contacts;
      assert.equal(lostAckContacts.length, 1);
      assert.equal(lostAckContacts[0].name, 'Lost Ack Legacy');
      assert.equal(lostAckContacts[0].consentConfirmed, true);
    } finally {
      safetyRepository.addTrustedContact = origAddLostAck;
    }
  });
});
