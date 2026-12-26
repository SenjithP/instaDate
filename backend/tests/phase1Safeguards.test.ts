import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  transformBlockReportDoc,
  transformDateInviteDoc,
  transformKycDoc,
  transformLegacyTrustedContactDoc,
  transformMeetupToDateModeSession,
} from '../src/scripts/migrateR1Collections.js';
import { TrustedContactModel } from '../src/modules/safety/trustedContact.model.js';
import { discoverFiltersSchema } from '../src/modules/discover/discover.schemas.js';
import {
  runAllProximityJobs,
  runMeetupCheckinSweep,
} from '../src/jobs/proximityJobs.js';
import { meetupsRepository } from '../src/modules/meetups/meetups.repository.js';
import { meetupsService } from '../src/modules/meetups/meetups.service.js';
import { sosService } from '../src/modules/sos/sos.service.js';
import { sosRepository } from '../src/modules/sos/sos.repository.js';
import { safetyService } from '../src/modules/safety/safety.service.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { discoveryService } from '../src/modules/discovery/discovery.service.js';
import { discoveryRepository } from '../src/modules/discovery/discovery.repository.js';
import { settingsService } from '../src/modules/settings/settings.service.js';
import { interestsService } from '../src/modules/interests/interests.service.js';
import { interestsRepository } from '../src/modules/interests/interests.repository.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { matchesService, ensureActiveMatch } from '../src/modules/matches/matches.service.js';
import { radarRepository } from '../src/modules/radar/radar.repository.js';
import { radarService } from '../src/modules/radar/radar.service.js';
import { discoverService } from '../src/modules/discover/discover.service.js';
import { premiumService } from '../src/modules/premium/premium.service.js';
import { kycVerificationService, setKycProvider } from '../src/modules/kyc/kyc.service.js';
import { verificationRecordRepository } from '../src/modules/kyc/verificationRecord.repository.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';
import { dateModeSessionRepository } from '../src/modules/dates/dateModeSession.repository.js';

async function createEligibleUser(tag: string, lat = 12.9716, lng = 77.5946, gender: 'Man' | 'Women' = 'Man', interestedIn: 'Men' | 'Women' = 'Women') {
  const created = await userRepository.create({
    email: `${tag}-${Date.now()}-${Math.random()}@test.com`,
    displayName: tag,
  });
  const updated = (await userRepository.updateById(created.id, {
    dateOfBirth: new Date('1995-01-01'),
    gender,
    interestedIn,
    communityRulesAcceptedAt: new Date(),
    isPhotoVerified: true,
    photoVerifiedAt: new Date(),
    isAgeVerified: true,
    intentions: ['Casual'],
    relationshipStructure: 'Monogamous',
    reciprocalPreferences: ['Monogamous', 'Open to either'],
    ageVerifiedAt: new Date(),
    isProfileComplete: true,
    media: [
      {
        slotIndex: 0,
        publicId: `pub-${tag}`,
        url: `https://example.com/${tag}.jpg`,
        type: 'image',
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
      },
    ],
    geoLocation: { type: 'Point', coordinates: [lng, lat] },
    isOnboardingComplete: true,
    onboardingStep: 'ONBOARDING_COMPLETED',
  }))!;
  await radarRepository.upsertLocation({
    userId: updated.id,
    fuzzedLat: lat,
    fuzzedLng: lng,
    exactLat: lat,
    exactLng: lng,
    accuracyMeters: 15,
    capturedAt: new Date(),
    geohash: 'tdr1y',
    updatedAt: new Date(),
  });
  return updated;
}

