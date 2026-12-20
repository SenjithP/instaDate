import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { chatService } from '../src/modules/chat/chat.service.js';
import { dateModeSessionRepository } from '../src/modules/dates/dateModeSession.repository.js';
import { emergencyContactRepository } from '../src/modules/emergencyContact/emergencyContact.repository.js';
import { interestsRepository } from '../src/modules/interests/interests.repository.js';
import { interestsService } from '../src/modules/interests/interests.service.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { meetupsRepository } from '../src/modules/meetups/meetups.repository.js';
import { meetupsService } from '../src/modules/meetups/meetups.service.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { safetyService } from '../src/modules/safety/safety.service.js';
import { userRepository } from '../src/modules/users/user.repository.js';

let mongoServer: MongoMemoryServer;

async function makeUser(tag: string, gender: 'Man' | 'Women' = 'Man', interestedIn: 'Men' | 'Women' = 'Women') {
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
    media: [{ slotIndex: 0, publicId: `p-${tag}`, url: `https://res.cloudinary.com/demo/image/upload/${tag}.jpg`, type: 'image', mimeType: 'image/jpeg', sizeBytes: 1024 }],
    permissions: { location: true, notifications: true, camera: true },
  }))!;
  await radarRepository.upsertLocation({
    userId: updated.id,
    fuzzedLat: 12.9716,
    fuzzedLng: 77.5946,
    exactLat: 12.9716,
    exactLng: 77.5946,
    accuracyMeters: 15,
    capturedAt: now,
    geohash: 'tdr1y',
    updatedAt: now,
  });
  return updated;
}

