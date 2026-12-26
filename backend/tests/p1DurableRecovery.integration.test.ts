import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { DateInviteModel } from '../src/modules/dates/dateInvite.model.js';
import { DateModeSessionModel } from '../src/modules/dates/dateModeSession.model.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import { datesRepository } from '../src/modules/dates/dates.repository.js';
import {
  datesService,
  reconcilePendingDateOperations,
} from '../src/modules/dates/dates.service.js';
import {
  PendingOperationModel,
} from '../src/modules/dates/pendingOperation.model.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import { meetupsRepository } from '../src/modules/meetups/meetups.repository.js';
import {
  meetupsService,
  resetPlaceValidatorForTests,
  setPlaceValidatorForTests,
} from '../src/modules/meetups/meetups.service.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { runR1Migration } from '../src/scripts/migrateR1Collections.js';

describe('Phase 1 Durable Recovery & Legacy Source Conflicts (isolated MongoDB)', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([
      UserModel.init(),
      MatchModel.init(),
      DateInviteModel.init(),
      DatePlanModel.init(),
      DateModeSessionModel.init(),
      MeetupModel.init(),
      PendingOperationModel.init(),
    ]);
    setPlaceValidatorForTests(async (placeId: string) => ({
      placeId,
      name: `Verified ${placeId}`,
      address: '123 Test St',
      lat: 12.9716,
      lng: 77.5946,
      provider: 'google_places',
      category: 'cafe',
      businessStatus: 'OPERATIONAL',
    }));
  });

  after(async () => {
    resetPlaceValidatorForTests();
    await mongoose.disconnect();
    await mongod.stop();
  });

  async function seedUser(id: string, name: string) {
    await UserModel.collection.insertOne({
      _id: new mongoose.Types.ObjectId(id),
      phoneE164: `+1888${id.slice(-7)}`,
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

  it('FIX 1A: DatePlan commit+throw+failed verification read stays durably PENDING and reconciles forward when DB recovers', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'DP1'), seedUser(uB, 'DP2')]);
    const match = await createMatch(uA, uB);
    const invite = await datesService.createInvite(uA, {
      matchId: match.id,
      placeId: 'gp-durable-plan',
      spotName: 'Durable Plan Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1,
      scheduledTime: new Date(Date.now() + (498 * 3600 + 0 * 60) * 1000).toISOString(),
    });

    const origWrite = datePlanRepository.transitionPlanAtomically;
    const origRead = datePlanRepository.findById;
    try {
      datePlanRepository.transitionPlanAtomically = async (params) => {
        await origWrite.call(datePlanRepository, params);
        throw new Error('LOST_ACK_DP');
      };
      datePlanRepository.findById = async () => {
        throw new Error('READ_OUTAGE_DP');
      };
      await assert.rejects(
        () => datesService.respondToInvite(uB, invite.id, { action: 'ACCEPT', version: 1 }),
        /LOST_ACK_DP/
      );
    } finally {
      datePlanRepository.transitionPlanAtomically = origWrite;
      datePlanRepository.findById = origRead;
    }

    const pendingCount = await PendingOperationModel.countDocuments({ entityId: invite.id, status: 'PENDING' });
    assert.equal(pendingCount, 1, 'Durable PendingOperation must persist while outcome is unknown');

    // Simulate connectivity restored / app restart reconciliation
    const rec = await reconcilePendingDateOperations();
    assert.ok(rec.reconciledForward >= 1);

    const invDb = await DateInviteModel.findById(invite.id).lean();
    const planDb = await DatePlanModel.findOne({ legacySourceId: invite.id }).lean();
    const matchDb = await MatchModel.findById(match.id).lean();
    assert.equal(invDb?.status, 'ACCEPTED');
    assert.equal(planDb?.status, 'CONFIRMED');
    assert.equal(matchDb?.status, 'CONFIRMED');
  });

  it('FIX 1B: DateInvite commit+throw+failed verification read does NOT roll back DatePlan and reconciles forward', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'DI1'), seedUser(uB, 'DI2')]);
    const match = await createMatch(uA, uB);
    const invite = await datesService.createInvite(uA, {
      matchId: match.id,
      placeId: 'gp-durable-invite',
      spotName: 'Durable Invite Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1,
      scheduledTime: new Date(Date.now() + (499 * 3600 + 0 * 60) * 1000).toISOString(),
    });

    const origWrite = datesRepository.transitionInviteAtomically;
    const origRead = datesRepository.findById;
    let afterWrite = false;
    try {
      datesRepository.transitionInviteAtomically = async (params) => {
        await origWrite.call(datesRepository, params);
        afterWrite = true;
        throw new Error('LOST_ACK_DI');
      };
      datesRepository.findById = async (id) => {
        if (afterWrite) throw new Error('READ_OUTAGE_DI');
        return origRead.call(datesRepository, id);
      };
      await assert.rejects(
        () => datesService.respondToInvite(uB, invite.id, { action: 'ACCEPT', version: 1 }),
        /LOST_ACK_DI/
      );
    } finally {
      datesRepository.transitionInviteAtomically = origWrite;
      datesRepository.findById = origRead;
    }

    const planMid = await DatePlanModel.findOne({ legacySourceId: invite.id }).lean();
    assert.equal(planMid?.status, 'CONFIRMED', 'Must NOT blindly roll back DatePlan on unknown read outcome');

    await reconcilePendingDateOperations();
    const invDb = await DateInviteModel.findById(invite.id).lean();
    const planDb = await DatePlanModel.findOne({ legacySourceId: invite.id }).lean();
    const matchDb = await MatchModel.findById(match.id).lean();
    assert.equal(invDb?.status, 'ACCEPTED');
    assert.equal(planDb?.status, 'CONFIRMED');
    assert.equal(matchDb?.status, 'CONFIRMED');
  });

  it('FIX 1C: Match commit+throw+failed verification read does NOT roll back and reconciles forward', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'M1'), seedUser(uB, 'M2')]);
    const match = await createMatch(uA, uB);
    const invite = await datesService.createInvite(uA, {
      matchId: match.id,
      placeId: 'gp-durable-match',
      spotName: 'Durable Match Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1,
      scheduledTime: new Date(Date.now() + (500 * 3600 + 0 * 60) * 1000).toISOString(),
    });

    const origWrite = matchesRepository.updateStatus;
    const origRead = matchesRepository.findById;
    let afterWrite = false;
    try {
      matchesRepository.updateStatus = async (...args) => {
        await origWrite.apply(matchesRepository, args);
        afterWrite = true;
        throw new Error('LOST_ACK_MATCH');
      };
      matchesRepository.findById = async (id) => {
        if (afterWrite) throw new Error('READ_OUTAGE_MATCH');
        return origRead.call(matchesRepository, id);
      };
      await assert.rejects(
        () => datesService.respondToInvite(uB, invite.id, { action: 'ACCEPT', version: 1 }),
        /LOST_ACK_MATCH/
      );
    } finally {
      matchesRepository.updateStatus = origWrite;
      matchesRepository.findById = origRead;
    }

    await reconcilePendingDateOperations();
    const invDb = await DateInviteModel.findById(invite.id).lean();
    const planDb = await DatePlanModel.findOne({ legacySourceId: invite.id }).lean();
    const matchDb = await MatchModel.findById(match.id).lean();
    assert.equal(invDb?.status, 'ACCEPTED');
    assert.equal(planDb?.status, 'CONFIRMED');
    assert.equal(matchDb?.status, 'CONFIRMED');
  });

  it('FIX 2: meetupsRepository.upsertConfirmation commit+throw reconciles forward with canonical DatePlan', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'MU1'), seedUser(uB, 'MU2')]);
    const match = await createMatch(uA, uB);

    const proposed = await meetupsService.confirm(uA, {
      matchId: match.id,
      venueId: 'v-mu-ack',
      venueName: 'Upsert Ack Cafe',
      lat: 12.9,
      lng: 77.6,
    });

    const origUpsert = meetupsRepository.upsertConfirmation;
    try {
      meetupsRepository.upsertConfirmation = async (input) => {
        await origUpsert.call(meetupsRepository, input);
        throw new Error('LOST_ACK_UPSERT');
      };
      const confirmed = await meetupsService.confirm(uB, {
        matchId: match.id,
        venueId: 'v-mu-ack',
        venueName: 'Upsert Ack Cafe',
        lat: 12.9,
        lng: 77.6,
        version: proposed.version,
      });
      assert.equal(confirmed.status, 'CONFIRMED');
    } finally {
      meetupsRepository.upsertConfirmation = origUpsert;
    }

    const meetupDb = await MeetupModel.findById(proposed.id).lean();
    const planDb = await DatePlanModel.findOne({ legacySourceId: proposed.id }).lean();
    assert.equal(meetupDb?.status, 'CONFIRMED');
    assert.equal(planDb?.status, 'CONFIRMED');
  });

  it('FIX 3: legacySourceId cross-plan conflict (without dateModeSessionId) is rejected without reassigning S1 from P1 to P2', async () => {
    const db = mongoose.connection.db!;
    for (const col of ['dateinvites', 'meetups', 'dateplans', 'datemodesessions']) {
      await db.collection(col).deleteMany({});
    }

    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    const matchId = new mongoose.Types.ObjectId().toString();
    const now = new Date();

    const p1 = await DatePlanModel.create({
      matchId,
      users: [uA, uB],
      proposerId: uA,
      status: 'CONFIRMED',
      version: 1,
      scheduledFor: now,
      activity: 'Cafe',
      venue: { provider: 'places', externalId: 'v-leg1', name: 'Plan 1 Cafe' },
      legacySource: 'dateinvites',
      legacySourceId: `leg_inv1_${matchId}`,
    });
    const p2 = await DatePlanModel.create({
      matchId,
      users: [uA, uB],
      proposerId: uA,
      status: 'CONFIRMED',
      version: 1,
      scheduledFor: now,
      activity: 'Cafe',
      venue: { provider: 'places', externalId: 'v-leg2', name: 'Plan 2 Cafe' },
      legacySource: 'dateinvites',
      legacySourceId: `leg_inv2_${matchId}`,
    });

    const meetupHId = new mongoose.Types.ObjectId();
    const s1 = await DateModeSessionModel.create({
      datePlanId: p1._id.toString(),
      matchId,
      users: [uA, uB],
      startedByUserId: uA,
      startedAt: now,
      status: 'ACTIVE',
      legacySource: 'meetups',
      legacySourceId: meetupHId.toString(),
    });

    await db.collection('meetups').insertOne({
      _id: meetupHId,
      matchId,
      users: [uA, uB],
      status: 'DATE_MODE_ACTIVE',
      activatedAt: now,
      startedByUserId: uA,
      datePlanId: p2._id.toString(),
      createdAt: now,
    });

    const dry = await runR1Migration({ dryRun: true });
    assert.equal(dry.dateModeSessions.conflictRejected, 1);
    assert.equal(dry.dateModeSessions.repaired, 0);
    assert.ok(dry.dateModeSessions.manualReviewIds.includes(meetupHId.toString()));

    const applied = await runR1Migration({ dryRun: false });
    assert.equal(applied.dateModeSessions.conflictRejected, 1);
    assert.equal(applied.dateModeSessions.inserted, 0);
    assert.equal(applied.dateModeSessions.repaired, 0);
    assert.ok(applied.dateModeSessions.manualReviewIds.includes(meetupHId.toString()));

    const s1After = await DateModeSessionModel.findById(s1._id).lean();
    assert.equal(s1After?.datePlanId, p1._id.toString(), 'Existing session S1 must remain linked to P1');
    assert.equal(await DateModeSessionModel.countDocuments({}), 1);
  });
});
