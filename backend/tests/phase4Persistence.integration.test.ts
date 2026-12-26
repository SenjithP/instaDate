import assert from 'node:assert/strict';
import { it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { verificationRecordRepository as records } from '../src/modules/kyc/verificationRecord.repository.js';
import { VerificationRecordModel } from '../src/modules/kyc/verificationRecord.model.js';

it('commits a verification outcome once and accepts only one appeal and review under contention', async () => {
  const mongo = await MongoMemoryServer.create();
  try {
    await mongoose.connect(mongo.getUri());
    await VerificationRecordModel.init();
    const record = await records.create({
      userId: 'review-user', type: 'AGE_ASSURANCE', provider: 'local_free', mediaUrls: [],
      legacySource: 'local_free', legacySourceId: 'review-session',
    });
    const concurrent = async <T>(op: () => Promise<T>) => {
      const writes = await Promise.all(Array.from({ length: 8 }, op));
      assert.equal(writes.filter(Boolean).length, 1);
    };
    await concurrent(() => records.finishAgeAssurance(record.id, 'REJECTED', 'DECLINED'));
    await mongoose.disconnect();
    await mongoose.connect(mongo.getUri());
    assert.equal(await records.finishAgeAssurance(record.id, 'APPROVED', 'APPROVED'), false);
    await concurrent(() => records.submitAppeal(record.id, {
      reason: 'Please review this result', evidenceUrls: [], submittedAt: new Date(),
    }));
    assert.equal((await records.findById(record.id))?.status, 'APPEALED');
    await concurrent(() => records.resolveAppeal(record.id, 'APPROVED'));
    assert.equal((await records.findById(record.id))?.status, 'APPROVED');
    assert.equal(await records.finishAgeAssurance(record.id, 'REJECTED', 'DECLINED'), false);
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
  }
});