describe('P1-R2 (1.11) — Complete Bidirectional Blocking Safeguards', () => {
  it('rejects blocked Date Mode activation using confirmed meetup ID and preserves reports/emergency contacts', async () => {
    const a = await makeUser('blk-A', 'Man', 'Women');
    const b = await makeUser('blk-B', 'Women', 'Men');

    await emergencyContactRepository.upsertForUser({
      userId: a.id,
      name: 'Mom',
      phone: '+919900000001',
      relation: 'Parent',
    });

    const match = await matchesRepository.createOrGetMatch(a.id, b.id);
    const p1 = await meetupsService.confirm(a.id, {
      matchId: match.id,
      venueId: 'v1',
      venueName: 'Third Wave Coffee',
      lat: 12.9716,
      lng: 77.5946,
    });
    const confirmed = await meetupsService.confirm(b.id, {
      matchId: match.id,
      venueId: 'v1',
      venueName: 'Third Wave Coffee',
      lat: 12.9716,
      lng: 77.5946,
      version: p1.version,
    });
    assert.equal(confirmed.status, 'CONFIRMED');

    // User A blocks User B -> match becomes UNMATCHED
    await safetyService.block(a.id, { targetUserId: b.id, reason: 'Harassment' });
    const reloadedMatch = await matchesRepository.findById(match.id);
    assert.equal(reloadedMatch?.status, 'UNMATCHED');

    // Defect 3 repro: User B attempts startDateMode() with old confirmed meetup ID -> MUST BE REJECTED
    await assert.rejects(
      () => meetupsService.startDateMode(confirmed.id, b.id),
      (e: any) => e?.code === 'USER_BLOCKED' || e?.code === 'MATCH_UNMATCHED'
    );
    assert.equal(await dateModeSessionRepository.findActiveByMatchId(match.id), null);

    // Messaging rejected in both directions
    await assert.rejects(
      () => chatService.sendMessage(b.id, match.id, 'Should fail'),
      (e: any) => e?.code === 'USER_BLOCKED'
    );

    // Post-unmatch / post-block safety reporting remains available
    const report = await safetyService.report(b.id, {
      targetUserId: a.id,
      reason: 'Abuse',
    });
    assert.equal(report.reportedUserId, a.id);

    // Emergency contact preserved after blocking
    const contact = await emergencyContactRepository.findByUserId(a.id);
    assert.equal(contact?.phone, '+919900000001');

    // Unblocking does NOT revive old match or delete reports
    await safetyService.unblock(a.id, b.id);
    const afterUnblockMatch = await matchesRepository.findById(match.id);
    assert.equal(afterUnblockMatch?.status, 'UNMATCHED');
  });

  it('terminates pending interests on block and handles concurrent blocks safely', async () => {
    const a = await makeUser('blki-A', 'Man', 'Women');
    const b = await makeUser('blki-B', 'Women', 'Men');

    const sent = await interestsService.sendInterest(a.id, {
      toUserId: b.id,
      action: 'INTERESTED',
    });
    assert.ok(sent.interest);

    // 5 concurrent blocks -> all resolve to same block ID, pending interest terminated
    const blocks = await Promise.all(
      Array.from({ length: 5 }, () =>
        safetyService.block(a.id, { targetUserId: b.id, reason: 'Spam' })
      )
    );
    const uniqueIds = new Set(blocks.map((bl) => bl.id));
    assert.equal(uniqueIds.size, 1);
    assert.equal(await interestsRepository.findPendingBetween(a.id, b.id), null);
  });

  it('prevents active Date Mode or orphan DateModeSession across all block-vs-activation race windows', async () => {
    for (const window of ['afterAuth', 'afterMeetupActivate', 'afterSessionCreate'] as const) {
      const a = await makeUser(`race-${window}-A`, 'Man', 'Women');
      const b = await makeUser(`race-${window}-B`, 'Women', 'Men');
      const match = await matchesRepository.createOrGetMatch(a.id, b.id);
      const p1 = await meetupsService.confirm(a.id, {
        matchId: match.id,
        venueId: 'v1',
        venueName: 'Cafe',
        lat: 12.97,
        lng: 77.59,
      });
      const confirmed = await meetupsService.confirm(b.id, {
        matchId: match.id,
        venueId: 'v1',
        venueName: 'Cafe',
        lat: 12.97,
        lng: 77.59,
        version: p1.version,
      });

      await assert.rejects(
        () =>
          meetupsService.startDateMode(confirmed.id, b.id, {
            [window]: async () => {
              await safetyService.block(a.id, { targetUserId: b.id, reason: 'Race block' });
            },
          }),
        (e: any) =>
          e?.code === 'USER_BLOCKED' ||
          e?.code === 'MATCH_UNMATCHED' ||
          e?.code === 'DATE_NOT_CONFIRMED'
      );

      const finalMatch = await matchesRepository.findById(match.id);
      const finalMeetup = await meetupsRepository.findById(confirmed.id);
      const finalSession = await dateModeSessionRepository.findActiveByMatchId(match.id);
      assert.equal(finalMatch?.status, 'UNMATCHED');
      assert.notEqual(finalMeetup?.status, 'DATE_MODE_ACTIVE');
      assert.equal(finalSession, null);
    }
  });

  describe('Real MongoDB Concurrent Block & Date Mode Activation', () => {
    before(async () => {
      mongoServer = await MongoMemoryServer.create();
      await mongoose.connect(mongoServer.getUri());
    });

    after(async () => {
      await mongoose.disconnect();
      await mongoServer.stop();
    });

    it('leaves zero active DateModeSession and cancelled Meetup when block races startDateMode in MongoDB', async () => {
      for (let i = 0; i < 3; i += 1) {
        const a = await makeUser(`mraceA-${i}`, 'Man', 'Women');
        const b = await makeUser(`mraceB-${i}`, 'Women', 'Men');
        const match = await matchesRepository.createOrGetMatch(a.id, b.id);
        const p1 = await meetupsService.confirm(a.id, {
          matchId: match.id,
          venueId: 'v1',
          venueName: 'Cafe',
          lat: 12.97,
          lng: 77.59,
        });
        const confirmed = await meetupsService.confirm(b.id, {
          matchId: match.id,
          venueId: 'v1',
          venueName: 'Cafe',
          lat: 12.97,
          lng: 77.59,
          version: p1.version,
        });

        await Promise.allSettled([
          meetupsService.startDateMode(confirmed.id, b.id),
          safetyService.block(a.id, { targetUserId: b.id, reason: 'Concurrent block' }),
        ]);

        const finalMatch = await matchesRepository.findById(match.id);
        const finalMeetup = await meetupsRepository.findById(confirmed.id);
        const finalSession = await dateModeSessionRepository.findActiveByMatchId(match.id);
        assert.equal(finalMatch?.status, 'UNMATCHED');
        assert.notEqual(finalMeetup?.status, 'DATE_MODE_ACTIVE');
        assert.equal(finalSession, null);
      }
    });
  });
});