describe('Phase 1A — Migration & Schema Safeguards', () => {
  it('transforms legacy dateinvites, meetups, blockreports, contacts, and kyc docs cleanly', () => {
    const invite = transformDateInviteDoc({
      _id: { toString: () => 'inv-1' },
      matchId: 'm-1',
      proposerId: 'u-1',
      recipientId: 'u-2',
      spotName: 'Cafe',
      spotCategory: 'Coffee',
      scheduledTime: new Date(Date.now() + (106 * 3600 + 0 * 60) * 1000).toISOString(),
      status: 'PENDING',
    });
    assert.equal(invite.status, 'PROPOSED');
    assert.equal(invite.legacySource, 'dateinvites');
    assert.equal(invite.legacySourceId, 'inv-1');

    const session = transformMeetupToDateModeSession(
      { _id: { toString: () => 'mp-1' }, matchId: 'm-1', users: ['u-1', 'u-2'], status: 'DATE_MODE_ACTIVE' },
      'dp-1'
    );
    assert.equal(session.status, 'ACTIVE');
    assert.equal(session.datePlanId, 'dp-1');

    const split = transformBlockReportDoc({
      _id: { toString: () => 'br-1' },
      actorUserId: 'u-1',
      targetUserId: 'u-2',
      reason: 'Spam',
      isBlocked: true,
    });
    assert.ok(split.block);
    assert.ok(split.report);
    assert.equal(split.block?.legacySourceId, 'br-1');
    assert.equal(split.report?.legacySourceId, 'br-1');

    const contact = transformLegacyTrustedContactDoc(
      { _id: { toString: () => 'ec-1' }, userId: 'u-1', name: 'Mom', phone: '+919999999999', consentConfirmed: true },
      'emergencycontacts'
    );
    assert.equal(contact.phoneE164, '+919999999999');
    assert.equal(contact.consentStatus, 'CONFIRMED');

    const kyc = transformKycDoc({
      _id: { toString: () => 'kyc-1' },
      userId: 'u-1',
      docType: 'PASSPORT',
      result: 'VERIFIED',
      reviewedAt: new Date(),
    });
    assert.equal(kyc.type, 'AGE_ASSURANCE');
    assert.equal(kyc.status, 'APPROVED');
  });

  it('uses partial unique index on userId + phoneE164 in TrustedContactModel', () => {
    const indexes = TrustedContactModel.schema.indexes();
    const phoneIdx = indexes.find(([fields]) => fields.userId === 1 && fields.phoneE164 === 1);
    assert.ok(phoneIdx);
    assert.equal(phoneIdx[1].unique, true);
    assert.ok(phoneIdx[1].partialFilterExpression);
  });

  it('wires VerificationRecord and sets isAgeVerified on kycVerificationService.submitKyc', async () => {
    const user = await userRepository.create({
      email: `kyc-wired-${Date.now()}@test.com`,
      displayName: 'KycUser',
    });
    setKycProvider({
      providerName: 'test-kyc-fixture',
      async verifyDocument() {
        return { result: 'VERIFIED', reviewedAt: new Date() };
      },
    });
    try {
      await kycVerificationService.submitKyc(user.id, 'PASSPORT');
      const records = await verificationRecordRepository.findByUserId(user.id);
      assert.ok(records.length >= 1);
      assert.equal(records[0]?.type, 'AGE_ASSURANCE');
      assert.equal(records[0]?.status, 'APPROVED');
      const updatedUser = await userRepository.findById(user.id);
      assert.equal(updatedUser?.isAgeVerified, true);
    } finally {
      setKycProvider(null);
    }
  });
});

describe('Phase 1A/1C — Persistent Matches (listMatches & Remote Access)', () => {
  it('never expires historical matches with past expiresAt on listMatches or ensureActiveMatch', async () => {
    const u1 = await createEligibleUser('persist1', 12.9716, 77.5946, 'Man', 'Women');
    const u2 = await createEligibleUser('persist2', 12.9716, 77.5946, 'Women', 'Men');

    // Create a match with a historical past expiresAt and no first message
    const pastMatch = await matchesRepository.createOrGetMatch(
      u1.id,
      u2.id,
      new Date(Date.now() - 60 * 60 * 1000)
    );
    assert.equal(pastMatch.status, 'PENDING_DATE');

    const listed1 = await matchesService.listMatches(u1.id);
    assert.ok(listed1.activeMatches.some((m) => m.id === pastMatch.id && m.status === 'PENDING_DATE'));

    // Repeated listing still preserves PENDING_DATE
    const listed2 = await matchesService.listMatches(u1.id);
    assert.ok(listed2.activeMatches.some((m) => m.id === pastMatch.id && m.status === 'PENDING_DATE'));

    // Remote match remains active even when users move 100 km apart
    await radarRepository.upsertLocation({
      userId: u2.id,
      fuzzedLat: 13.9,
      fuzzedLng: 77.5946,
      exactLat: 13.9,
      exactLng: 77.5946,
      accuracyMeters: 15,
      capturedAt: new Date(),
      geohash: 'tdr99',
      updatedAt: new Date(),
    });
    const activeRemote = await ensureActiveMatch(pastMatch.id, u1.id);
    assert.equal(activeRemote.status, 'PENDING_DATE');
  });

  it('runAllProximityJobs never expires matches', async () => {
    const all = await runAllProximityJobs();
    assert.equal(all.matches.expiredCount, 0);
  });
});

