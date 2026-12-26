import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Writable } from 'node:stream';
import mongoose from 'mongoose';
import pino from 'pino';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { LOG_REDACT_PATHS, redactUrlForLog } from '../src/config/logger.js';
import { dateModeSessionRepository } from '../src/modules/dates/dateModeSession.repository.js';
import { DateModeSessionModel } from '../src/modules/dates/dateModeSession.model.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { datesService } from '../src/modules/dates/dates.service.js';
import { emergencyContactRepository } from '../src/modules/emergencyContact/emergencyContact.repository.js';
import { emergencyContactService } from '../src/modules/emergencyContact/emergencyContact.service.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import {
  meetupsService,
  resetPlaceValidatorForTests,
  setPlaceValidatorForTests,
} from '../src/modules/meetups/meetups.service.js';
import { safetyRepository } from '../src/modules/safety/safety.repository.js';
import { safetyService } from '../src/modules/safety/safety.service.js';
import {
  resetAlertDispatcherForTests,
  setAlertDispatcherForTests,
  sosService,
} from '../src/modules/sos/sos.service.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { runR1Migration } from '../src/scripts/migrateR1Collections.js';

let mongod: MongoMemoryServer | null = null;

describe('P1-FINAL Independent Audit Corrections (A, B, C, D)', () => {
  after(() => {
    resetAlertDispatcherForTests();
    resetPlaceValidatorForTests();
  });

  // =========================================================================
  // P1-FINAL-A: SOS Consent, Privacy, Redaction & Safe-Home Honesty
  // =========================================================================
  it('A1/A2/A3/A4: enforces CONFIRMED consent only, invalidates consent on phone change, hides private end-date fields, and prevents false safe-home claims', async () => {
    const sentToPhones: string[] = [];
    setAlertDispatcherForTests({
      async sendSosAlert(params) {
        sentToPhones.push(params.toPhone);
        return { providerMessageId: 'test-sid', ackAt: new Date().toISOString() };
      },
      async sendSosCancelled() {},
    });

    const userA = await userRepository.create({
      email: `p1fa-a-${Date.now()}@test.com`,
      displayName: 'UserA',
    });
    const userB = await userRepository.create({
      email: `p1fa-b-${Date.now()}@test.com`,
      displayName: 'UserB',
    });

    // 1. Unconfirmed legacy emergency contact CANNOT receive SOS link
    const savedEc = await emergencyContactService.saveContact(userA.id, {
      name: 'UnconfirmedEC',
      phone: '+919800001001',
      relation: 'Friend',
    });
    const unconfSos = await sosService.trigger(userA.id, { lat: 12.97, lng: 77.59 });
    assert.equal(unconfSos.deliveryStatus, 'NO_CONTACTS');
    assert.equal(unconfSos.alertDispatched, false);
    assert.equal(sentToPhones.length, 0);

    // Confirm emergency contact -> NOW eligible
    await emergencyContactService.confirmConsent(savedEc.consentToken!);
    const confSos = await sosService.trigger(userA.id, { lat: 12.97, lng: 77.59 });
    assert.equal(confSos.deliveryStatus, 'SENT');
    assert.deepEqual(sentToPhones, ['+919800001001']);
    await sosService.cancel(userA.id, { sosId: confSos.sosEvent.id });

    // Phone change resets emergency contact consent -> NO_CONTACTS again
    sentToPhones.length = 0;
    await emergencyContactService.saveContact(userA.id, {
      name: 'UnconfirmedEC',
      phone: '+919800001002',
      relation: 'Friend',
    });
    const afterChangeSos = await sosService.trigger(userA.id, { lat: 12.97, lng: 77.59 });
    assert.equal(afterChangeSos.deliveryStatus, 'NO_CONTACTS');
    assert.equal(sentToPhones.length, 0);

    // 2. Canonical TrustedContacts: only CONFIRMED receives SOS & share-date; PENDING/DECLINED/REVOKED excluded; phone change resets
    const tcPending = await safetyService.addTrustedContact(userA.id, {
      name: 'PendingTC',
      phone: '+919800002001',
      relation: 'Friend',
    });
    const tcDeclined = await safetyService.addTrustedContact(userA.id, {
      name: 'DeclinedTC',
      phone: '+919800002002',
      relation: 'Friend',
    });
    await safetyRepository.updateTrustedContactConsentById(
      userA.id,
      tcDeclined.contact.id,
      'DECLINED'
    );
    const tcConfirmed = await safetyService.addTrustedContact(userA.id, {
      name: 'ConfirmedTC',
      phone: '+919800002003',
      relation: 'Sibling',
    });
    await safetyService.confirmTrustedContact(tcConfirmed.consentToken!);

    const scSos = await safetyService.triggerSos(userA.id, {
      coordinates: { latitude: 12.97, longitude: 77.59 },
    });
    assert.equal(scSos.deliveryStatus, 'SENT');
    assert.equal(scSos.trustedContactsCount, 1);
    assert.deepEqual(
      scSos.trustedContactsAlerted.map((c) => c.name),
      ['ConfirmedTC']
    );
    assert.deepEqual(sentToPhones, ['+919800002003']);

    // Phone change on ConfirmedTC invalidates consent -> NO_CONTACTS
    sentToPhones.length = 0;
    await safetyService.updateTrustedContactPhone(
      userA.id,
      tcConfirmed.contact.id,
      '+919800002099'
    );
    const scAfterPhoneChange = await safetyService.triggerSos(userA.id, {});
    assert.equal(scAfterPhoneChange.deliveryStatus, 'NO_CONTACTS');
    assert.equal(scAfterPhoneChange.trustedContactsCount, 0);

    // shareDatePlan rejects unconfirmed recipients (ConfirmedTC is now PENDING after phone change)
    const match = await matchesRepository.createOrGetMatch(userA.id, userB.id);
    await assert.rejects(
      () =>
        safetyService.shareDatePlan(userA.id, {
          matchId: match.id,
          spotName: 'Public Park',
          scheduledTime: new Date(Date.now() + (258 * 3600 + 0 * 60) * 1000).toISOString(),
          recipientContactIds: [tcConfirmed.contact.id],
        }),
      (err: any) => err?.code === 'INVALID_SHARE_RECIPIENTS'
    );
    assert.ok(tcPending);

    // 3. Log redaction covers emergency-contact confirm routes, consentToken, confirmUrl
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        lines.push(chunk.toString('utf8'));
        cb();
      },
    });
    const log = pino(
      { level: 'debug', redact: { paths: LOG_REDACT_PATHS, censor: '[REDACTED]' } },
      sink
    );
    const secretConsentToken = 'ec_secret_token_998877';
    const redactedConfirmRoute = redactUrlForLog(
      `/api/v1/emergency-contact/confirm/${secretConsentToken}?token=${secretConsentToken}`
    );
    assert.equal(redactedConfirmRoute?.includes(secretConsentToken), false);
    log.info(
      {
        consentToken: secretConsentToken,
        confirmUrl: `http://localhost:4000/api/v1/emergency-contact/confirm/${secretConsentToken}`,
      },
      'Redaction check'
    );
    assert.equal(lines.join('\n').includes(secretConsentToken), false);

    // 4. End-date privacy & false safe-home notifications
    const m1 = await meetupsService.confirm(userA.id, {
      matchId: match.id,
      venueId: 'v-end',
      venueName: 'Quiet Cafe',
      lat: 12.97,
      lng: 77.59,
    });
    await meetupsService.confirm(userB.id, {
      matchId: match.id,
      venueId: 'v-end',
      venueName: 'Quiet Cafe',
      lat: 12.97,
      lng: 77.59,
      version: m1.version,
    });
    const activeMeetup = await meetupsService.startDateMode(m1.id, userA.id);

    // reachedHomeSafely = false + notifyEmergencyContact = true -> emergencyContactNotified MUST be false
    const endUnsafe = await meetupsService.end(activeMeetup.id, userA.id, {
      reachedHomeSafely: false,
      notifyEmergencyContact: true,
      feltSafe: false,
      wouldMeetAgain: false,
    });
    assert.equal(endUnsafe.emergencyContactNotified, false);

    // Partner B inspecting meetup sees NO feltSafe, wouldMeetAgain, reachedHomeSafely, or lastCheckinAt
    // Temporarily verify serialized response does not contain private fields
    const endJson = JSON.stringify(endUnsafe.meetup);
    assert.equal(endJson.includes('feltSafe'), false);
    assert.equal(endJson.includes('wouldMeetAgain'), false);
    assert.equal(endJson.includes('reachedHomeSafely'), false);
    assert.equal(endJson.includes('lastCheckinAt'), false);
  });

  // =========================================================================
  // P1-FINAL-B & C: Self-Approval Prevention, Material Fields & Canonical Linkage
  // =========================================================================
  it('B1/B2/C1/C2: prevents reschedule self-approval, protects all material venue fields, omits fabricated lat/lng 0, and persists exact canonical links', async () => {
    const userA = `p1fb-A-${Date.now()}`;
    const userB = `p1fb-B-${Date.now()}`;
    const match = await matchesRepository.createOrGetMatch(userA, userB);

    // 1. User A invites User B -> canonical DatePlan has no fabricated lat:0, lng:0
    setPlaceValidatorForTests(async (placeId: string) => ({
      placeId,
      name: 'Botanical Park',
      lat: undefined as unknown as number,
      lng: undefined as unknown as number,
      provider: 'google_places',
    }));
    const invite = await datesService.createInvite(userA, {
      matchId: match.id,
      placeId: 'gp-botanical-park',
      spotName: 'Botanical Park',
      spotCategory: 'Walk',
      distanceKm: 1.1,
      scheduledTime: new Date(Date.now() + 48 * 3600_000).toISOString(),
    });
    const planV1 = await datePlanRepository.findByLegacySource('dateinvites', invite.id);
    assert.ok(planV1);
    assert.equal(planV1.venue.lat, undefined);
    assert.equal(planV1.venue.lng, undefined);

    // 2. User B reschedules (v1 -> v2)
    await datesService.respondToInvite(userB, invite.id, {
      action: 'RESCHEDULE',
      version: 1,
      scheduledTime: new Date(Date.now() + 72 * 3600_000).toISOString(),
    });

    // 3. User B CANNOT self-accept their own reschedule!
    await assert.rejects(
      () =>
        datesService.respondToInvite(userB, invite.id, {
          action: 'ACCEPT',
          version: 2,
        }),
      (e: any) => e?.code === 'SELF_APPROVAL_FORBIDDEN'
    );

    // 4. User A CAN accept User B's reschedule with latest version 2 -> CONFIRMED with both approvals at v2
    const accepted = await datesService.respondToInvite(userA, invite.id, {
      action: 'ACCEPT',
      version: 2,
    });
    assert.equal(accepted.dateInvite?.status, 'ACCEPTED');
    const planV2 = await datePlanRepository.findById(planV1.id);
    assert.equal(planV2?.status, 'CONFIRMED');
    assert.equal(planV2?.approvals[userA]?.version, 2);
    assert.equal(planV2?.approvals[userB]?.version, 2);

    // 5. Material proposal field protection in meetupsService.confirm:
    // Same venueId ('one') with different venueName or lat MUST bump version and stay PENDING_CONFIRMATION (never confirm v1!)
    const prop1 = await meetupsService.confirm(userA, {
      matchId: match.id,
      venueId: 'one',
      venueName: 'Example',
      venueAddress: '100 Main St',
      lat: 12,
      lng: 77,
    });
    assert.equal(prop1.version, 1);
    assert.equal(prop1.status, 'PENDING_CONFIRMATION');
    assert.ok(prop1.datePlanId, 'Canonical datePlanId must be persisted immediately');
    assert.notEqual(prop1.datePlanId, prop1.id, 'datePlanId must NEVER equal meetup.id');

    const modified = await meetupsService.confirm(userB, {
      matchId: match.id,
      venueId: 'one',
      venueName: 'Different',
      venueAddress: '100 Main St',
      lat: 20,
      lng: 77,
      version: 1,
    });
    assert.equal(modified.status, 'PENDING_CONFIRMATION');
    assert.equal(modified.version, 2);

    // User A confirms exact v2 fields -> CONFIRMED
    const confirmed = await meetupsService.confirm(userA, {
      matchId: match.id,
      venueId: 'one',
      venueName: 'Different',
      venueAddress: '100 Main St',
      lat: 20,
      lng: 77,
      version: 2,
    });
    assert.equal(confirmed.status, 'CONFIRMED');
    assert.equal(confirmed.version, 2);
  });

  // =========================================================================
  // P1-FINAL-D: Migration Integrity, Provenance & Cross-Match Rejection
  // =========================================================================
  describe('D1–D5: Real MongoDB Migration Integrity & Provenance', () => {
    before(async () => {
      mongod = await MongoMemoryServer.create();
      await mongoose.connect(mongod.getUri());
      await Promise.all([
        MeetupModel.init(),
        DatePlanModel.init(),
        DateModeSessionModel.init(),
      ]);
    });

    after(async () => {
      await mongoose.disconnect();
      if (mongod) await mongod.stop();
    });

    it('rejects unactivated meetups and cross-match/cross-participant references, preserves DateModeSession provenance, and avoids fabricated coords', async () => {
      const db = mongoose.connection.db!;
      for (const col of ['dateinvites', 'meetups', 'dateplans', 'datemodesessions']) {
        await db.collection(col).deleteMany({});
      }

      const m1 = new mongoose.Types.ObjectId().toString();
      const m2 = new mongoose.Types.ObjectId().toString();
      const m4 = new mongoose.Types.ObjectId().toString();
      const inv1Id = new mongoose.Types.ObjectId();
      const inv2Id = new mongoose.Types.ObjectId();
      const inv4Id = new mongoose.Types.ObjectId();

      // Match 1 invite (no lat/lng in legacy doc -> must NOT fabricate 0,0)
      await db.collection('dateinvites').insertOne({
        _id: inv1Id,
        matchId: m1,
        proposerId: 'uA',
        recipientId: 'uB',
        spotName: 'Corner Cafe',
        spotCategory: 'Cafe',
        status: 'PENDING',
        createdAt: new Date(),
      });

      // Match 2 invite (used with unactivated CONFIRMED meetup)
      await db.collection('dateinvites').insertOne({
        _id: inv2Id,
        matchId: m2,
        proposerId: 'uC',
        recipientId: 'uD',
        spotName: 'City Park',
        spotCategory: 'Walk',
        status: 'ACCEPTED',
        createdAt: new Date(),
      });

      // Match 4 invite (independent match for genuine activated meetup — respects uniq_active_meetup_per_match)
      await db.collection('dateinvites').insertOne({
        _id: inv4Id,
        matchId: m4,
        proposerId: 'uC',
        recipientId: 'uD',
        spotName: 'Riverfront Cafe',
        spotCategory: 'Cafe',
        status: 'ACCEPTED',
        createdAt: new Date(),
      });

      // 1. PENDING_CONFIRMATION meetup (no activation evidence) -> MUST NOT create ENDED session!
      await db.collection('meetups').insertOne({
        _id: new mongoose.Types.ObjectId(),
        matchId: m1,
        users: ['uA', 'uB'],
        status: 'PENDING_CONFIRMATION',
        createdAt: new Date(),
      });

      // 2. CONFIRMED meetup with NO activatedAt -> MUST NOT create session!
      await db.collection('meetups').insertOne({
        _id: new mongoose.Types.ObjectId(),
        matchId: m2,
        users: ['uC', 'uD'],
        status: 'CONFIRMED',
        createdAt: new Date(),
      });

      // Pre-migrate invites so we can get inv1's canonical DatePlan _id for a cross-match test
      await runR1Migration({ dryRun: false });
      const plan1 = await DatePlanModel.findOne({ legacySourceId: inv1Id.toString() }).lean();
      assert.ok(plan1);
      assert.equal(plan1.venue.lat, undefined, 'Must not fabricate lat: 0');
      assert.equal(plan1.venue.lng, undefined, 'Must not fabricate lng: 0');
      assert.equal(await DateModeSessionModel.countDocuments({}), 0, 'Pending/Confirmed meetups must NOT create DateModeSessions');

      // 3. Cross-match meetup: belongs to M3/uC+uD but datePlanId points to plan1 (M1/uA+uB) -> REJECTED!
      const m3 = new mongoose.Types.ObjectId().toString();
      const crossMeetupId = new mongoose.Types.ObjectId();
      await db.collection('meetups').insertOne({
        _id: crossMeetupId,
        matchId: m3,
        users: ['uC', 'uD'],
        datePlanId: plan1._id.toString(),
        status: 'DATE_MODE_ACTIVE',
        startedByUserId: 'uC',
        activatedAt: new Date(),
        createdAt: new Date(),
      });

      // 4. Genuine activated meetup for independent match M4/uC+uD pointing cleanly to inv4 -> creates 1 ACTIVE session with legacySource provenance
      const validMeetupId = new mongoose.Types.ObjectId();
      await db.collection('meetups').insertOne({
        _id: validMeetupId,
        matchId: m4,
        users: ['uC', 'uD'],
        dateInviteId: inv4Id.toString(),
        status: 'DATE_MODE_ACTIVE',
        startedByUserId: 'uC',
        activatedAt: new Date(),
        createdAt: new Date(),
      });

      const migRes = await runR1Migration({ dryRun: false });
      assert.equal(migRes.dateModeSessions.conflictRejected, 1);
      assert.ok(migRes.dateModeSessions.manualReviewIds.includes(crossMeetupId.toString()));
      assert.equal(migRes.dateModeSessions.inserted, 1);

      const sessions = await DateModeSessionModel.find({}).lean();
      assert.equal(sessions.length, 1);
      const savedSession = await dateModeSessionRepository.findById(sessions[0]!._id.toString());
      assert.equal(savedSession?.legacySource, 'meetups');
      assert.equal(savedSession?.legacySourceId, validMeetupId.toString());
      assert.equal(savedSession?.matchId, m4);

      // Idempotent second run: 0 inserts, 0 repairs
      const rerun = await runR1Migration({ dryRun: false });
      assert.equal(rerun.datePlans.inserted, 0);
      assert.equal(rerun.dateModeSessions.inserted, 0);
      assert.equal(rerun.dateModeSessions.repaired, 0);
    });

    it('enforces uniq_active_meetup_per_match partial unique index for incompatible active meetups', async () => {
      const db = mongoose.connection.db!;
      await db.collection('meetups').deleteMany({});
      await MeetupModel.init();

      const indexesBefore = await db.collection('meetups').indexes();
      assert.ok(
        indexesBefore.some((idx) => idx.name === 'uniq_active_meetup_per_match' && idx.unique === true),
        'Production unique index uniq_active_meetup_per_match must exist before insert'
      );

      const matchId = new mongoose.Types.ObjectId().toString();
      await db.collection('meetups').insertOne({
        _id: new mongoose.Types.ObjectId(),
        matchId,
        users: ['uE', 'uF'],
        status: 'CONFIRMED',
        venueId: 'v-1',
        venueName: 'Cafe One',
        lat: 28.61,
        lng: 77.21,
        createdAt: new Date(),
      });

      await assert.rejects(
        () =>
          db.collection('meetups').insertOne({
            _id: new mongoose.Types.ObjectId(),
            matchId,
            users: ['uE', 'uF'],
            status: 'DATE_MODE_ACTIVE',
            venueId: 'v-1',
            venueName: 'Cafe One',
            lat: 28.61,
            lng: 77.21,
            activatedAt: new Date(),
            createdAt: new Date(),
          }),
        (err: { code?: number; message?: string }) =>
          err?.code === 11000 && Boolean(err?.message?.includes('uniq_active_meetup_per_match'))
      );

      const indexesAfter = await db.collection('meetups').indexes();
      assert.ok(
        indexesAfter.some((idx) => idx.name === 'uniq_active_meetup_per_match' && idx.unique === true),
        'Production unique index uniq_active_meetup_per_match must remain after test'
      );
    });
  });
});
