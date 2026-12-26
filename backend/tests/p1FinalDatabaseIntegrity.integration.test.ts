import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { DateInviteModel } from '../src/modules/dates/dateInvite.model.js';
import { DateModeSessionModel } from '../src/modules/dates/dateModeSession.model.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import { datesRepository } from '../src/modules/dates/dates.repository.js';
import { datesService } from '../src/modules/dates/dates.service.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import {
  meetupsService,
  resetPlaceValidatorForTests,
  setPlaceValidatorForTests,
} from '../src/modules/meetups/meetups.service.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { runR1Migration } from '../src/scripts/migrateR1Collections.js';

describe('Phase 1 Final Database Integrity (3 Corrections, isolated MongoDB)', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([
      UserModel.init(),
      DateInviteModel.init(),
      DatePlanModel.init(),
      DateModeSessionModel.init(),
      MeetupModel.init(),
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
  });

  after(async () => {
    resetPlaceValidatorForTests();
    await mongoose.disconnect();
    await mongod.stop();
  });

  async function seedUser(id: string, name: string) {
    await UserModel.collection.insertOne({
      _id: new mongoose.Types.ObjectId(id),
      phoneE164: `+1666${id.slice(-7)}`,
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

  it('FIX 1: confirm() rejects foreign and dangling DatePlans BEFORE mutating Meetup or DatePlans', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    const uC = new mongoose.Types.ObjectId().toString();
    const uD = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'A'), seedUser(uB, 'B'), seedUser(uC, 'C'), seedUser(uD, 'D')]);

    const match1 = await createMatch(uA, uB);
    const match2 = await createMatch(uC, uD);

    const proposed = await meetupsService.confirm(uA, {
      matchId: match1.id,
      venueId: 'v-1',
      venueName: 'Original Cafe',
      lat: 12.9,
      lng: 77.6,
    });
    assert.equal(proposed.status, 'PENDING_CONFIRMATION');

    const foreignPlan = await datePlanRepository.createPlan({
      matchId: match2.id,
      users: [uC, uD],
      proposerId: uC,
      scheduledFor: new Date(),
      activity: 'Cafe',
      venue: { provider: 'places', externalId: 'v-2', name: 'Foreign Cafe' },
    });

    // Simulate historical inconsistent FK pointing Match 1 meetup to Match 2 DatePlan
    await MeetupModel.updateOne({ _id: proposed.id }, { $set: { datePlanId: foreignPlan.id } });
    const meetupBefore = await MeetupModel.findById(proposed.id).lean();
    const foreignBefore = await DatePlanModel.findById(foreignPlan.id).lean();

    await assert.rejects(
      () =>
        meetupsService.confirm(uB, {
          matchId: match1.id,
          venueId: 'v-1',
          venueName: 'Original Cafe',
          lat: 12.9,
          lng: 77.6,
          version: proposed.version,
        }),
      /CANONICAL_PLAN_CONFLICT|different match/i
    );

    const meetupAfter = await MeetupModel.findById(proposed.id).lean();
    const foreignAfter = await DatePlanModel.findById(foreignPlan.id).lean();
    assert.equal(meetupAfter?.status, 'PENDING_CONFIRMATION', 'Rejected confirm must NOT mutate Meetup status');
    assert.equal(meetupAfter?.version, meetupBefore?.version);
    assert.deepEqual(meetupAfter?.confirmations, meetupBefore?.confirmations);
    assert.equal(foreignAfter?.status, foreignBefore?.status);

    // Dangling DatePlan must also be rejected BEFORE mutation
    const danglingId = new mongoose.Types.ObjectId().toString();
    await MeetupModel.updateOne({ _id: proposed.id }, { $set: { datePlanId: danglingId } });
    await assert.rejects(
      () =>
        meetupsService.confirm(uB, {
          matchId: match1.id,
          venueId: 'v-1',
          venueName: 'Original Cafe',
          lat: 12.9,
          lng: 77.6,
          version: proposed.version,
        }),
      /CANONICAL_PLAN_MISSING|missing/i
    );
    const afterDangling = await MeetupModel.findById(proposed.id).lean();
    assert.equal(afterDangling?.status, 'PENDING_CONFIRMATION');

    // Canonical write failure rolls back Meetup confirmation
    const realPlan = await datePlanRepository.findByLegacySource('meetups', proposed.id);
    assert.ok(realPlan);
    await MeetupModel.updateOne({ _id: proposed.id }, { $set: { datePlanId: realPlan.id } });
    const origUpdatePlan = datePlanRepository.updatePlan;
    try {
      datePlanRepository.updatePlan = async () => {
        throw new Error('INJECTED_PLAN_WRITE_FAILURE');
      };
      await assert.rejects(
        () =>
          meetupsService.confirm(uB, {
            matchId: match1.id,
            venueId: 'v-1',
            venueName: 'Original Cafe',
            lat: 12.9,
            lng: 77.6,
            version: proposed.version,
          }),
        /INJECTED_PLAN_WRITE_FAILURE/
      );
    } finally {
      datePlanRepository.updatePlan = origUpdatePlan;
    }
    const afterWriteFail = await MeetupModel.findById(proposed.id).lean();
    assert.equal(afterWriteFail?.status, 'PENDING_CONFIRMATION');
  });

  it('FIX 2: thrown DateInvite transition rolls back DatePlan and allows retry; committed-then-threw reconciles forward', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await seedUser(uA, 'InvA');
    await seedUser(uB, 'InvB');

    // Scenario A: throws BEFORE committing DateInvite (ACCEPT)
    const match1 = await createMatch(uA, uB);
    const invite1 = await datesService.createInvite(uA, {
      matchId: match1.id,
      placeId: 'gp-fault-cafe',
      spotName: 'Fault Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1.0,
      scheduledTime: new Date(Date.now() + (378 * 3600 + 0 * 60) * 1000).toISOString(),
    });

    const origTransition = datesRepository.transitionInviteAtomically;
    try {
      datesRepository.transitionInviteAtomically = async () => {
        throw new Error('INJECTED_INVITE_EXCEPTION');
      };
      await assert.rejects(
        () => datesService.respondToInvite(uB, invite1.id, { action: 'ACCEPT', version: 1 }),
        /INJECTED_INVITE_EXCEPTION/
      );
    } finally {
      datesRepository.transitionInviteAtomically = origTransition;
    }

    const invAfterFail = await DateInviteModel.findById(invite1.id).lean();
    const planAfterFail = await DatePlanModel.findOne({ legacySourceId: invite1.id }).lean();
    assert.equal(invAfterFail?.status, 'PENDING');
    assert.equal(planAfterFail?.status, 'PROPOSED', 'DatePlan must roll back when DateInvite throws');

    // Subsequent valid retry succeeds cleanly
    const retryRes = await datesService.respondToInvite(uB, invite1.id, {
      action: 'ACCEPT',
      version: 1,
    });
    assert.equal(retryRes.dateInvite.status, 'ACCEPTED');

    // Scenario B: DateInvite write COMMITS then throws (reconciles forward without rolling back DatePlan)
    const uC = new mongoose.Types.ObjectId().toString();
    const uD = new mongoose.Types.ObjectId().toString();
    await seedUser(uC, 'InvC');
    await seedUser(uD, 'InvD');
    const match2 = await createMatch(uC, uD);
    const invite2 = await datesService.createInvite(uC, {
      matchId: match2.id,
      placeId: 'gp-commit-cafe',
      spotName: 'Commit Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1.0,
      scheduledTime: new Date(Date.now() + (402 * 3600 + 0 * 60) * 1000).toISOString(),
    });

    try {
      datesRepository.transitionInviteAtomically = async (params) => {
        await origTransition.call(datesRepository, params);
        throw new Error('NETWORK_DROP_AFTER_COMMIT');
      };
      const reconciled = await datesService.respondToInvite(uD, invite2.id, {
        action: 'ACCEPT',
        version: 1,
      });
      assert.equal(reconciled.dateInvite.status, 'ACCEPTED');
    } finally {
      datesRepository.transitionInviteAtomically = origTransition;
    }
    const finalInv2 = await DateInviteModel.findById(invite2.id).lean();
    const finalPlan2 = await DatePlanModel.findOne({ legacySourceId: invite2.id }).lean();
    assert.equal(finalInv2?.status, 'ACCEPTED');
    assert.equal(finalPlan2?.status, 'CONFIRMED');

    // Scenario C: Match update throws -> both DateInvite and DatePlan roll back
    const uE = new mongoose.Types.ObjectId().toString();
    const uF = new mongoose.Types.ObjectId().toString();
    await seedUser(uE, 'InvE');
    await seedUser(uF, 'InvF');
    const match3 = await createMatch(uE, uF);
    const invite3 = await datesService.createInvite(uE, {
      matchId: match3.id,
      placeId: 'gp-matchfail-cafe',
      spotName: 'MatchFail Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1.0,
      scheduledTime: new Date(Date.now() + (426 * 3600 + 0 * 60) * 1000).toISOString(),
    });

    const origMatchUpdate = matchesRepository.updateStatus;
    try {
      matchesRepository.updateStatus = async () => {
        throw new Error('INJECTED_MATCH_FAILURE');
      };
      await assert.rejects(
        () => datesService.respondToInvite(uF, invite3.id, { action: 'DECLINE', version: 1 }),
        /INJECTED_MATCH_FAILURE/
      );
    } finally {
      matchesRepository.updateStatus = origMatchUpdate;
    }
    const inv3After = await DateInviteModel.findById(invite3.id).lean();
    const plan3After = await DatePlanModel.findOne({ legacySourceId: invite3.id }).lean();
    assert.equal(inv3After?.status, 'PENDING');
    assert.equal(plan3After?.status, 'PROPOSED');

    // Scenario D: RESCHEDULE throws before committing DateInvite -> DatePlan rolls back to v1
    const origTrans2 = datesRepository.transitionInviteAtomically;
    try {
      datesRepository.transitionInviteAtomically = async () => {
        throw new Error('INJECTED_RESCHED_EXCEPTION');
      };
      await assert.rejects(
        () =>
          datesService.respondToInvite(uF, invite3.id, {
            action: 'RESCHEDULE',
            version: 1,
            scheduledTime: new Date(Date.now() + (450 * 3600 + 0 * 60) * 1000).toISOString(),
          }),
        /INJECTED_RESCHED_EXCEPTION/
      );
    } finally {
      datesRepository.transitionInviteAtomically = origTrans2;
    }
    const plan3AfterResched = await DatePlanModel.findOne({ legacySourceId: invite3.id }).lean();
    assert.equal(plan3AfterResched?.status, 'PROPOSED');
    assert.equal(plan3AfterResched?.version, 1);
  });

  it('FIX 3: migration rejects contradictory pre-activation meetups, outside starters, invalid chronology, and flags pre-existing invalid sessions', async () => {
    const db = mongoose.connection.db!;
    for (const col of ['dateinvites', 'meetups', 'dateplans', 'datemodesessions']) {
      await db.collection(col).deleteMany({});
    }

    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    const outsider = new mongoose.Types.ObjectId().toString();
    const m1 = new mongoose.Types.ObjectId().toString();
    const m2 = new mongoose.Types.ObjectId().toString();
    const m3 = new mongoose.Types.ObjectId().toString();
    const m4 = new mongoose.Types.ObjectId().toString();

    const makePlan = (mId: string, idx: number) =>
      DatePlanModel.create({
        matchId: mId,
        users: [uA, uB],
        proposerId: uA,
        status: 'CONFIRMED',
        version: 1,
        scheduledFor: new Date(),
        activity: 'Cafe',
        venue: { provider: 'places', externalId: `v-3-${idx}`, name: `Evidence Cafe ${idx}` },
        legacySource: 'dateinvites',
        legacySourceId: `inv3_${mId}`,
      });
    const [plan1, plan2, plan3, plan4] = await Promise.all([
      makePlan(m1, 1),
      makePlan(m2, 2),
      makePlan(m3, 3),
      makePlan(m4, 4),
    ]);

    const contradictoryPendingId = new mongoose.Types.ObjectId();
    const outsideStarterActiveId = new mongoose.Types.ObjectId();
    const badChronologyId = new mongoose.Types.ObjectId();
    const validActiveId = new mongoose.Types.ObjectId();
    const now = Date.now();

    await db.collection('meetups').insertMany([
      {
        _id: contradictoryPendingId,
        matchId: m1,
        users: [uA, uB],
        status: 'PENDING_CONFIRMATION',
        datePlanId: plan1._id.toString(),
        activatedAt: new Date(now - 60_000),
        startedByUserId: outsider,
        createdAt: new Date(now - 120_000),
      },
      {
        _id: outsideStarterActiveId,
        matchId: m2,
        users: [uA, uB],
        status: 'DATE_MODE_ACTIVE',
        datePlanId: plan2._id.toString(),
        activatedAt: new Date(now - 60_000),
        startedByUserId: outsider,
        createdAt: new Date(now - 120_000),
      },
      {
        _id: badChronologyId,
        matchId: m3,
        users: [uA, uB],
        status: 'COMPLETED',
        datePlanId: plan3._id.toString(),
        activatedAt: new Date(now),
        endedAt: new Date(now - 60_000),
        startedByUserId: uA,
        createdAt: new Date(now - 120_000),
      },
      {
        _id: validActiveId,
        matchId: m4,
        users: [uA, uB],
        status: 'DATE_MODE_ACTIVE',
        datePlanId: plan4._id.toString(),
        activatedAt: new Date(now - 60_000),
        startedByUserId: uA,
        createdAt: new Date(now - 120_000),
      },
    ]);

    const dry = await runR1Migration({ dryRun: true });
    assert.ok(dry.dateModeSessions.manualReviewIds.includes(contradictoryPendingId.toString()));
    assert.ok(dry.dateModeSessions.manualReviewIds.includes(outsideStarterActiveId.toString()));
    assert.ok(dry.dateModeSessions.manualReviewIds.includes(badChronologyId.toString()));
    assert.equal(await DateModeSessionModel.countDocuments({}), 0, 'Dry run must perform zero writes');

    const applied = await runR1Migration({ dryRun: false });
    assert.equal(applied.dateModeSessions.inserted, 1);
    assert.ok(applied.dateModeSessions.manualReviewIds.includes(contradictoryPendingId.toString()));
    assert.ok(applied.dateModeSessions.manualReviewIds.includes(outsideStarterActiveId.toString()));
    assert.ok(applied.dateModeSessions.manualReviewIds.includes(badChronologyId.toString()));

    const created = await DateModeSessionModel.find({}).lean();
    assert.equal(created.length, 1);
    assert.equal(created[0]!.startedByUserId, uA);
    assert.equal(created[0]!.status, 'ACTIVE');
    assert.equal(created[0]!.legacySourceId, validActiveId.toString());

    // Pre-existing invalid session with outside starter must be flagged even when plan/users match
    await DateModeSessionModel.updateOne(
      { _id: created[0]!._id },
      { $set: { startedByUserId: outsider } }
    );
    const rerun = await runR1Migration({ dryRun: false });
    assert.ok(rerun.dateModeSessions.manualReviewIds.includes(created[0]!._id.toString()));
    assert.equal(rerun.dateModeSessions.inserted, 0);
  });
});
