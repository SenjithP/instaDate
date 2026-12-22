import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { authRepository } from '../src/modules/auth/auth.repository.js';
import jwt from 'jsonwebtoken';
import { io as ioClient, type Socket } from '../../frontend/node_modules/socket.io-client/build/esm/index.js';
import { env } from '../src/config/env.js';
import { runInterestExpirySweep } from '../src/jobs/proximityJobs.js';
import { interestsRepository } from '../src/modules/interests/interests.repository.js';
import { interestsService } from '../src/modules/interests/interests.service.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { closeSocketServer, initSocketServer } from '../src/realtime/socket.js';

async function createEligiblePair(tag: string) {
  const now = new Date();
  const make = async (suffix: string, gender: 'Man' | 'Women', interestedIn: 'Men' | 'Women') => {
    const u = await userRepository.create({
      email: `${tag}-${suffix}-${Date.now()}-${Math.random()}@test.com`,
      displayName: `${tag}-${suffix}`,
    });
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
  };

  return [await make('a', 'Man', 'Women'), await make('b', 'Women', 'Man')] as const;
}

describe('P1-R1 (1.5) — Interest Lifecycle, Expiry, Withdrawal & Mock Concurrency', () => {
  it('enforces exact 15m expiry without background job and via runInterestExpirySweep', async () => {
    const [a, b] = await createEligiblePair('exp');
    const expired = await interestsRepository.createInterest({
      fromUserId: a.id,
      toUserId: b.id,
      expiresAt: new Date(Date.now()), // exact boundary = expired
    });

    await assert.rejects(
      () => interestsService.respondToInterest(expired.id, b.id, { action: 'ACCEPT' }),
      (e: any) => e?.code === 'INTEREST_EXPIRED'
    );

    const [c, d] = await createEligiblePair('sweep');
    const due = await interestsRepository.createInterest({
      fromUserId: c.id,
      toUserId: d.id,
      expiresAt: new Date(Date.now() - 1000),
    });

    const httpServer: Server = createServer();
    await initSocketServer(httpServer);
    const sockUrl = await new Promise<string>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address() as { port: number };
        resolve(`http://127.0.0.1:${addr.port}`);
      });
    });
    const signToken = async (uid: string) => {
      const session = await authRepository.createSession({
        userId: uid, tokenHash: randomUUID(), familyId: randomUUID(),
        expiresAt: new Date(Date.now() + 900000),
      });
      return jwt.sign({ sub: uid, sid: session.id, type: 'access' }, env.JWT_ACCESS_SECRET, {
        algorithm: 'HS256',
        expiresIn: '15m',
      });
    };
    const sockC: Socket = ioClient(sockUrl, { auth: { token: await signToken(c.id) } });
    const sockD: Socket = ioClient(sockUrl, { auth: { token: await signToken(d.id) } });
    try {
      await Promise.all([
        new Promise<void>((resolve, reject) => {
          sockC.once('connect', () => resolve());
          sockC.once('connect_error', reject);
        }),
        new Promise<void>((resolve, reject) => {
          sockD.once('connect', () => resolve());
          sockD.once('connect_error', reject);
        }),
      ]);

      const evtC = new Promise<{ interestId?: string }>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for interest_expired on sender')), 5000);
        sockC.once('interest_expired', (p: { interestId?: string }) => {
          clearTimeout(timer);
          resolve(p);
        });
      });
      const evtD = new Promise<{ interestId?: string }>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for interest_expired on receiver')), 5000);
        sockD.once('interest_expired', (p: { interestId?: string }) => {
          clearTimeout(timer);
          resolve(p);
        });
      });

      const sweepRes = await runInterestExpirySweep(new Date());
      assert.ok(sweepRes.expiredCount >= 1);
      assert.equal((await interestsRepository.findById(due.id))?.status, 'EXPIRED');

      const [payloadC, payloadD] = await Promise.all([evtC, evtD]);
      assert.equal(payloadC.interestId, due.id);
      assert.equal(payloadD.interestId, due.id);
    } finally {
      sockC.disconnect();
      sockD.disconnect();
      await closeSocketServer();
      if (httpServer.listening) {
        await new Promise<void>((resolve, reject) =>
          httpServer.close((err) => (err ? reject(err) : resolve()))
        );
      }
    }
  });

  it('resolves simultaneous reciprocal interests in mock mode to exactly one match', async () => {
    for (let round = 0; round < 3; round += 1) {
      const [a, b] = await createEligiblePair(`recip-${round}`);
      const results = await Promise.allSettled([
        interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' }),
        interestsService.sendInterest(b.id, { toUserId: a.id, action: 'INTERESTED' }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      assert.equal(fulfilled.length, 2);
      const matchedCount = fulfilled.filter((r) => (r.value as any).matched === true).length;
      assert.equal(matchedCount, 1);

      const matchesA = await matchesRepository.findForUser(a.id);
      assert.equal(matchesA.length, 1);
      assert.equal(await interestsRepository.findPendingBetween(a.id, b.id), null);
      assert.equal(await interestsRepository.findPendingBetween(b.id, a.id), null);
    }
  });

  it('handles acceptance racing withdrawal with exactly one valid terminal state', async () => {
    const [a, b] = await createEligiblePair('race-aw');
    const sent = await interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' });
    const interestId = sent.interest!.id;

    const [acceptRes, withdrawRes] = await Promise.allSettled([
      interestsService.respondToInterest(interestId, b.id, { action: 'ACCEPT' }),
      interestsService.withdrawInterest(interestId, a.id),
    ]);

    const successes = [acceptRes, withdrawRes].filter((r) => r.status === 'fulfilled');
    assert.equal(successes.length, 1);

    const finalInterest = await interestsRepository.findById(interestId);
    const matches = await matchesRepository.findForUser(a.id);
    if (finalInterest?.status === 'WITHDRAWN') {
      assert.equal(matches.length, 0);
    } else {
      assert.equal(finalInterest?.status, 'ACCEPTED');
      assert.equal(matches.length, 1);
    }
  });

  it('prevents new PENDING interest after an existing match across sequential, bidirectional, and 10x concurrent retries', async () => {
    const [a, b] = await createEligiblePair('post-match-mock');

    await interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' });
    const reciprocal = await interestsService.sendInterest(b.id, { toUserId: a.id, action: 'INTERESTED' });
    assert.equal(reciprocal.matched, true);
    const originalMatchId = reciprocal.match!.id;

    // Retry in both directions sequentially
    const retryAB = await interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' });
    const retryBA = await interestsService.sendInterest(b.id, { toUserId: a.id, action: 'INTERESTED' });
    assert.equal(retryAB.matched, true);
    assert.equal((retryAB as any).alreadyMatched, true);
    assert.equal(retryAB.match!.id, originalMatchId);
    assert.equal(retryBA.matched, true);
    assert.equal((retryBA as any).alreadyMatched, true);
    assert.equal(retryBA.match!.id, originalMatchId);

    // 10 concurrent duplicate sends in both directions
    const burst = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        interestsService.sendInterest(idx % 2 === 0 ? a.id : b.id, {
          toUserId: idx % 2 === 0 ? b.id : a.id,
          action: 'INTERESTED',
        })
      )
    );
    for (const r of burst) {
      assert.equal(r.matched, true);
      assert.equal((r as any).alreadyMatched, true);
      assert.equal(r.match!.id, originalMatchId);
    }

    assert.equal((await matchesRepository.findForUser(a.id)).length, 1);
    assert.equal(await interestsRepository.findPendingBetween(a.id, b.id), null);
    assert.equal(await interestsRepository.findPendingBetween(b.id, a.id), null);
  });
});
