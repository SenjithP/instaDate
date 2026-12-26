import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { DateInviteModel } from '../src/modules/dates/dateInvite.model.js';
import { DateModeSessionModel } from '../src/modules/dates/dateModeSession.model.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import {
  datesService,
  reconcilePendingDateOperations,
} from '../src/modules/dates/dates.service.js';
import {
  PendingOperationModel,
  pendingOperationRepository,
} from '../src/modules/dates/pendingOperation.model.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { matchesService } from '../src/modules/matches/matches.service.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import { meetupsRepository } from '../src/modules/meetups/meetups.repository.js';
import {
  meetupsService,
  reconcilePendingMeetupOperation,
  resetPlaceValidatorForTests,
  setPlaceValidatorForTests,
} from '../src/modules/meetups/meetups.service.js';
import { BlockModel } from '../src/modules/safety/block.model.js';
import { safetyService } from '../src/modules/safety/safety.service.js';
import { UserModel } from '../src/modules/users/user.model.js';

describe('Phase 1 Recovery Safety Precedence & Durable Meetup Revision Recovery (isolated MongoDB)', () => {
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
      BlockModel.init(),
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
      phoneE164: `+1999${id.slice(-7)}`,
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

  it('FIX 1A: pending ACCEPT followed by unmatch NEVER reactivates match on retry or bulk recovery', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'SA1'), seedUser(uB, 'SA2')]);
    const match = await createMatch(uA, uB);
    const invite = await datesService.createInvite(uA, {
      matchId: match.id,
      placeId: 'gp-unmatch-safety',
      spotName: 'Unmatch Safety Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1,
      scheduledTime: new Date(Date.now() + (522 * 3600 + 0 * 60) * 1000).toISOString(),
    });

    const origWrite = datePlanRepository.transitionPlanAtomically;
    const origRead = datePlanRepository.findById;
    try {
      datePlanRepository.transitionPlanAtomically = async (params) => {
        await origWrite.call(datePlanRepository, params);
        throw new Error('LOST_ACK_UNMATCH');
      };
      datePlanRepository.findById = async () => {
        throw new Error('READ_FAIL_UNMATCH');
      };
      await assert.rejects(
        () => datesService.respondToInvite(uB, invite.id, { action: 'ACCEPT', version: 1 }),
        /LOST_ACK_UNMATCH/
      );
    } finally {
      datePlanRepository.transitionPlanAtomically = origWrite;
      datePlanRepository.findById = origRead;
    }

    // Unmatch BEFORE recovery runs
    await matchesService.unmatch(match.id, uA);
    assert.equal((await MatchModel.findById(match.id).lean())?.status, 'UNMATCHED');

    // Retry must be rejected and match must stay UNMATCHED
    await assert.rejects(() =>
      datesService.respondToInvite(uB, invite.id, { action: 'ACCEPT', version: 1 })
    );
    await reconcilePendingDateOperations();
    assert.equal((await MatchModel.findById(match.id).lean())?.status, 'UNMATCHED');
  });

  it('FIX 1B: pending ACCEPT followed by block NEVER reactivates match on retry or bulk recovery', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'SB1'), seedUser(uB, 'SB2')]);
    const match = await createMatch(uA, uB);
    const invite = await datesService.createInvite(uA, {
      matchId: match.id,
      placeId: 'gp-block-safety',
      spotName: 'Block Safety Cafe',
      spotCategory: 'Cafe',
      distanceKm: 1,
      scheduledTime: new Date(Date.now() + (523 * 3600 + 0 * 60) * 1000).toISOString(),
    });

    const origWrite = datePlanRepository.transitionPlanAtomically;
    const origRead = datePlanRepository.findById;
    try {
      datePlanRepository.transitionPlanAtomically = async (params) => {
        await origWrite.call(datePlanRepository, params);
        throw new Error('LOST_ACK_BLOCK');
      };
      datePlanRepository.findById = async () => {
        throw new Error('READ_FAIL_BLOCK');
      };
      await assert.rejects(
        () => datesService.respondToInvite(uB, invite.id, { action: 'ACCEPT', version: 1 }),
        /LOST_ACK_BLOCK/
      );
    } finally {
      datePlanRepository.transitionPlanAtomically = origWrite;
      datePlanRepository.findById = origRead;
    }

    // Block BEFORE recovery runs
    await safetyService.block(uA, { targetUserId: uB, reason: 'Safety' });
    assert.equal((await MatchModel.findById(match.id).lean())?.status, 'UNMATCHED');

    // Retry and bulk recovery must both leave match UNMATCHED
    await assert.rejects(() =>
      datesService.respondToInvite(uB, invite.id, { action: 'ACCEPT', version: 1 })
    );
    await reconcilePendingDateOperations();
    assert.equal((await MatchModel.findById(match.id).lean())?.status, 'UNMATCHED');
  });

  it('FIX 2: material venue revision commit + lost ack + failed read durably reconciles Meetup v2 & DatePlan v2 without creating v3', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'MV1'), seedUser(uB, 'MV2')]);
    const match = await createMatch(uA, uB);

    const proposed = await meetupsService.confirm(uA, {
      matchId: match.id,
      venueId: 'v-old',
      venueName: 'Old Cafe',
      lat: 12.9,
      lng: 77.6,
    });
    assert.equal(proposed.version, 1);

    const origUpsert = meetupsRepository.upsertConfirmation;
    const origFind = meetupsRepository.findActiveByMatchId;
    let afterWrite = false;
    try {
      meetupsRepository.upsertConfirmation = async (input) => {
        await origUpsert.call(meetupsRepository, input);
        afterWrite = true;
        throw new Error('LOST_ACK_REVISION');
      };
      meetupsRepository.findActiveByMatchId = async (mId) => {
        if (afterWrite) throw new Error('READ_FAIL_REVISION');
        return origFind.call(meetupsRepository, mId);
      };
      await assert.rejects(
        () =>
          meetupsService.confirm(uB, {
            matchId: match.id,
            venueId: 'v-new',
            venueName: 'New Cafe',
            lat: 12.95,
            lng: 77.65,
            version: 1,
          }),
        /LOST_ACK_REVISION/
      );
    } finally {
      meetupsRepository.upsertConfirmation = origUpsert;
      meetupsRepository.findActiveByMatchId = origFind;
    }

    // Confirm durable pending operation exists and Meetup is v2 while DatePlan is still v1
    const pending = await pendingOperationRepository.findPendingByMatch('MEETUP_CONFIRM', match.id);
    assert.ok(pending, 'Expected durable MEETUP_CONFIRM pending operation');
    const midMeetup = await MeetupModel.findById(proposed.id).lean();
    assert.equal(midMeetup?.version, 2);

    // Retry the exact same interrupted v1 revision -> reconciles to v2 (NOT v3, NOT STALE_APPROVAL)
    const retried = await meetupsService.confirm(uB, {
      matchId: match.id,
      venueId: 'v-new',
      venueName: 'New Cafe',
      lat: 12.95,
      lng: 77.65,
      version: 1,
    });
    assert.equal(retried.version, 2);
    assert.equal(retried.venueId, 'v-new');

    const finalMeetup = await MeetupModel.findById(proposed.id).lean();
    const finalPlan = await DatePlanModel.findOne({ legacySourceId: proposed.id }).lean();
    assert.equal(finalMeetup?.version, 2);
    assert.equal(finalPlan?.version, 2);
    assert.equal(finalPlan?.venue.externalId, 'v-new');
    assert.equal(finalMeetup?.status, 'PENDING_CONFIRMATION');

    // Unrelated stale v1 request is still rejected with STALE_APPROVAL
    await assert.rejects(
      () =>
        meetupsService.confirm(uA, {
          matchId: match.id,
          venueId: 'v-unrelated',
          venueName: 'Unrelated Cafe',
          lat: 12.99,
          lng: 77.69,
          version: 1,
        }),
      /STALE_APPROVAL|updated/i
    );

    // Direct reconciliation helper is harmless when already reconciled
    const noopOp = { ...pending, status: 'PENDING' as const };
    const noopOutcome = await reconcilePendingMeetupOperation(noopOp);
    assert.equal(noopOutcome, 'RECONCILED_FORWARD');
    assert.equal((await MeetupModel.findById(proposed.id).lean())?.version, 2);
  });
});