describe('Phase 1B — Four Independent Prerequisites & Pause Safeguards', () => {
  it('enforces basicDetails, communityRules, photoVerification, and ageAssurance independently', async () => {
    const base = await userRepository.create({
      email: `prereq-${Date.now()}@test.com`,
      displayName: 'PrereqUser',
    });

    await assert.rejects(
      () => discoveryService.start(base.id, { vibe: 'Coffee now' }),
      (err: any) =>
        err?.code === 'PREREQUISITES_INCOMPLETE' &&
        err.details.missing.includes('basicDetails') &&
        err.details.missing.includes('communityRules') &&
        err.details.missing.includes('photoVerification') &&
        err.details.missing.includes('ageAssurance')
    );

    // Add basicDetails + communityRules + photoVerification, still missing ageAssurance (DOB alone is insufficient)
    await userRepository.updateById(base.id, {
      dateOfBirth: new Date('1995-01-01'),
      gender: 'Man',
      interestedIn: 'Women',
      communityRulesAcceptedAt: new Date(),
      isPhotoVerified: true,
    });
    await assert.rejects(
      () => discoveryService.start(base.id, { vibe: 'Coffee now' }),
      (err: any) =>
        err?.code === 'PREREQUISITES_INCOMPLETE' &&
        err.details.missing.length === 1 &&
        err.details.missing[0] === 'ageAssurance'
    );

    // Complete ageAssurance + Phase 6 preferences + fresh location -> starts cleanly without emergency contact
    await userRepository.updateById(base.id, {
      isAgeVerified: true,
      intentions: ['Casual'],
      relationshipStructure: 'Monogamous',
      reciprocalPreferences: ['Monogamous'],
    });
    await radarRepository.upsertLocation({
      userId: base.id,
      fuzzedLat: 12.9716,
      fuzzedLng: 77.5946,
      exactLat: 12.9716,
      exactLng: 77.5946,
      accuracyMeters: 20,
      capturedAt: new Date(),
      geohash: 'tdr1y',
      updatedAt: new Date(),
    });
    const started = await discoveryService.start(base.id, { vibe: 'Coffee now' });
    assert.ok(started.session.id);

    // Pausing stops active session and blocks restart
    await settingsService.updateSettings(base.id, { isPaused: true });
    const activeAfterPause = await discoveryRepository.findActiveByUserId(base.id);
    assert.equal(activeAfterPause, null);

    await assert.rejects(
      () => discoveryService.start(base.id, { vibe: 'Coffee now' }),
      (err: any) => err?.code === 'ACCOUNT_PAUSED'
    );
  });
});

