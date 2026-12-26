import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { DateInviteModel } from '../src/modules/dates/dateInvite.model.js';
import { DateModeSessionModel } from '../src/modules/dates/dateModeSession.model.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import { datesService } from '../src/modules/dates/dates.service.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import {
  meetupsService,
  resetPlaceValidatorForTests,
  setPlaceValidatorForTests,
} from '../src/modules/meetups/meetups.service.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { runR1Migration } from '../src/scripts/migrateR1Collections.js';

describe('Phase 1 Lost Write Acknowledgements & Same-Match Cross-Plan Conflicts (isolated MongoDB)', () => {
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
      phoneE164: `+1777${id.slice(-7)}`,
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

  it('A1: DatePlan transitionPlanAtomically commits then throws -> reconciles forward consistently', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'A1A'), seedUser(uB, 'A1B')]);
    const match = await createMatch(uA, uB);
    const invite = await datesService.createInvite(uA, {
      matchId: match.id,
      placeId: 'gp-ack-plan',
      spotName: 'Ack Plan Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1,
      scheduledTime: new Date(Date.now() + (474 * 3600 + 0 * 60) * 1000).toISOString(),
    });

    const orig = datePlanRepository.transitionPlanAtomically;
    try {
      datePlanRepository.transitionPlanAtomically = async (params) => {
        await orig.call(datePlanRepository, params);
        throw new Error('LOST_ACK_AFTER_DATEPLAN_COMMIT');
      };
      const res = await datesService.respondToInvite(uB, invite.id, {
        action: 'ACCEPT',
        version: 1,
      });
      assert.equal(res.dateInvite.status, 'ACCEPTED');
    } finally {
      datePlanRepository.transitionPlanAtomically = orig;
    }

    const invDb = await DateInviteModel.findById(invite.id).lean();
    const planDb = await DatePlanModel.findOne({ legacySourceId: invite.id }).lean();
    const matchDb = await MatchModel.findById(match.id).lean();
    assert.equal(invDb?.status, 'ACCEPTED');
    assert.equal(planDb?.status, 'CONFIRMED');
    assert.equal(matchDb?.status, 'CONFIRMED');
  });

  it('A2: matchesRepository.updateStatus commits then throws -> reconciles forward consistently', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'A2A'), seedUser(uB, 'A2B')]);
    const match = await createMatch(uA, uB);
    const invite = await datesService.createInvite(uA, {
      matchId: match.id,
      placeId: 'gp-ack-match',
      spotName: 'Ack Match Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1,
      scheduledTime: new Date(Date.now() + (475 * 3600 + 0 * 60) * 1000).toISOString(),
    });

    const orig = matchesRepository.updateStatus;
    try {
      matchesRepository.updateStatus = async (...args) => {
        await orig.apply(matchesRepository, args);
        throw new Error('LOST_ACK_AFTER_MATCH_COMMIT');
      };
      const res = await datesService.respondToInvite(uB, invite.id, {
        action: 'ACCEPT',
        version: 1,
      });
      assert.equal(res.dateInvite.status, 'ACCEPTED');
      assert.equal(res.match?.status, 'CONFIRMED');
    } finally {
      matchesRepository.updateStatus = orig;
    }

    const invDb = await DateInviteModel.findById(invite.id).lean();
    const planDb = await DatePlanModel.findOne({ legacySourceId: invite.id }).lean();
    const matchDb = await MatchModel.findById(match.id).lean();
    assert.equal(invDb?.status, 'ACCEPTED');
    assert.equal(planDb?.status, 'CONFIRMED');
    assert.equal(matchDb?.status, 'CONFIRMED');
  });

  it('A3: Meetup canonical datePlanRepository.updatePlan commits then throws -> reconciles forward consistently', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'A3A'), seedUser(uB, 'A3B')]);
    const match = await createMatch(uA, uB);

    const proposed = await meetupsService.confirm(uA, {
      matchId: match.id,
      venueId: 'v-ack',
      venueName: 'Ack Meetup Cafe',
      lat: 12.9,
      lng: 77.6,
    });
    assert.equal(proposed.status, 'PENDING_CONFIRMATION');

    const orig = datePlanRepository.updatePlan;
    try {
      datePlanRepository.updatePlan = async (planId, patch) => {
        await orig.call(datePlanRepository, planId, patch);
        throw new Error('LOST_ACK_AFTER_MEETUP_PLAN_COMMIT');
      };
      const confirmed = await meetupsService.confirm(uB, {
        matchId: match.id,
        venueId: 'v-ack',
        venueName: 'Ack Meetup Cafe',
        lat: 12.9,
        lng: 77.6,
        version: proposed.version,
      });
      assert.equal(confirmed.status, 'CONFIRMED');
    } finally {
      datePlanRepository.updatePlan = orig;
    }

    const meetupDb = await MeetupModel.findById(proposed.id).lean();
    const planDb = await DatePlanModel.findOne({ legacySourceId: proposed.id }).lean();
    assert.equal(meetupDb?.status, 'CONFIRMED');
    assert.equal(planDb?.status, 'CONFIRMED');
  });

  it('B1: same-match cross-plan DateModeSession conflict is rejected into manualReviewIds without inserting or reassigning', async () => {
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
      venue: { provider: 'places', externalId: 'vp1', name: 'Plan 1 Cafe' },
      legacySource: 'dateinvites',
      legacySourceId: `inv_p1_${matchId}`,
    });
    const p2 = await DatePlanModel.create({
      matchId,
      users: [uA, uB],
      proposerId: uA,
      status: 'CONFIRMED',
      version: 1,
      scheduledFor: now,
      activity: 'Cafe',
      venue: { provider: 'places', externalId: 'vp2', name: 'Plan 2 Cafe' },
      legacySource: 'dateinvites',
      legacySourceId: `inv_p2_${matchId}`,
    });

    const s1 = await DateModeSessionModel.create({
      datePlanId: p1._id.toString(),
      matchId,
      users: [uA, uB],
      startedByUserId: uA,
      startedAt: now,
      status: 'ACTIVE',
      legacySource: 'meetups',
      legacySourceId: `m_p1_${matchId}`,
    });

    const conflictingMeetupId = new mongoose.Types.ObjectId();
    await db.collection('meetups').insertOne({
      _id: conflictingMeetupId,
      matchId,
      users: [uA, uB],
      status: 'DATE_MODE_ACTIVE',
      activatedAt: now,
      startedByUserId: uA,
      datePlanId: p2._id.toString(),
      dateModeSessionId: s1._id.toString(),
      createdAt: now,
    });

    const dry = await runR1Migration({ dryRun: true });
    assert.equal(dry.dateModeSessions.inserted, 0);
    assert.equal(dry.dateModeSessions.conflictRejected, 1);
    assert.ok(dry.dateModeSessions.manualReviewIds.includes(conflictingMeetupId.toString()));

    const applied = await runR1Migration({ dryRun: false });
    assert.equal(applied.dateModeSessions.inserted, 0);
    assert.equal(applied.dateModeSessions.conflictRejected, 1);
    assert.ok(applied.dateModeSessions.manualReviewIds.includes(conflictingMeetupId.toString()));

    const allSessions = await DateModeSessionModel.find({}).lean();
    assert.equal(allSessions.length, 1);
    assert.equal(allSessions[0]!.datePlanId, p1._id.toString(), 'Existing session S1 must NOT be reassigned to P2');
  });
});
