import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { logger } from '../src/config/logger.js';
import { DateInviteModel } from '../src/modules/dates/dateInvite.model.js';
import { DateModeSessionModel } from '../src/modules/dates/dateModeSession.model.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import { datesService } from '../src/modules/dates/dates.service.js';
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
import { TrustedContactModel } from '../src/modules/safety/trustedContact.model.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { runR1Migration } from '../src/scripts/migrateR1Collections.js';

describe('Phase 1 Final Seven Corrections (isolated MongoDB)', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    try {
      mongod = await MongoMemoryServer.create();
      await mongoose.connect(mongod.getUri());
      await Promise.all([
        UserModel.init(),
        DateInviteModel.init(),
        DatePlanModel.init(),
        DateModeSessionModel.init(),
        MeetupModel.init(),
        TrustedContactModel.init(),
      ]);
      setPlaceValidatorForTests(async (placeId: string) => ({
        placeId,
        name: `Verified ${placeId}`,
        address: '123 Test St',
        lat: 12.9716,
        lng: 77.5946,
        provider: 'google_places',
        businessStatus: 'OPERATIONAL',
      }));
    } catch (err) {
      console.error('BEFORE_HOOK_ERROR:', err);
      await mongoose.disconnect().catch(() => {});
      await mongod?.stop().catch(() => {});
      throw err;
    }
  });

  after(async () => {
    resetAlertDispatcherForTests();
    resetPlaceValidatorForTests();
    await mongoose.disconnect();
    await mongod.stop();
  });

  async function seedUser(id: string, name: string) {
    await UserModel.collection.insertOne({
      _id: new mongoose.Types.ObjectId(id),
      phoneE164: `+1555${id.slice(-7)}`,
      displayName: name,
      onboardingCompleted: true,
      isAdultVerified: true,
      isPhotoVerified: true,
      communityRulesAcceptedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  async function createMatch(uA: string, uB: string) {
    const { match } = await matchesRepository.createOrGetMatchWithStatus(
      uA,
      uB,
      new Date(Date.now() + 86400_000)
    );
    return match;
  }

  it('FIX 1: date invitation exposes version contract and blocks missing/legacy bypass', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await seedUser(uA, 'Alice');
    await seedUser(uB, 'Bob');

    const match = await createMatch(uA, uB);
    const invite = await datesService.createInvite(uA, {
      matchId: match.id,
      placeId: 'gp-sunset-cafe',
      spotName: 'Sunset Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1.2,
      scheduledTime: new Date(Date.now() + 48 * 3600_000).toISOString(),
    });

    assert.equal(invite.version, 1);
    assert.equal(invite.proposerId, uA);
    assert.equal(invite.recipientId, uB);
    assert.ok(invite.datePlanId);

    // Missing version must be rejected
    await assert.rejects(
      () => datesService.respondToInvite(uB, invite.id, { action: 'ACCEPT' }),
      /VERSION_REQUIRED|version/i
    );

    // Future version must be rejected
    await assert.rejects(
      () => datesService.respondToInvite(uB, invite.id, { action: 'ACCEPT', version: 99 }),
      /STALE_APPROVAL|updated/i
    );

    // Legacy invite without canonical DatePlan must NOT bypass version validation
    const legacyDoc = await DateInviteModel.create({
      matchId: match.id,
      proposerId: uA,
      recipientId: uB,
      spotName: 'Legacy Spot',
      spotCategory: 'Cafe',
      distanceKm: 1,
      scheduledTime: new Date(Date.now() + (283 * 3600 + 0 * 60) * 1000).toISOString(),
      status: 'PENDING',
    });
    await assert.rejects(
      () => datesService.respondToInvite(uB, legacyDoc._id.toString(), { action: 'ACCEPT' }),
      /version/i
    );
    await assert.rejects(
      () => datesService.respondToInvite(uB, legacyDoc._id.toString(), { action: 'ACCEPT', version: 1 }),
      /missing/i
    );

    // Valid accept with actual version succeeds
    const accepted = await datesService.respondToInvite(uB, invite.id, {
      action: 'ACCEPT',
      version: invite.version,
    });
    assert.equal(accepted.dateInvite.status, 'ACCEPTED');
    assert.equal(accepted.dateInvite.version, 1);
  });

  it('FIX 2: concurrent ACCEPT vs RESCHEDULE, ACCEPT vs DECLINE, and duplicate ACCEPT allow exactly one winner', async () => {
    const scenarios: Array<{
      label: string;
      actions: Array<{ action: 'ACCEPT' | 'DECLINE' | 'RESCHEDULE'; scheduledTime?: string }>;
    }> = [
      {
        label: 'ACCEPT vs RESCHEDULE',
        actions: [
          { action: 'ACCEPT' },
          { action: 'RESCHEDULE', scheduledTime: new Date(Date.now() + (308 * 3600 + 0 * 60) * 1000).toISOString() },
        ],
      },
      {
        label: 'ACCEPT vs DECLINE',
        actions: [{ action: 'ACCEPT' }, { action: 'DECLINE' }],
      },
      {
        label: 'Competing RESCHEDULE',
        actions: [
          { action: 'RESCHEDULE', scheduledTime: new Date(Date.now() + (330 * 3600 + 0 * 60) * 1000).toISOString() },
          { action: 'RESCHEDULE', scheduledTime: new Date(Date.now() + (333 * 3600 + 0 * 60) * 1000).toISOString() },
        ],
      },
      {
        label: 'Duplicate ACCEPT',
        actions: [{ action: 'ACCEPT' }, { action: 'ACCEPT' }],
      },
    ];

    for (const s of scenarios) {
      const uA = new mongoose.Types.ObjectId().toString();
      const uB = new mongoose.Types.ObjectId().toString();
      await seedUser(uA, 'P1');
      await seedUser(uB, 'P2');
      const match = await createMatch(uA, uB);
      const invite = await datesService.createInvite(uA, {
        matchId: match.id,
        placeId: 'gp-race-cafe',
        spotName: 'Race Cafe',
        spotCategory: 'Cafe',
        distanceKm: 0.8,
        scheduledTime: new Date(Date.now() + 48 * 3600_000).toISOString(),
      });

      const results = await Promise.allSettled(
        s.actions.map((a) =>
          datesService.respondToInvite(uB, invite.id, {
            ...a,
            version: invite.version,
          })
        )
      );

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      assert.equal(fulfilled.length, 1, `${s.label}: expected exactly 1 fulfilled, got ${fulfilled.length}`);

      const finalInvite = await DateInviteModel.findById(invite.id).lean();
      const finalPlan = await DatePlanModel.findOne({ legacySourceId: invite.id }).lean();
      assert.ok(finalInvite && finalPlan);

      const statusPairs = new Map([
        ['ACCEPTED', 'CONFIRMED'],
        ['DECLINED', 'DECLINED'],
        ['RESCHEDULED', 'COUNTERED'],
      ]);
      assert.equal(
        finalPlan.status,
        statusPairs.get(finalInvite.status),
        `${s.label}: inconsistent DateInvite(${finalInvite.status}) vs DatePlan(${finalPlan.status})`
      );
      assert.equal(finalPlan.version, finalInvite.version ?? 1);
    }
  });

  it('FIX 3: trusted-contact & emergency-contact consent tokens are single-use and cannot restore revoked/declined consent', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    await seedUser(uA, 'ConsentUser');

    const added = await safetyService.addTrustedContact(uA, {
      name: 'Friend',
      phone: '+15551112222',
      relation: 'Friend',
    });
    assert.ok(added.consentToken);
    const originalToken = added.consentToken!;

    // Concurrent confirmations with same token: exactly one succeeds
    const confirmResults = await Promise.allSettled([
      safetyService.confirmTrustedContact(originalToken),
      safetyService.confirmTrustedContact(originalToken),
    ]);
    assert.equal(confirmResults.filter((r) => r.status === 'fulfilled').length, 1);

    // Revoke consent and replay original token: must fail & remain REVOKED
    await safetyRepository.updateTrustedContactConsentById(uA, added.contact.id, 'REVOKED');
    await assert.rejects(() => safetyService.confirmTrustedContact(originalToken));
    const afterRevoke = await safetyRepository.listTrustedContacts(uA);
    assert.equal(afterRevoke[0]!.consentStatus, 'REVOKED');

    // SOS after failed replay must NOT dispatch to revoked contact
    let sosDispatches = 0;
    setAlertDispatcherForTests({
      async sendSosAlert() {
        sosDispatches += 1;
      },
      async sendSosCancelled() {},
    });
    const sosRes = await safetyService.triggerSos(uA, { notes: 'test' });
    assert.equal(sosDispatches, 0);
    assert.equal(sosRes.deliveryStatus, 'NO_CONTACTS');

    // Phone replacement rotates token & invalidates old token
    const saved = await safetyService.updateTrustedContactPhone(uA, added.contact.id, '+15553334444');
    assert.equal(saved.consentStatus, 'PENDING');
    await assert.rejects(() => safetyService.confirmTrustedContact(originalToken));

    // Emergency contact single-use confirmation token
    const ec = await emergencyContactService.saveContact(uA, {
      name: 'EC',
      phone: '+15554445555',
      relation: 'Sister',
    });
    assert.ok(ec.consentToken);
    await emergencyContactService.confirmConsent(ec.consentToken!);
    await assert.rejects(() => emergencyContactService.confirmConsent(ec.consentToken!));
  });

  it('FIX 4: provider exceptions never leak sensitive tracking URLs/tokens in application logs', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    await seedUser(uA, 'PrivacyUser');
    const ec = await emergencyContactService.saveContact(uA, {
      name: 'EC',
      phone: '+15556667777',
      relation: 'Brother',
    });
    await emergencyContactService.confirmConsent(ec.consentToken!);

    const loggedLines: string[] = [];
    const origError = logger.error.bind(logger);
    (logger as any).error = (...args: unknown[]) => {
      loggedLines.push(JSON.stringify(args));
    };

    try {
      let leakedUrl = '';
      setAlertDispatcherForTests({
        async sendSosAlert(params) {
          leakedUrl = params.liveTrackingUrl;
          throw new Error(`Provider rejected URL=${params.liveTrackingUrl} phone=${params.toPhone}`);
        },
        async sendSosCancelled() {},
      });

      const res = await sosService.trigger(uA, { lat: 12.9716, lng: 77.5946 });
      assert.equal(res.deliveryStatus, 'PROVIDER_FAILED');
      assert.ok(leakedUrl.length > 0);
      const token = leakedUrl.split('/').pop()!;
      const joined = loggedLines.join('\n');
      assert.equal(joined.includes(token), false, 'Raw SOS tracking token must not appear in logs');
      assert.equal(joined.includes(leakedUrl), false, 'Raw liveTrackingUrl must not appear in logs');
      assert.equal(joined.includes('+15556667777'), false, 'Raw contact phone must not appear in logs');
    } finally {
      (logger as any).error = origError;
      resetAlertDispatcherForTests();
    }
  });

  it('FIX 5: safe-home notification uses dedicated channel and NEVER invokes sendSosCancelled', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await seedUser(uA, 'HomeA');
    await seedUser(uB, 'HomeB');

    const ec = await emergencyContactService.saveContact(uA, {
      name: 'Mom',
      phone: '+15558889999',
      relation: 'Mother',
    });
    await emergencyContactService.confirmConsent(ec.consentToken!);

    const match = await createMatch(uA, uB);
    const m1 = await meetupsService.confirm(uA, {
      matchId: match.id,
      venueId: 'v-home',
      venueName: 'Cafe Home',
      lat: 12.9,
      lng: 77.6,
    });
    await meetupsService.confirm(uB, {
      matchId: match.id,
      venueId: 'v-home',
      venueName: 'Cafe Home',
      lat: 12.9,
      lng: 77.6,
      version: m1.version,
    });

    let sosAlerts = 0;
    let sosCancels = 0;
    let safeHomes = 0;
    setAlertDispatcherForTests({
      async sendSosAlert() {
        sosAlerts += 1;
      },
      async sendSosCancelled() {
        sosCancels += 1;
      },
      async sendSafeHomeNotification() {
        safeHomes += 1;
      },
    });

    await meetupsService.startDateMode(m1.id, uA);
    const ended = await meetupsService.end(m1.id, uA, {
      reachedHomeSafely: true,
      notifyEmergencyContact: true,
      feltSafe: true,
    });
    assert.equal(ended.emergencyContactNotified, true);
    assert.equal(sosAlerts, 0);
    assert.equal(sosCancels, 0);
    assert.equal(safeHomes, 1);

    // Confirm reachedHomeSafely=false sends zero notifications
    const endedUnsafe = await meetupsService.end(m1.id, uA, {
      reachedHomeSafely: false,
      notifyEmergencyContact: true,
    });
    assert.equal(endedUnsafe.emergencyContactNotified, false);
    assert.equal(sosCancels, 0);
    assert.equal(safeHomes, 1);
    resetAlertDispatcherForTests();
  });

  it('FIX 6: startDateMode fails closed on foreign, proposed, unapproved, and dangling DatePlans', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    const uC = new mongoose.Types.ObjectId().toString();
    const uD = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'A'), seedUser(uB, 'B'), seedUser(uC, 'C'), seedUser(uD, 'D')]);

    const match1 = await createMatch(uA, uB);
    const match2 = await createMatch(uC, uD);

    const m1 = await meetupsService.confirm(uA, {
      matchId: match1.id,
      venueId: 'v-m1',
      venueName: 'Match1 Cafe',
      lat: 12.91,
      lng: 77.61,
    });
    await meetupsService.confirm(uB, {
      matchId: match1.id,
      venueId: 'v-m1',
      venueName: 'Match1 Cafe',
      lat: 12.91,
      lng: 77.61,
      version: m1.version,
    });

    const foreignPlan = await datePlanRepository.createPlan({
      matchId: match2.id,
      users: [uC, uD],
      proposerId: uC,
      scheduledFor: new Date(),
      activity: 'Cafe',
      venue: { provider: 'places', externalId: 'v-m2', name: 'Match2 Cafe' },
    });

    // Corrupt meetup to link foreign PROPOSED DatePlan
    await MeetupModel.updateOne({ _id: m1.id }, { $set: { datePlanId: foreignPlan.id } });
    await assert.rejects(
      () => meetupsService.startDateMode(m1.id, uA),
      /CANONICAL_PLAN_CONFLICT|different match/i
    );

    const afterAttempt = await MeetupModel.findById(m1.id).lean();
    assert.equal(afterAttempt?.status, 'CONFIRMED');
    const foreignAfter = await DatePlanModel.findById(foreignPlan.id).lean();
    assert.equal(foreignAfter?.status, 'PROPOSED');

    // Dangling canonical reference must fail closed without manufacturing a plan
    const danglingId = new mongoose.Types.ObjectId().toString();
    await MeetupModel.updateOne({ _id: m1.id }, { $set: { datePlanId: danglingId } });
    await assert.rejects(
      () => meetupsService.startDateMode(m1.id, uA),
      /CANONICAL_PLAN_MISSING|confirmed canonical/i
    );
  });

  it('FIX 7: migration rejects dangling/foreign session references and does not fabricate activation metadata', async () => {
    const db = mongoose.connection.db!;
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    const matchId = new mongoose.Types.ObjectId().toString();
    const danglingSessionId = new mongoose.Types.ObjectId().toString();

    const plan = await DatePlanModel.create({
      matchId,
      users: [uA, uB],
      proposerId: uA,
      status: 'CONFIRMED',
      version: 1,
      scheduledFor: new Date(),
      activity: 'Cafe',
      venue: { provider: 'places', externalId: 'v-mig', name: 'Migration Cafe' },
      legacySource: 'dateinvites',
      legacySourceId: `inv_${matchId}`,
    });

    const pendingMeetupId = new mongoose.Types.ObjectId();
    await db.collection('meetups').insertOne({
      _id: pendingMeetupId,
      matchId,
      users: [uA, uB],
      status: 'PENDING_CONFIRMATION',
      datePlanId: plan._id.toString(),
      dateModeSessionId: danglingSessionId,
      venueId: 'v-mig',
      venueName: 'Migration Cafe',
      lat: 12.9,
      lng: 77.6,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Dry run must perform zero writes and report manual review
    const dryRun = await runR1Migration({ dryRun: true });
    assert.ok(dryRun.dateModeSessions.notActivatedSkipped >= 1);
    assert.ok(dryRun.dateModeSessions.manualReviewIds.includes(pendingMeetupId.toString()));
    const dryCreated = await DateModeSessionModel.findOne({ legacySourceId: pendingMeetupId.toString() }).lean();
    assert.equal(dryCreated, null);

    // Apply run must still NOT fabricate a DateModeSession for dangling reference
    const applied = await runR1Migration({ dryRun: false });
    assert.ok(applied.dateModeSessions.notActivatedSkipped >= 1);
    assert.ok(applied.dateModeSessions.manualReviewIds.includes(pendingMeetupId.toString()));
    const afterApply = await DateModeSessionModel.findOne({ legacySourceId: pendingMeetupId.toString() }).lean();
    assert.equal(afterApply, null);
  });
});