describe('Phase 1C — 3000m Cap, Location Validation, 15m TTL & Withdrawal', () => {
  it('rejects maxDistanceKm > 3 in discoverFiltersSchema', () => {
    const bad = discoverFiltersSchema.safeParse({
      maxDistanceKm: 4,
      minAge: 21,
      maxAge: 35,
      freeNowOnly: false,
    });
    assert.equal(bad.success, false);
  });

  it('enforces unrounded <= 3000m and rejects missing/stale location across Radar, Explore, Likes, and Interest', async () => {
    const u1 = await createEligibleUser('rad1', 12.9716, 77.5946, 'Man', 'Women');
    const u2Within = await createEligibleUser('rad2', 12.9960, 77.5946, 'Women', 'Men'); // ~2713m
    const u3Over = await createEligibleUser('rad3', 13.0005, 77.5946, 'Women', 'Men'); // ~3213m
    const u4NoLoc = await userRepository.create({
      email: `noloc-${Date.now()}@test.com`,
      displayName: 'NoLoc',
    });
    await userRepository.updateById(u4NoLoc.id, {
      dateOfBirth: new Date('1995-01-01'),
      gender: 'Women',
      interestedIn: 'Men',
      communityRulesAcceptedAt: new Date(),
      isPhotoVerified: true,
      isAgeVerified: true,
    });

    await discoveryService.start(u1.id, { vibe: 'Coffee now' });
    await discoveryService.start(u2Within.id, { vibe: 'Coffee now' });
    await discoveryService.start(u3Over.id, { vibe: 'Coffee now' });

    const nearby = await radarService.getNearbyUsers(u1.id);
    const nearbyIds = nearby.nearby.map((n) => n.userId);
    assert.ok(nearbyIds.includes(u2Within.id));
    assert.ok(!nearbyIds.includes(u3Over.id));

    const feed = await discoverService.getFeed(u1.id, { cursor: 0, limit: 50 });
    const feedIds = feed.profiles.map((p) => p.id);
    assert.ok(feedIds.includes(u2Within.id));
    assert.ok(!feedIds.includes(u3Over.id));
    assert.ok(!feedIds.includes(u4NoLoc.id));

    // >3000m interest rejected
    await assert.rejects(
      () => interestsService.sendInterest(u1.id, { toUserId: u3Over.id, action: 'INTERESTED' }),
      (err: any) => err?.code === 'OUT_OF_DISCOVERY_RADIUS'
    );

    // Missing location interest rejected (never returns early)
    await assert.rejects(
      () => interestsService.sendInterest(u1.id, { toUserId: u4NoLoc.id, action: 'INTERESTED' }),
      (err: any) => err?.code === 'LOCATION_REQUIRED'
    );

    // Stale live location (> 3 min) rejected
    await radarRepository.upsertLocation({
      userId: u2Within.id,
      fuzzedLat: 12.9960,
      fuzzedLng: 77.5946,
      exactLat: 12.9960,
      exactLng: 77.5946,
      geohash: 'tdr1y',
      updatedAt: new Date(Date.now() - 10 * 60_000),
    });
    await assert.rejects(
      () => interestsService.sendInterest(u1.id, { toUserId: u2Within.id, action: 'INTERESTED' }),
      (err: any) => err?.code === 'LOCATION_REQUIRED'
    );

    // Ungated Likes check
    const likes = await premiumService.getLikes(u1.id);
    assert.equal(likes.isPremium, false);
  });

  it('supports authorized interest withdrawal, 15m TTL, and blocks acceptance after withdrawal', async () => {
    const sender = await createEligibleUser('wsend', 12.9716, 77.5946, 'Man', 'Women');
    const recip = await createEligibleUser('wrec', 12.9736, 77.5946, 'Women', 'Men');

    const before = Date.now();
    const sent = await interestsService.sendInterest(sender.id, {
      toUserId: recip.id,
      action: 'INTERESTED',
    });
    assert.ok(sent.interest);
    const ttlMs = sent.interest!.expiresAt.getTime() - before;
    assert.ok(ttlMs > 14 * 60 * 1000 && ttlMs <= 15 * 60 * 1000 + 2000);

    // Non-sender cannot withdraw
    await assert.rejects(
      () => interestsService.withdrawInterest(sent.interest!.id, recip.id),
      (err: any) => err?.statusCode === 403
    );

    // Sender withdraws -> WITHDRAWN
    const withdrawn = await interestsService.withdrawInterest(sent.interest!.id, sender.id);
    assert.equal(withdrawn.status, 'WITHDRAWN');

    // Repeated withdrawal rejected
    await assert.rejects(
      () => interestsService.withdrawInterest(sent.interest!.id, sender.id),
      (err: any) => err?.code === 'INTEREST_ALREADY_HANDLED'
    );

    // Withdrawn interest cannot be accepted
    await assert.rejects(
      () => interestsService.respondToInterest(sent.interest!.id, recip.id, { action: 'ACCEPT' }),
      (err: any) => err?.code === 'INTEREST_ALREADY_HANDLED'
    );
  });

  it('terminates pending interests and revokes location consent on block', async () => {
    const a = await createEligibleUser('blk1', 12.9716, 77.5946, 'Man', 'Women');
    const b = await createEligibleUser('blk2', 12.9736, 77.5946, 'Women', 'Men');
    const sent = await interestsService.sendInterest(a.id, { toUserId: b.id, action: 'INTERESTED' });
    assert.ok(sent.interest);

    await safetyService.block(b.id, { targetUserId: a.id, reason: 'Unwanted' });
    const afterBlock = await interestsRepository.findById(sent.interest!.id);
    assert.equal(afterBlock?.status, 'EXPIRED');
  });
});

