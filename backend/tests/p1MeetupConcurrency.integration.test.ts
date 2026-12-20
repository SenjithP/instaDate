import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { PendingOperationModel } from '../src/modules/dates/pendingOperation.model.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { MeetupModel } from '../src/modules/meetups/meetup.model.js';
import { meetupsService } from '../src/modules/meetups/meetups.service.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { detectDuplicateActiveMeetups } from '../src/scripts/migrateR1Collections.js';

describe('Phase 1 Concurrent Initial Meetup Creation (25-trial matrix, isolated MongoDB)', () => {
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
      phoneE164: `+1333${id.slice(-7)}`,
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

  const scenarios: Array<{
    name: string;
    makeRequests: (uA: string, uB: string, matchId: string) => Array<Promise<unknown>>;
  }> = [
    {
      name: 'A. Same participant, identical venue (25 trials)',
      makeRequests: (uA, _uB, matchId) => [
        meetupsService.confirm(uA, { matchId, venueId: 'v-1', venueName: 'Cafe 1', lat: 12.9, lng: 77.6 }),
        meetupsService.confirm(uA, { matchId, venueId: 'v-1', venueName: 'Cafe 1', lat: 12.9, lng: 77.6 }),
      ],
    },
    {
      name: 'B. Same participant, different venues (25 trials)',
      makeRequests: (uA, _uB, matchId) => [
        meetupsService.confirm(uA, { matchId, venueId: 'v-1', venueName: 'Cafe 1', lat: 12.9, lng: 77.6 }),
        meetupsService.confirm(uA, { matchId, venueId: 'v-2', venueName: 'Cafe 2', lat: 12.95, lng: 77.65 }),
      ],
    },
    {
      name: 'C. Both participants, identical venue (25 trials)',
      makeRequests: (uA, uB, matchId) => [
        meetupsService.confirm(uA, { matchId, venueId: 'v-1', venueName: 'Cafe 1', lat: 12.9, lng: 77.6 }),
        meetupsService.confirm(uB, { matchId, venueId: 'v-1', venueName: 'Cafe 1', lat: 12.9, lng: 77.6 }),
      ],
    },
    {
      name: 'D. Both participants, different venues (25 trials)',
      makeRequests: (uA, uB, matchId) => [
        meetupsService.confirm(uA, { matchId, venueId: 'v-1', venueName: 'Cafe 1', lat: 12.9, lng: 77.6 }),
        meetupsService.confirm(uB, { matchId, venueId: 'v-2', venueName: 'Cafe 2', lat: 12.95, lng: 77.65 }),
      ],
    },
  ];

  for (const s of scenarios) {
    it(s.name, async () => {
      for (let i = 0; i < 25; i += 1) {
        const uA = new mongoose.Types.ObjectId().toString();
        const uB = new mongoose.Types.ObjectId().toString();
        await Promise.all([seedUser(uA, `A${i}`), seedUser(uB, `B${i}`)]);
        const match = await createMatch(uA, uB);

        const results = await Promise.allSettled(s.makeRequests(uA, uB, match.id));
        const activeMeetups = await MeetupModel.countDocuments({
          matchId: match.id,
          status: { $in: ['PENDING_CONFIRMATION', 'CONFIRMED', 'DATE_MODE_ACTIVE'] },
        });
        const plans = await DatePlanModel.countDocuments({ matchId: match.id });

        assert.equal(activeMeetups, 1, `${s.name} trial ${i}: expected 1 active meetup, got ${activeMeetups}`);
        assert.equal(plans, 1, `${s.name} trial ${i}: expected 1 canonical DatePlan, got ${plans}`);
        assert.ok(results.some((r) => r.status === 'fulfilled'), 'At least one request must succeed');

        const meetup = await MeetupModel.findOne({ matchId: match.id }).lean();
        assert.equal(meetup?.status, 'PENDING_CONFIRMATION', 'Initial race must never fabricate mutual confirmation');
        assert.equal(meetup?.version, 1);
      }
    });
  }

  it('10 concurrent identical and 10 concurrent competing initial requests produce exactly 1 active meetup and 1 DatePlan', async () => {
    for (const mode of ['identical', 'competing'] as const) {
      const uA = new mongoose.Types.ObjectId().toString();
      const uB = new mongoose.Types.ObjectId().toString();
      await Promise.all([seedUser(uA, 'TenA'), seedUser(uB, 'TenB')]);
      const match = await createMatch(uA, uB);

      const reqs = Array.from({ length: 10 }, (_, idx) =>
        meetupsService.confirm(idx % 2 === 0 ? uA : uB, {
          matchId: match.id,
          venueId: mode === 'identical' ? 'v-same' : `v-${idx}`,
          venueName: mode === 'identical' ? 'Same Cafe' : `Cafe ${idx}`,
          lat: 12.9 + (mode === 'identical' ? 0 : idx * 0.001),
          lng: 77.6,
        })
      );
      await Promise.allSettled(reqs);
      assert.equal(await MeetupModel.countDocuments({ matchId: match.id }), 1);
      assert.equal(await DatePlanModel.countDocuments({ matchId: match.id }), 1);
    }
  });

  it('allows new legitimate active meetup after COMPLETED and CANCELLED historical meetups', async () => {
    const uA = new mongoose.Types.ObjectId().toString();
    const uB = new mongoose.Types.ObjectId().toString();
    await Promise.all([seedUser(uA, 'HistA'), seedUser(uB, 'HistB')]);
    const match = await createMatch(uA, uB);

    await MeetupModel.create([
      {
        matchId: match.id,
        users: [uA, uB],
        status: 'COMPLETED',
        venueId: 'v-old-1',
        venueName: 'Old Completed',
        lat: 12.9,
        lng: 77.6,
      },
      {
        matchId: match.id,
        users: [uA, uB],
        status: 'CANCELLED',
        venueId: 'v-old-2',
        venueName: 'Old Cancelled',
        lat: 12.9,
        lng: 77.6,
      },
    ]);

    const fresh = await meetupsService.confirm(uA, {
      matchId: match.id,
      venueId: 'v-new',
      venueName: 'Fresh Cafe',
      lat: 12.91,
      lng: 77.61,
    });
    assert.equal(fresh.status, 'PENDING_CONFIRMATION');
    assert.equal(await MeetupModel.countDocuments({ matchId: match.id }), 3);
    assert.deepEqual(await detectDuplicateActiveMeetups(), []);
  });
});
