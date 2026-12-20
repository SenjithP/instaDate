import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { InterestModel } from '../src/modules/interests/interest.model.js';
import { interestsRepository } from '../src/modules/interests/interests.repository.js';
import { interestsService } from '../src/modules/interests/interests.service.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { userRepository } from '../src/modules/users/user.repository.js';

let mongod: MongoMemoryServer | null = null;
let prevUri: string | undefined;
let prevMock: string | undefined;

async function createMongoUser(tag: string, gender: 'Man' | 'Women', interestedIn: 'Men' | 'Women') {
  const u = await userRepository.create({
    email: `${tag}-${Date.now()}-${Math.random()}@test.com`,
    displayName: tag,
  });
  const now = new Date();
  const updated = (await userRepository.updateById(u.id, {
    dateOfBirth: new Date('1995-01-01'),
    gender,
    interestedIn,
    communityRulesAcceptedAt: now,
    isPhotoVerified: true,
    photoVerifiedAt: now,
    isAgeVerified: true,
    ageVerifiedAt: now,
    isProfileComplete: true,
    permissions: { location: true, notifications: true, camera: true },
  }))!;
  await radarRepository.upsertLocation({
    userId: updated.id,
    fuzzedLat: 12.9716,
    fuzzedLng: 77.5946,
    exactLat: 12.9716,
    exactLng: 77.5946,
    accuracyMeters: 15,
    capturedAt: new Date(),
    geohash: 'tdr1y',
    updatedAt: new Date(),
  });
  return updated;
}

describe('P1-R1 (1.5) — Real MongoDB Interest & Reciprocal Match Concurrency', () => {
  before(async () => {
    prevUri = process.env.MONGODB_URI;
    prevMock = process.env.AUTH_MOCK_MODE;
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    process.env.MONGODB_URI = uri;
    process.env.AUTH_MOCK_MODE = 'false';
    await mongoose.connect(uri);
    await Promise.all([
      UserModel.syncIndexes(),
      InterestModel.syncIndexes(),
      MatchModel.syncIndexes(),
    ]);
  });

  after(async () => {
    await mongoose.disconnect().catch(() => {});
    if (mongod) await mongod.stop();
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri;
    else delete process.env.MONGODB_URI;
    if (prevMock !== undefined) process.env.AUTH_MOCK_MODE = prevMock;
    else delete process.env.AUTH_MOCK_MODE;
  });

  it('prevents duplicate PENDING interests across 10 concurrent identical requests in MongoDB', async () => {
    const a = await createMongoUser('mdupA', 'Man', 'Women');
    const b = await createMongoUser('mdupB', 'Women', 'Men');

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' })
      )
    );
    const createdCount = results.filter((r) => r.alreadyPending === false).length;
    assert.equal(createdCount, 1);

    const pendingInDb = await InterestModel.countDocuments({
      pairKey: [a.id, b.id].sort().join(':'),
      status: 'PENDING',
    });
    assert.equal(pendingInDb, 1);
  });

  it('resolves simultaneous reciprocal interests to exactly one match and zero unresolved PENDING records in MongoDB', async () => {
    for (let i = 0; i < 3; i += 1) {
      const a = await createMongoUser(`mrecA-${i}`, 'Man', 'Women');
      const b = await createMongoUser(`mrecB-${i}`, 'Women', 'Man');
      const pairKey = [a.id, b.id].sort().join(':');

      const results = await Promise.allSettled([
        interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' }),
        interestsService.sendInterest(b.id, { toUserId: a.id, action: 'INTERESTED' }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      assert.equal(fulfilled.length, 2);

      const pendingCount = await InterestModel.countDocuments({ pairKey, status: 'PENDING' });
      const acceptedCount = await InterestModel.countDocuments({ pairKey, status: 'ACCEPTED' });
      const matchCount = await MatchModel.countDocuments({ userPairKey: pairKey });
      assert.equal(pendingCount, 0);
      assert.equal(acceptedCount, 1);
      assert.equal(matchCount, 1);
    }
  });

  it('preserves historical terminal interest records while enforcing partial unique PENDING index', async () => {
    const a = await createMongoUser('mhistA', 'Man', 'Women');
    const b = await createMongoUser('mhistB', 'Women', 'Man');
    const pairKey = [a.id, b.id].sort().join(':');

    const first = await interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' });
    await interestsService.withdrawInterest(first.interest!.id, a.id);

    const second = await interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' });
    assert.ok(second.interest);
    assert.notEqual(second.interest!.id, first.interest!.id);

    const totalForPair = await InterestModel.countDocuments({ pairKey });
    assert.equal(totalForPair, 2);
    assert.equal((await interestsRepository.findById(first.interest!.id))?.status, 'WITHDRAWN');
    assert.equal((await interestsRepository.findById(second.interest!.id))?.status, 'PENDING');
  });

  it('prevents new PENDING interest after match in MongoDB (sequential, bidirectional, 10x concurrent retries, and during match creation)', async () => {
    const a = await createMongoUser('mretryA', 'Man', 'Women');
    const b = await createMongoUser('mretryB', 'Women', 'Man');
    const pairKey = [a.id, b.id].sort().join(':');

    // Simultaneous reciprocal + extra concurrent sends during match creation
    const burstDuringMatch = await Promise.allSettled([
      interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' }),
      interestsService.sendInterest(b.id, { toUserId: a.id, action: 'INTERESTED' }),
      interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' }),
      interestsService.sendInterest(b.id, { toUserId: a.id, action: 'INTERESTED' }),
    ]);
    const fulfilled = burstDuringMatch.filter((r) => r.status === 'fulfilled');
    assert.ok(fulfilled.length >= 2);

    assert.equal(await MatchModel.countDocuments({ userPairKey: pairKey }), 1);
    assert.equal(await InterestModel.countDocuments({ pairKey, status: 'PENDING' }), 0);

    const existingMatch = await MatchModel.findOne({ userPairKey: pairKey }).lean();
    assert.ok(existingMatch);

    // 10 concurrent duplicate sends after match already exists
    const postMatchBurst = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        interestsService.sendInterest(idx % 2 === 0 ? a.id : b.id, {
          toUserId: idx % 2 === 0 ? b.id : a.id,
          action: 'INTERESTED',
        })
      )
    );
    for (const r of postMatchBurst) {
      assert.equal(r.matched, true);
      assert.equal((r as any).alreadyMatched, true);
      assert.equal(r.match!.id, existingMatch._id.toString());
    }

    assert.equal(await MatchModel.countDocuments({ userPairKey: pairKey }), 1);
    assert.equal(await InterestModel.countDocuments({ pairKey, status: 'PENDING' }), 0);
  });
});