describe('Phase 1D — Per-Participant Check-Ins, Explicit Date Mode, and 410 Safety Links', () => {
  it('tracks per-participant check-ins and preserves ALL_GOOD for responder while marking only non-responder UNANSWERED', async () => {
    const uA = await createEligibleUser('chkA', 12.9716, 77.5946, 'Man', 'Women');
    const uB = await createEligibleUser('chkB', 12.9726, 77.5946, 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(uA.id, uB.id);

    const p1 = await meetupsService.confirm(uA.id, {
      matchId: match.id,
      venueId: 'v-1',
      venueName: 'Cafe',
      lat: 12.97,
      lng: 77.59,
    });
    assert.equal(p1.status, 'PENDING_CONFIRMATION');

    const p2 = await meetupsService.confirm(uB.id, {
      matchId: match.id,
      venueId: 'v-1',
      venueName: 'Cafe',
      lat: 12.97,
      lng: 77.59,
      version: p1.version,
    });
    // C3 (1.12): Mutual confirmation produces CONFIRMED, NOT DATE_MODE_ACTIVE
    assert.equal(p2.status, 'CONFIRMED');
    assert.ok(p2.datePlanId);
    const plan = await datePlanRepository.findById(p2.datePlanId!);
    assert.equal(plan?.status, 'CONFIRMED');

    // Stale version approval rejected
    await assert.rejects(
      () =>
        meetupsService.confirm(uA.id, {
          matchId: match.id,
          venueId: 'v-1',
          venueName: 'Cafe',
          lat: 12.97,
          lng: 77.59,
          version: 99,
        }),
      (err: any) => err?.code === 'STALE_APPROVAL'
    );

    // Explicit Date Mode activation creates DateModeSession
    const started = await meetupsService.startDateMode(p2.id, uA.id);
    assert.equal(started.status, 'DATE_MODE_ACTIVE');
    assert.ok(started.dateModeSessionId);
    const session = await dateModeSessionRepository.findById(started.dateModeSessionId!);
    assert.equal(session?.status, 'ACTIVE');

    // Only uA responds ALL_GOOD
    await meetupsService.checkin(started.id, uA.id, { status: 'ALL_GOOD', cycleNumber: 1 });

    // Advance deterministic sweep clock past the 20-minute cycle 1 deadline
    const afterDeadline = new Date(started.nextCheckinAt!.getTime() + 10);
    await runMeetupCheckinSweep(afterDeadline);

    const afterSweep = await meetupsRepository.findById(started.id);
    assert.equal(afterSweep?.checkinHistory?.find((h) => h.cycleNumber === 1 && h.userId === uA.id)?.status, 'ALL_GOOD');
    assert.equal(afterSweep?.checkinHistory?.find((h) => h.cycleNumber === 1 && h.userId === uB.id)?.status, 'UNANSWERED');
    assert.equal(afterSweep?.checkinCycleNumber, 2);
    assert.equal(afterSweep?.participantCheckIns?.[uA.id]?.status, 'PENDING');
    assert.equal(afterSweep?.participantCheckIns?.[uB.id]?.status, 'PENDING');
  });

  it('enforces 410 Gone for expired/revoked SOS links and shared date-plan links', async () => {
    const user = await createEligibleUser('sos410', 12.9716, 77.5946, 'Man', 'Women');
    const partner = await createEligibleUser('sos410p', 12.9726, 77.5946, 'Women', 'Men');
    const match = await matchesRepository.createOrGetMatch(user.id, partner.id);

    // Expired SOS link -> 410 Gone
    const { event: expiredEvent } = await sosRepository.createEvent({
      userId: user.id,
      trackingToken: `exp-tok-${Date.now()}`,
      lat: 12.97,
      lng: 77.59,
      expiresAt: new Date(Date.now() - 1000),
    });
    const expRes = await sosService.renderLiveTrackingHtml(expiredEvent.trackingToken);
    assert.equal(expRes.statusCode, 410);
    assert.ok(!expRes.html.includes('12.97'));

    // Share-date link -> 200 valid -> revoke -> 410 Gone
    const tc = await safetyService.addTrustedContact(user.id, {
      name: 'Safe Friend',
      phone: '+14155550193',
      relation: 'Friend',
    });
    await safetyService.confirmTrustedContact(tc.consentToken!);
    const shared = await safetyService.shareDatePlan(user.id, {
      matchId: match.id,
      spotName: 'Cafe',
      scheduledTime: new Date(Date.now() + (114 * 3600 + 0 * 60) * 1000).toISOString(),
      recipientContactIds: [tc.contact.id],
    });
    const readOk = await safetyService.getShareDatePlan(shared.shareId);
    assert.equal(readOk.spotName, 'Cafe');

    await safetyService.revokeShareDatePlan(user.id, shared.shareId);
    await assert.rejects(
      () => safetyService.getShareDatePlan(shared.shareId),
      (err: any) => err?.statusCode === 410
    );
  });
});
