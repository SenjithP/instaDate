import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { DateModeSessionModel } from '../src/modules/dates/dateModeSession.model.js';
import { runR1Migration } from '../src/scripts/migrateR1Collections.js';

let mongod: MongoMemoryServer | null = null;

describe('P1-R3 (1.18) — Migration Relationship Integrity & Recovery (Real MongoDB)', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('links migrated DateModeSession to actual canonical DatePlan, repairs broken references, handles ambiguous records safely, and is dry-run/idempotent safe', async () => {
    const db = mongoose.connection.db!;
    for (const col of ['dateinvites', 'meetups', 'dateplans', 'datemodesessions']) {
      await db.collection(col).deleteMany({});
    }

    // Exact B9 independent repro: 1 accepted invitation + 1 active meetup on same match
    const matchId1 = new mongoose.Types.ObjectId().toString();
    const users1 = ['mig-A', 'mig-B'];
    const invId1 = new mongoose.Types.ObjectId();
    const meetupId1 = new mongoose.Types.ObjectId();

    await db.collection('dateinvites').insertOne({
      _id: invId1,
      matchId: matchId1,
      proposerId: users1[0],
      recipientId: users1[1],
      spotName: 'Historic Cafe',
      spotCategory: 'Cafe',
      scheduledTime: new Date(Date.now() + (258 * 3600 + 0 * 60) * 1000).toISOString(),
      status: 'ACCEPTED',
      createdAt: new Date(),
    });
    await db.collection('meetups').insertOne({
      _id: meetupId1,
      matchId: matchId1,
      users: users1,
      status: 'DATE_MODE_ACTIVE',
      startedByUserId: users1[0],
      activatedAt: new Date(),
      createdAt: new Date(),
    });

    // Dry run causes zero DB mutations
    const dry = await runR1Migration({ dryRun: true });
    assert.equal(dry.datePlans.inserted, 1);
    assert.equal(dry.dateModeSessions.inserted, 1);
    assert.equal(await DatePlanModel.countDocuments({}), 0);
    assert.equal(await DateModeSessionModel.countDocuments({}), 0);

    // First real run: Canonical DatePlans = 1, DateModeSessions = 1, Referenced DatePlan exists = true
    const first = await runR1Migration({ dryRun: false });
    assert.equal(first.datePlans.inserted, 1);
    assert.equal(first.dateModeSessions.inserted, 1);

    const createdPlans = await DatePlanModel.find({}).lean();
    const createdSessions = await DateModeSessionModel.find({}).lean();
    assert.equal(createdPlans.length, 1);
    assert.equal(createdSessions.length, 1);
    assert.equal(createdSessions[0]!.datePlanId, createdPlans[0]!._id.toString());
    const referencedPlan = await DatePlanModel.findById(createdSessions[0]!.datePlanId).lean();
    assert.ok(referencedPlan, 'Referenced DatePlan must exist');
    assert.equal(referencedPlan.matchId, matchId1);

    // Idempotent second run: 0 inserts, 0 repairs
    const second = await runR1Migration({ dryRun: false });
    assert.equal(second.datePlans.inserted, 0);
    assert.equal(second.dateModeSessions.inserted, 0);
    assert.equal(second.dateModeSessions.repaired, 0);

    // Repair previously broken DateModeSession (datePlanId set to meetup._id)
    await DateModeSessionModel.updateOne(
      { _id: createdSessions[0]!._id },
      { $set: { datePlanId: meetupId1.toString() } }
    );
    const repairRun = await runR1Migration({ dryRun: false });
    assert.equal(repairRun.dateModeSessions.repaired, 1);
    const repairedSession = await DateModeSessionModel.findById(createdSessions[0]!._id).lean();
    assert.equal(repairedSession?.datePlanId, createdPlans[0]!._id.toString());

    // Ambiguous multiple dates on same match without explicit FK -> safely reported, NO orphan session created
    const matchId2 = new mongoose.Types.ObjectId().toString();
    await db.collection('dateinvites').insertMany([
      {
        _id: new mongoose.Types.ObjectId(),
        matchId: matchId2,
        proposerId: 'amb-A',
        recipientId: 'amb-B',
        spotName: 'Spot 1',
        spotCategory: 'Cafe',
        status: 'ACCEPTED',
        createdAt: new Date(),
      },
      {
        _id: new mongoose.Types.ObjectId(),
        matchId: matchId2,
        proposerId: 'amb-A',
        recipientId: 'amb-B',
        spotName: 'Spot 2',
        spotCategory: 'Cafe',
        status: 'ACCEPTED',
        createdAt: new Date(),
      },
    ]);
    await db.collection('meetups').insertOne({
      _id: new mongoose.Types.ObjectId(),
      matchId: matchId2,
      users: ['amb-A', 'amb-B'],
      status: 'DATE_MODE_ACTIVE',
      startedByUserId: 'amb-A',
      activatedAt: new Date(),
      createdAt: new Date(),
    });

    const ambRun = await runR1Migration({ dryRun: false });
    assert.equal(ambRun.datePlans.inserted, 2);
    assert.equal(ambRun.dateModeSessions.ambiguous, 1);
    assert.equal(ambRun.dateModeSessions.inserted, 0);
    assert.equal(await DateModeSessionModel.countDocuments({ matchId: matchId2 }), 0);
  });
});
