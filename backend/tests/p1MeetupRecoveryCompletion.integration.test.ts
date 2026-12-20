import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import {
  PendingOperationModel,
  pendingOperationRepository,
} from '../src/modules/dates/pendingOperation.model.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import { meetupsRepository } from '../src/modules/meetups/meetups.repository.js';
import { meetupsService } from '../src/modules/meetups/meetups.service.js';
import { UserModel } from '../src/modules/users/user.model.js';

describe('Phase 1 Meetup Recovery Completion (F1, F2, F3 — isolated MongoDB)', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([
      UserModel.init(),
      MatchModel.init(),
      DatePlanModel.init(),
      MeetupModel.init(),
      PendingOperationModel.init(),
    ]);
  });

  after(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  async function seedUser(id: string, name: string) {
    await UserModel.collection.insertOne({
      _id: new mongoose.Types.ObjectId(id),
      phoneE164: `+1444${id.slice(-7)}`,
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

  it('F1: initial meetup proposal commit + lost ack + failed read persists durable recovery and retries safely without VERSION_REQUIRED', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'F1A'), seedUser(uB, 'F1B')]);
    const match = await createMatch(uA, uB);

    const origUpsert = meetupsRepository.upsertConfirmation;
    const origFind = meetupsRepository.findActiveByMatchId;
    let afterWrite = false;
    try {
      meetupsRepository.upsertConfirmation = async (input) => {
        await origUpsert.call(meetupsRepository, input);
        afterWrite = true;
        throw new Error('LOST_ACK_INIT');
      };
      meetupsRepository.findActiveByMatchId = async (mId) => {
        if (afterWrite) throw new Error('READ_FAIL_INIT');
        return origFind.call(meetupsRepository, mId);
      };
      await assert.rejects(
        () =>
          meetupsService.confirm(uA, {
            matchId: match.id,
            venueId: 'v-init',
            venueName: 'Init Cafe',
            venueAddress: '10 First Ave',
            lat: 12.9,
            lng: 77.6,
          }),
        /LOST_ACK_INIT/
      );
    } finally {
      meetupsRepository.upsertConfirmation = origUpsert;
      meetupsRepository.findActiveByMatchId = origFind;
    }

    const pending = await pendingOperationRepository.findPendingByMatch('MEETUP_CONFIRM', match.id);
    assert.ok(pending, 'Initial meetup proposal must persist a durable pending operation');

    // Retry identical initial request without version -> reconciles cleanly with 1 Meetup + 1 linked DatePlan
    const recovered = await meetupsService.confirm(uA, {
      matchId: match.id,
      venueId: 'v-init',
      venueName: 'Init Cafe',
      venueAddress: '10 First Ave',
      lat: 12.9,
      lng: 77.6,
    });
    assert.equal(recovered.status, 'PENDING_CONFIRMATION');
    assert.equal(recovered.version, 1);
    assert.ok(recovered.datePlanId);

    assert.equal(await MeetupModel.countDocuments({ matchId: match.id }), 1);
    assert.equal(await DatePlanModel.countDocuments({ matchId: match.id }), 1);
    assert.equal(await PendingOperationModel.countDocuments({ matchId: match.id, status: 'PENDING' }), 0);
  });

  it('F2: retry with changed venueAddress is NOT treated as an identical retry', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'F2A'), seedUser(uB, 'F2B')]);
    const match = await createMatch(uA, uB);

    await meetupsService.confirm(uA, {
      matchId: match.id,
      venueId: 'v-addr',
      venueName: 'Spot1',
      venueAddress: '100 Main St',
      lat: 12.9,
      lng: 77.6,
    });

    const origUpsert = meetupsRepository.upsertConfirmation;
    const origFind = meetupsRepository.findActiveByMatchId;
    let afterWrite = false;
    try {
      meetupsRepository.upsertConfirmation = async (input) => {
        await origUpsert.call(meetupsRepository, input);
        afterWrite = true;
        throw new Error('LOST_ACK_ADDR');
      };
      meetupsRepository.findActiveByMatchId = async (mId) => {
        if (afterWrite) throw new Error('READ_FAIL_ADDR');
        return origFind.call(meetupsRepository, mId);
      };
      await assert.rejects(
        () =>
          meetupsService.confirm(uB, {
            matchId: match.id,
            venueId: 'v-addr2',
            venueName: 'Spot2',
            venueAddress: 'Original address',
            lat: 12.95,
            lng: 77.65,
            version: 1,
          }),
        /LOST_ACK_ADDR/
      );
    } finally {
      meetupsRepository.upsertConfirmation = origUpsert;
      meetupsRepository.findActiveByMatchId = origFind;
    }

    // Retry with DIFFERENT venueAddress must be rejected with STALE_APPROVAL (not false success!)
    await assert.rejects(
      () =>
        meetupsService.confirm(uB, {
          matchId: match.id,
          venueId: 'v-addr2',
          venueName: 'Spot2',
          venueAddress: 'Other address',
          lat: 12.95,
          lng: 77.65,
          version: 1,
        }),
      /STALE_APPROVAL|updated/i
    );

    const finalPlan = await DatePlanModel.findOne({ matchId: match.id }).lean();
    assert.equal(finalPlan?.version, 2);
    assert.equal(finalPlan?.venue.address, 'Original address');
  });

  it('F3: approval followed by same-venueId name revision has distinct operation key and recovers cleanly to v2', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'F3A'), seedUser(uB, 'F3B')]);
    const match = await createMatch(uA, uB);

    await meetupsService.confirm(uA, {
      matchId: match.id,
      venueId: 'v-same',
      venueName: 'Venue X',
      lat: 12.9,
      lng: 77.6,
    });
    const confirmed = await meetupsService.confirm(uB, {
      matchId: match.id,
      venueId: 'v-same',
      venueName: 'Venue X',
      lat: 12.9,
      lng: 77.6,
      version: 1,
    });
    assert.equal(confirmed.status, 'CONFIRMED');
    assert.equal(confirmed.version, 1);

    const origUpsert = meetupsRepository.upsertConfirmation;
    const origFind = meetupsRepository.findActiveByMatchId;
    let afterWrite = false;
    try {
      meetupsRepository.upsertConfirmation = async (input) => {
        await origUpsert.call(meetupsRepository, input);
        afterWrite = true;
        throw new Error('LOST_ACK_SAME_VENUE_REV');
      };
      meetupsRepository.findActiveByMatchId = async (mId) => {
        if (afterWrite) throw new Error('READ_FAIL_SAME_VENUE_REV');
        return origFind.call(meetupsRepository, mId);
      };
      await assert.rejects(
        () =>
          meetupsService.confirm(uB, {
            matchId: match.id,
            venueId: 'v-same',
            venueName: 'Venue X Revised',
            lat: 12.9,
            lng: 77.6,
            version: 1,
          }),
        /LOST_ACK_SAME_VENUE_REV/
      );
    } finally {
      meetupsRepository.upsertConfirmation = origUpsert;
      meetupsRepository.findActiveByMatchId = origFind;
    }

    // Retrying the exact revised operation must NOT collide with the earlier approval key!
    const retried = await meetupsService.confirm(uB, {
      matchId: match.id,
      venueId: 'v-same',
      venueName: 'Venue X Revised',
      lat: 12.9,
      lng: 77.6,
      version: 1,
    });
    assert.equal(retried.version, 2);
    assert.equal(retried.venueName, 'Venue X Revised');

    const finalMeetup = await MeetupModel.findById(confirmed.id).lean();
    const finalPlan = await DatePlanModel.findOne({ legacySourceId: confirmed.id }).lean();
    assert.equal(finalMeetup?.version, 2);
    assert.equal(finalPlan?.version, 2);
    assert.equal(finalPlan?.venue.name, 'Venue X Revised');
    assert.equal(await PendingOperationModel.countDocuments({ matchId: match.id, status: 'PENDING' }), 0);
  });
});
