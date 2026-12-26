import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { DateModeSessionModel } from '../src/modules/dates/dateModeSession.model.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { VerificationRecordModel } from '../src/modules/kyc/verificationRecord.model.js';
import { BlockModel } from '../src/modules/safety/block.model.js';
import { SafetyReportModel } from '../src/modules/safety/safetyReport.model.js';
import { TrustedContactModel } from '../src/modules/safety/trustedContact.model.js';
import { safetyRepository } from '../src/modules/safety/safety.repository.js';
import '../src/modules/safety/safety.models.js';
import { runR1Migration } from '../src/scripts/migrateR1Collections.js';

let mongod: MongoMemoryServer | null = null;
let prevUri: string | undefined;
let prevMock: string | undefined;

describe('Phase 1D/1A (1.18) — Real MongoDB Integration & Idempotent Migration', () => {
  before(async () => {
    prevUri = process.env.MONGODB_URI;
    prevMock = process.env.AUTH_MOCK_MODE;
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    process.env.MONGODB_URI = uri;
    process.env.AUTH_MOCK_MODE = 'false';
    await mongoose.connect(uri);
    await Promise.all([
      DatePlanModel.syncIndexes(),
      DateModeSessionModel.syncIndexes(),
      TrustedContactModel.syncIndexes(),
      SafetyReportModel.syncIndexes(),
      BlockModel.syncIndexes(),
      VerificationRecordModel.syncIndexes(),
    ]);
  });

  after(async () => {
    await mongoose.disconnect().catch(() => {});
    if (mongod) {
      await mongod.stop();
    }
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri;
    else delete process.env.MONGODB_URI;
    if (prevMock !== undefined) process.env.AUTH_MOCK_MODE = prevMock;
    else delete process.env.AUTH_MOCK_MODE;
  });

  it('allows multiple legacy phone-only contacts per user via partial unique index while enforcing unique phoneE164', async () => {
    await TrustedContactModel.create({ userId: 'u-hist', name: 'Mom', phone: '+919900000001' });
    await TrustedContactModel.create({ userId: 'u-hist', name: 'Dad', phone: '+919900000002' });
    const list = await TrustedContactModel.find({ userId: 'u-hist' }).lean();
    assert.equal(list.length, 2);

    await TrustedContactModel.create({ userId: 'u-can', name: 'A', phoneE164: '+919911111111' });
    await assert.rejects(() =>
      TrustedContactModel.create({ userId: 'u-can', name: 'B', phoneE164: '+919911111111' })
    );
  });

  it('executes dry-run, first migration, idempotent second migration, and unblock without legacy resurrection', async () => {
    const db = mongoose.connection.db!;
    const invId = new mongoose.Types.ObjectId();
    const mupId = new mongoose.Types.ObjectId();
    const ecId = new mongoose.Types.ObjectId();
    const brId = new mongoose.Types.ObjectId();
    const kycId = new mongoose.Types.ObjectId();

    await db.collection('dateinvites').insertOne({
      _id: invId,
      matchId: 'm-mig-1',
      proposerId: 'u-m1',
      recipientId: 'u-m2',
      spotName: 'Central Cafe',
      spotCategory: 'Coffee',
      scheduledTime: new Date(Date.now() + (132 * 3600 + 0 * 60) * 1000).toISOString(),
      status: 'PENDING',
    });
    await db.collection('meetups').insertOne({
      _id: mupId,
      matchId: 'm-mig-1',
      users: ['u-m1', 'u-m2'],
      status: 'DATE_MODE_ACTIVE',
      startedByUserId: 'u-m1',
      activatedAt: new Date(),
    });
    await db.collection('emergencycontacts').insertOne({
      _id: ecId,
      userId: 'u-m1',
      name: 'Sister',
      phone: '+919800000002',
      relation: 'Sister',
      consentConfirmed: true,
    });
    await db.collection('blockreports').insertOne({
      _id: brId,
      actorUserId: 'u-m1',
      targetUserId: 'u-m3',
      reason: 'Harassment',
      isBlocked: true,
    });
    await db.collection('kycverifications').insertOne({
      _id: kycId,
      userId: 'u-m1',
      docType: 'PASSPORT',
      result: 'VERIFIED',
      reviewedAt: new Date(),
    });

    // Dry run inserts nothing
    const dry = await runR1Migration({ dryRun: true });
    assert.equal(dry.datePlans.inserted, 1);
    assert.equal(await DatePlanModel.countDocuments({ legacySourceId: invId.toString() }), 0);

    // First real run inserts all 6 canonical target records
    const first = await runR1Migration({ dryRun: false });
    assert.equal(first.datePlans.inserted, 1);
    assert.equal(first.dateModeSessions.inserted, 1);
    assert.equal(first.trustedContacts.inserted, 1);
    assert.equal(first.blocks.inserted, 1);
    assert.equal(first.safetyReports.inserted, 1);
    assert.equal(first.verificationRecords.inserted, 1);

    // Second run is 100% idempotent (0 inserts, 1 skipped each)
    const second = await runR1Migration({ dryRun: false });
    assert.equal(second.datePlans.inserted, 0);
    assert.equal(second.datePlans.skipped, 1);
    assert.equal(second.blocks.inserted, 0);
    assert.equal(second.blocks.skipped, 1);
    assert.equal(second.safetyReports.inserted, 0);
    assert.equal(second.safetyReports.skipped, 1);

    // Unblock must delete canonical block AND mark legacy blockreports isBlocked:false without resurrection
    const unblocked = await safetyRepository.deleteBlock('u-m1', 'u-m3');
    assert.equal(unblocked, true);
    const foundAfterUnblock = await safetyRepository.findBlock('u-m1', 'u-m3');
    assert.equal(foundAfterUnblock, null);
  });
});
