import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ||
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ||
  'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

describe('Release 2 Phase 3 — Treasure Hunt & Quests Integration Suite', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase3_quests_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
    const { syncAllPhase1Indexes } = await import('../src/scripts/syncIndexes.js');
    await syncAllPhase1Indexes();
  });

  after(async () => {
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await mongod.stop();
  });

  it('validates ISO expiresAt, public venue safety, category lookup, sequential checkpoints, and atomic idempotent rewards', async () => {
    const { createHuntSchema, questCreateSchema } = await import(
      '../src/modules/quests/quests.schemas.js'
    );
    const { questsService } = await import(
      '../src/modules/quests/quests.service.js'
    );
    const { UserModel } = await import('../src/modules/users/user.model.js');

    // Rejects private home venues, reversed time windows, and meaningless schedules
    assert.throws(() =>
      createHuntSchema.parse({
        matchId: 'm1',
        role: 'EXPLORER',
        venueName: 'My apartment building',
        boundaryDescription: 'Lobby stairs',
        scheduledWindow: 'Today 4:00 PM - 5:00 PM',
      })
    );
    assert.throws(() =>
      createHuntSchema.parse({
        matchId: 'm1',
        role: 'EXPLORER',
        venueName: 'Cubbon Park',
        boundaryDescription: 'Main lawn',
        scheduledWindow: 'Yesterday 4:00 PM - 6:00 PM',
      })
    );
    assert.throws(() =>
      createHuntSchema.parse({
        matchId: 'm1',
        role: 'EXPLORER',
        venueName: 'Cubbon Park',
        boundaryDescription: 'Main lawn',
        scheduledWindow: 'Today 6:00 PM - 4:00 PM',
      })
    );
    assert.throws(() =>
      createHuntSchema.parse({
        matchId: 'm1',
        role: 'EXPLORER',
        venueName: 'Cubbon Park',
        boundaryDescription: 'Main lawn',
        scheduledWindow: 'abc 1',
      })
    );

    const parsed = questCreateSchema.parse({
      title: 'Daily Walk',
      description: 'Complete 2 checkpoints',
      category: 'DAILY',
      rewardType: 'XP',
      rewardAmount: 50,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      checkpoints: [
        {
          title: 'Step 1',
          completionCriteria: 'Start',
          rewardType: 'XP',
          rewardAmount: 10,
          order: 0,
        },
        {
          title: 'Step 2',
          completionCriteria: 'Finish',
          rewardType: 'XP',
          rewardAmount: 20,
          order: 1,
        },
      ],
    });
    assert.ok(parsed.expiresAt instanceof Date);

    assert.throws(() =>
      questCreateSchema.parse({
        title: 'Bad',
        description: 'Past',
        category: 'DAILY',
        rewardType: 'XP',
        rewardAmount: 10,
        expiresAt: 'not-a-date',
      })
    );

    const quest = await questsService.createQuest(parsed);
    const byCat = await questsService.getActiveQuestByCategory('DAILY');
    assert.equal(byCat?.id, quest.id);

    const u1 = await UserModel.create({
      name: 'Quest User',
      phone: '+919300000001',
    });
    const uid = u1._id.toString();

    await assert.rejects(
      () => questsService.completeCheckpoint(quest.id, uid, 1),
      (err: any) => err.code === 'CHECKPOINT_LOCKED'
    );

    const [cp0a, cp0b] = await Promise.all([
      questsService.completeCheckpoint(quest.id, uid, 0),
      questsService.completeCheckpoint(quest.id, uid, 0),
    ]);
    assert.equal(cp0a.progress.rewardsGranted, 10);
    assert.equal(cp0b.progress.rewardsGranted, 10);

    const cp1 = await questsService.completeCheckpoint(quest.id, uid, 1);
    assert.equal(cp1.progress.status, 'COMPLETED');
    assert.equal(cp1.progress.rewardsGranted, 80);
    const cp1Retry = await questsService.completeCheckpoint(quest.id, uid, 1);
    assert.equal(cp1Retry.progress.rewardsGranted, 80);
  });

  it('enforces invitation sequence, clue permissions/redaction, ordered publishing, accessible proof, concurrent approvals, block filtering, and deletion cleanup', async () => {
    const { UserModel } = await import('../src/modules/users/user.model.js');
    const { matchesRepository } = await import(
      '../src/modules/matches/matches.repository.js'
    );
    const { questsService } = await import(
      '../src/modules/quests/quests.service.js'
    );
    const { questsRepository } = await import(
      '../src/modules/quests/quests.repository.js'
    );
    const { TreasureHuntModel } = await import(
      '../src/modules/quests/quests.model.js'
    );
    const { QuestClueModel } = await import(
      '../src/modules/quests/questClue.model.js'
    );
    const { runQuestExpiryPass } = await import(
      '../src/modules/quests/questExpiry.worker.js'
    );
    const { safetyService } = await import(
      '../src/modules/safety/safety.service.js'
    );

    const [explorer, treasure, outsider] = await Promise.all([
      UserModel.create({ name: 'Explorer', phone: '+919300000011' }),
      UserModel.create({ name: 'Treasure', phone: '+919300000012' }),
      UserModel.create({ name: 'Outsider', phone: '+919300000013' }),
    ]);
    const expId = explorer._id.toString();
    const trsId = treasure._id.toString();
    const outId = outsider._id.toString();

    const { match } = await matchesRepository.createOrGetMatchWithStatus(
      expId,
      trsId
    );

    // 2.021 Setup
    const created = await questsService.createTreasureHunt(expId, {
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'Cubbon Park',
      boundaryDescription: 'Central lawn',
      scheduledWindow: 'Today 4pm-6pm',
    });
    const huntId = created.hunt.id;
    assert.equal(created.hunt.status, 'INVITED');

    // Outsider rejected
    await assert.rejects(
      () => questsService.getTreasureHunt(huntId, outId),
      (err: any) => err.code === 'FORBIDDEN_MATCH_ACCESS'
    );

    // Area edits/approvals must fail while INVITED (must accept first)
    await assert.rejects(
      () =>
        questsService.proposeHuntArea(huntId, trsId, {
          venueName: 'Lalbagh',
          boundaryDescription: 'Glasshouse',
          scheduledWindow: 'Today 5pm-6pm',
          expectedRevision: 1,
        }),
      (err: any) => err.code === 'INVALID_HUNT_STATE'
    );

    // 2.022 Accept & Concurrent Area Agreement
    await questsService.respondTreasureHunt(huntId, trsId, 'ACCEPT');
    const updatedArea = await questsService.proposeHuntArea(huntId, trsId, {
      venueName: 'Lalbagh Glasshouse',
      boundaryDescription: 'Main pavilion walkway',
      scheduledWindow: 'Today 5pm-6pm',
      expectedRevision: 1,
    });
    assert.equal(updatedArea.hunt.areaProposal.approvals[expId], false);
    const rev = Number(updatedArea.hunt.areaProposal.revision);
    await assert.rejects(
      () => questsService.proposeHuntArea(huntId, expId, {
        venueName: 'Central Park',
        boundaryDescription: 'Main entrance',
        scheduledWindow: 'Tomorrow 4pm-5pm',
        expectedRevision: rev - 1,
      }),
      (err: any) => err.code === 'STALE_AREA_REVISION'
    );
    await assert.rejects(
      () => questsService.approveHuntArea(huntId, expId, true, rev - 1),
      (err: any) => err.code === 'STALE_AREA_REVISION'
    );

    // Concurrent approval from both users with exact revision preserves both approvals and transitions to CLUE_EDITING
    const [app1, app2] = await Promise.all([
      questsService.approveHuntArea(huntId, expId, true, rev),
      questsService.approveHuntArea(huntId, trsId, true, rev),
    ]);
    assert.ok(app1.hunt.status === 'CLUE_EDITING' || app2.hunt.status === 'CLUE_EDITING');
    const retry = await questsService.approveHuntArea(huntId, expId, true, rev);
    assert.equal(retry.hunt.status, 'CLUE_EDITING');

    // 2.023 & 2.024 Clue Editor, Hint Moderation, Permissions & Redaction
    const unsafeHint = await questsService.createHuntClue(huntId, trsId, {
      type: 'TEXT',
      clueText: 'Meet near the central rose garden.',
      hint: 'Follow her to her apartment after.',
      publicLandmark: 'Glasshouse',
    });
    assert.equal(unsafeHint.clue.moderationStatus, 'REJECTED');
    assert.equal('checkpointTokenHash' in unsafeHint.clue, false);
    assert.equal('accessibleCodeHash' in unsafeHint.clue, false);

    // Treasure cannot self-approve a REJECTED clue
    await assert.rejects(
      () =>
        questsService.reviewHuntClue(huntId, unsafeHint.clue.id, trsId, {
          action: 'APPROVE',
        }),
      (err: any) => err.code === 'FORBIDDEN_ROLE'
    );

    // Explorer cannot edit or publish clues
    await assert.rejects(
      () =>
        questsService.reviewHuntClue(huntId, unsafeHint.clue.id, expId, {
          action: 'EDIT_RESUBMIT',
          clueText: 'Safe text',
        }),
      (err: any) => err.code === 'FORBIDDEN_ROLE'
    );

    // Explorer view hides REJECTED clues completely
    const expViewBeforePublish = await questsService.getTreasureHunt(huntId, expId);
    assert.equal(expViewBeforePublish.hunt.clues.length, 0);

    // Edit & resubmit safely -> APPROVED
    const resubmitted = await questsService.reviewHuntClue(
      huntId,
      unsafeHint.clue.id,
      trsId,
      {
        action: 'EDIT_RESUBMIT',
        clueText: 'Find the clock tower beside the east rose garden.',
        hint: 'Look near the sunlit flowerbed.',
      }
    );
    assert.equal(resubmitted.clue.moderationStatus, 'APPROVED');

    const clue2 = await questsService.createHuntClue(huntId, trsId, {
      type: 'TEXT',
      clueText: 'Count the stone arches at the pavilion.',
      publicLandmark: 'Pavilion',
    });

    // Cannot publish clue #2 before clue #1
    await assert.rejects(
      () =>
        questsService.reviewHuntClue(huntId, clue2.clue.id, trsId, {
          action: 'PUBLISH',
        }),
      (err: any) => err.code === 'CLUE_SEQUENCE_ERROR'
    );

    await questsService.reviewHuntClue(huntId, unsafeHint.clue.id, trsId, {
      action: 'PUBLISH',
    });
    const pub2 = await questsService.reviewHuntClue(huntId, clue2.clue.id, trsId, {
      action: 'PUBLISH',
    });
    assert.equal(pub2.hunt.status, 'IN_PROGRESS');

    // Explorer sees clue 1 unlocked, clue 2 redacted (including publicLandmark) while locked
    const expActiveView = await questsService.getTreasureHunt(huntId, expId);
    assert.equal(expActiveView.hunt.clues[0].isUnlocked, true);
    assert.equal(expActiveView.hunt.clues[1].isUnlocked, false);
    assert.match(expActiveView.hunt.clues[1].clueText, /Locked/);
    assert.equal(expActiveView.hunt.clues[1].publicLandmark, 'Locked landmark');

    // Premature completion rejected while IN_PROGRESS
    await assert.rejects(
      () => questsService.completeTreasureHunt(huntId, expId, 'COMPLETE'),
      (err: any) => err.code === 'INVALID_HUNT_STATE'
    );

    // 2.026 Accessible checkpoint rejects wrong code and publicLandmark guess, accepts issued accessibleCode
    await assert.rejects(
      () =>
        questsService.verifyHuntCheckpoint(huntId, unsafeHint.clue.id, expId, {
          method: 'MANUAL_ACCESSIBLE',
          manualConfirmationCode: 'GLASSHOUSE',
        }),
      (err: any) => err.code === 'INVALID_ACCESSIBLE_PROOF'
    );

    await questsService.verifyHuntCheckpoint(huntId, unsafeHint.clue.id, expId, {
      method: 'MANUAL_ACCESSIBLE',
      manualConfirmationCode: unsafeHint.accessibleCode,
    });

    // Late clue publication after clue #1 is completed automatically unlocks the newly published clue
    const clue3 = await questsService.createHuntClue(huntId, trsId, {
      type: 'TEXT',
      clueText: 'Find the sundial near the west lawn.',
      publicLandmark: 'Sundial',
    });
    const pub3 = await questsService.reviewHuntClue(huntId, clue3.clue.id, trsId, {
      action: 'PUBLISH',
    });
    const publishedClue2 = pub3.hunt.clues.find((c: any) => c.id === clue2.clue.id);
    assert.equal(publishedClue2?.isUnlocked, true);

    // Photo clue requires peer APPROVE before PUBLISH, and credential recovery works for unfinished clues
    const { env: testEnv } = await import('../src/config/env.js');
    const cloudName = testEnv.CLOUDINARY_CLOUD_NAME || 'demo';
    const photoClue = await questsService.createHuntClue(huntId, trsId, {
      type: 'PHOTO',
      clueText: 'Spot the heritage clock.',
      photoUrl: `https://res.cloudinary.com/${cloudName}/image/upload/users/${trsId}/sample.jpg`,
      publicLandmark: 'Clock Tower',
    });
    assert.equal(photoClue.clue.moderationStatus, 'PENDING_REVIEW');
    const expViewPending = await questsService.getTreasureHunt(huntId, expId);
    const pendingForExp = expViewPending.hunt.clues.find(
      (c: any) => c.id === photoClue.clue.id
    );
    assert.equal(pendingForExp?.moderationStatus, 'PENDING_REVIEW');
    assert.ok(pendingForExp?.photoUrl);
    assert.equal(pendingForExp?.publicLandmark, 'Hidden until unlocked');
    assert.notEqual(pendingForExp?.clueText, 'Spot the heritage clock.');
    await assert.rejects(
      () =>
        questsService.reviewHuntClue(huntId, photoClue.clue.id, trsId, {
          action: 'PUBLISH',
        }),
      (err: any) => err.code === 'CLUE_NOT_APPROVED'
    );
    const photoReview = await questsService.reviewHuntClue(huntId, photoClue.clue.id, expId, {
      action: 'APPROVE',
    });
    assert.equal(photoReview.clue, null);
    assert.equal(photoReview.hunt.clues.some((c: any) => c.id === photoClue.clue.id), false);
    await questsService.reviewHuntClue(huntId, photoClue.clue.id, trsId, {
      action: 'PUBLISH',
    });
    await assert.rejects(
      () => questsService.reviewHuntClue(huntId, photoClue.clue.id, expId, {
        action: 'REJECT',
      }),
      (err: any) => err.code === 'CLUE_ALREADY_PUBLISHED'
    );
    const recoveredCreds = await questsService.getOrRegenerateClueCredentials(
      huntId,
      photoClue.clue.id,
      trsId
    );
    assert.equal(recoveredCreds.qrToken, photoClue.qrToken);

    await questsService.verifyHuntCheckpoint(huntId, clue2.clue.id, expId, {
      method: 'QR',
      qrToken: clue2.qrToken,
    });
    await questsService.verifyHuntCheckpoint(huntId, clue3.clue.id, expId, {
      method: 'QR',
      qrToken: clue3.qrToken,
    });
    const finalCp = await questsService.verifyHuntCheckpoint(
      huntId,
      photoClue.clue.id,
      expId,
      {
        method: 'MANUAL_ACCESSIBLE',
        manualConfirmationCode: recoveredCreds.accessibleCode,
      }
    );
    assert.equal(finalCp.hunt.status, 'FINAL_MEETING');

    // Retry on already-completed final checkpoint succeeds idempotently
    const retryFinalCp = await questsService.verifyHuntCheckpoint(
      huntId,
      photoClue.clue.id,
      expId,
      {
        method: 'QR',
        qrToken: photoClue.qrToken,
      }
    );
    assert.equal(retryFinalCp.verified, true);
    assert.equal(retryFinalCp.duplicate, true);

    // 2.027 Consent withdrawal revokes reveal before mutual completion
    await questsService.consentFinalMeetingReveal(huntId, expId, true);
    const withdrawnConsent = await questsService.consentFinalMeetingReveal(
      huntId,
      expId,
      false
    );
    assert.equal(withdrawnConsent.revealed, false);

    // Concurrent final meeting point reveal
    const [c1, c2] = await Promise.all([
      questsService.consentFinalMeetingReveal(huntId, expId, true),
      questsService.consentFinalMeetingReveal(huntId, trsId, true),
    ]);
    assert.ok(c1.revealed || c2.revealed);

    // 2.028 Completion succeeds only after FINAL_MEETING + revealed
    const done = await questsService.completeTreasureHunt(
      huntId,
      expId,
      'COMPLETE'
    );
    assert.equal(done.hunt.status, 'COMPLETED');

    // Expiry worker + active list block filtering + account deletion cleanup
    const hunt2 = await questsService.createTreasureHunt(expId, {
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'Museum Plaza',
      boundaryDescription: 'Courtyard',
      scheduledWindow: 'Today 6pm-7pm',
    });
    await questsService.createHuntClue(hunt2.hunt.id, trsId, {
      type: 'TEXT',
      clueText: 'Sculpture garden bench',
      publicLandmark: 'Garden',
    }).catch(() => null); // CLUE_EDITING not reached yet; test expiry + block filtering
    await TreasureHuntModel.updateOne(
      { _id: hunt2.hunt.id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const expiredCount = await runQuestExpiryPass();
    assert.equal(expiredCount, 1);

    // Blocked match immediately terminates active hunt and excludes it from active list
    const hunt3 = await questsService.createTreasureHunt(expId, {
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'Botanical Plaza',
      boundaryDescription: 'East gate',
      scheduledWindow: 'Tomorrow 4pm-5pm',
    });
    await safetyService.block(expId, { targetUserId: trsId });
    const terminatedHunt3 = await TreasureHuntModel.findById(hunt3.hunt.id).lean();
    assert.equal(terminatedHunt3?.status, 'ABANDONED');
    assert.equal(terminatedHunt3?.endedReason, 'USER_BLOCKED');
    const activeAfterBlock = await questsService.listActiveTreasureHunts(expId);
    assert.equal(
      activeAfterBlock.hunts.some((h) => h.id === hunt3.hunt.id),
      false
    );

    // Future ISO-dated window is accepted, while elapsed time today is rejected
    const { isValidScheduledWindow } = await import(
      '../src/modules/quests/quests.schemas.js'
    );
    const tomorrow = new Date(Date.now() + 24 * 60 * 60_000);
    const tomorrowIso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    assert.equal(isValidScheduledWindow(`${tomorrowIso} 4:00 PM - 6:00 PM`), true);
    const { resolveScheduledWindowDates } = await import('../src/modules/quests/quests.schemas.js');
    const clock = new Date('2026-12-28T00:03:00Z');
    assert.equal(resolveScheduledWindowDates('Today 12:01 AM - 12:02 AM', clock, 0), null);
    assert.equal(
      resolveScheduledWindowDates('Tomorrow 00:01 - 01:00', clock, 0)?.endDate.toISOString(),
      '2026-12-29T01:00:00.000Z'
    );
    const tenDaysOut = new Date(Date.now() + 10 * 24 * 60 * 60_000);
    const tenDaysIso = `${tenDaysOut.getFullYear()}-${String(tenDaysOut.getMonth() + 1).padStart(2, '0')}-${String(tenDaysOut.getDate()).padStart(2, '0')}`;
    assert.equal(isValidScheduledWindow(`${tenDaysIso} 4:00 PM - 6:00 PM`), false);
    const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const twoDaysOutWeekday = weekdayNames[(new Date().getDay() + 2) % 7]!;
    assert.equal(isValidScheduledWindow(`Next ${twoDaysOutWeekday} 4:00 PM - 6:00 PM`), true);
    assert.equal(isValidScheduledWindow('Next week 4:00 PM - 6:00 PM'), false);
    const { createHuntSchema } = await import(
      '../src/modules/quests/quests.schemas.js'
    );
    const vagueVenue = createHuntSchema.safeParse({
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'Somewhere',
      boundaryDescription: 'Main Plaza Walkway',
      scheduledWindow: 'Tomorrow 4:00 PM - 6:00 PM',
    });
    assert.equal(vagueVenue.success, false);
    const undecidedVenue = createHuntSchema.safeParse({
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'Not decided yet',
      boundaryDescription: 'Main Plaza Walkway',
      scheduledWindow: 'Tomorrow 4:00 PM - 6:00 PM',
    });
    assert.equal(undecidedVenue.success, false);
    const chooseLaterVenue = createHuntSchema.safeParse({
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'We will choose later',
      boundaryDescription: 'Main Plaza Walkway',
      scheduledWindow: 'Tomorrow 4:00 PM - 6:00 PM',
    });
    assert.equal(chooseLaterVenue.success, false);
    const threeHourDrift = createHuntSchema.safeParse({
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'Cubbon Park Bandstand',
      boundaryDescription: 'Main Plaza Walkway',
      scheduledWindow: `${tomorrowIso} 4:00 PM - 6:00 PM`,
      timezoneOffsetMinutes: 0,
      scheduledEndAt: new Date(`${tomorrowIso}T21:00:00.000Z`).toISOString(),
    });
    assert.equal(threeHourDrift.success, false);
    const kannadaVenue = createHuntSchema.safeParse({
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'ಕಬ್ಬನ್ ಪಾರ್ಕ್ ಬ್ಯಾಂಡ್‌ಸ್ಟ್ಯಾಂಡ್',
      boundaryDescription: 'ಮುಖ್ಯ ಉದ್ಯಾನವನದ ದಾರಿ',
      scheduledWindow: 'Tomorrow 4:00 PM - 6:00 PM',
    });
    assert.equal(kannadaVenue.success, true);
    assert.equal(
      createHuntSchema.safeParse({
        matchId: match.id,
        role: 'EXPLORER',
        venueName: 'No venue selected',
        boundaryDescription: 'Main Plaza Walkway',
        scheduledWindow: 'Tomorrow 4:00 PM - 6:00 PM',
      }).success,
      false
    );
    assert.equal(
      createHuntSchema.safeParse({
        matchId: match.id,
        role: 'EXPLORER',
        venueName: 'Location pending',
        boundaryDescription: 'Main Plaza Walkway',
        scheduledWindow: 'Tomorrow 4:00 PM - 6:00 PM',
      }).success,
      false
    );
    // Cross-timezone: valid future UTC window (10:00-12:00 UTC tomorrow, never crosses midnight)
    const nowUtc = new Date();
    const utcStart = new Date(
      Date.UTC(
        nowUtc.getUTCFullYear(),
        nowUtc.getUTCMonth(),
        nowUtc.getUTCDate() + 1,
        10,
        0,
        0,
        0
      )
    );
    const utcEnd = new Date(utcStart.getTime() + 2 * 60 * 60_000);
    const utcIso = utcStart.toISOString().slice(0, 10);
    const fmtUtc = (d: Date) =>
      `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    const validUtcSchedule = createHuntSchema.safeParse({
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'Cubbon Park Bandstand',
      boundaryDescription: 'Main Plaza Walkway',
      scheduledWindow: `${utcIso} ${fmtUtc(utcStart)} - ${fmtUtc(utcEnd)}`,
      timezoneOffsetMinutes: 0,
      scheduledEndAt: utcEnd.toISOString(),
    });
    assert.equal(validUtcSchedule.success, true);
    assert.equal(
      createHuntSchema.safeParse({
        matchId: match.id,
        role: 'EXPLORER',
        venueName: 'To be decided',
        boundaryDescription: 'Main Plaza Walkway',
        scheduledWindow: 'Tomorrow 4:00 PM - 6:00 PM',
      }).success,
      false
    );
    assert.equal(
      createHuntSchema.safeParse({
        matchId: match.id,
        role: 'EXPLORER',
        venueName: 'To be confirmed',
        boundaryDescription: 'Main Plaza Walkway',
        scheduledWindow: 'Tomorrow 4:00 PM - 6:00 PM',
      }).success,
      false
    );
    // Already-expired Tokyo window (now in UTC+9 is 9h ahead; 1h ago in Tokyo local) rejected
    const tokyoNow = new Date(Date.now() + 540 * 60_000);
    const tokyoPastStart = new Date(tokyoNow.getTime() - 90 * 60_000);
    const tokyoPastEnd = new Date(tokyoNow.getTime() - 30 * 60_000);
    const tokyoIso = tokyoPastStart.toISOString().slice(0, 10);
    const expiredTokyo = createHuntSchema.safeParse({
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'Cubbon Park Bandstand',
      boundaryDescription: 'Main Plaza Walkway',
      scheduledWindow: `${tokyoIso} ${fmtUtc(tokyoPastStart)} - ${fmtUtc(tokyoPastEnd)}`,
      timezoneOffsetMinutes: -540,
    });
    assert.equal(expiredTokyo.success, false);
    const conflictingSchedule = createHuntSchema.safeParse({
      matchId: match.id,
      role: 'EXPLORER',
      venueName: 'Cubbon Park Bandstand',
      boundaryDescription: 'Main Plaza Walkway',
      scheduledWindow: 'Tomorrow 4:00 PM - 6:00 PM',
      scheduledEndAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    assert.equal(conflictingSchedule.success, false);
    const { proposeAreaSchema } = await import(
      '../src/modules/quests/quests.schemas.js'
    );
    assert.equal(
      proposeAreaSchema.safeParse({
        venueName: 'Cubbon Park Bandstand',
        boundaryDescription: 'Main Plaza Walkway',
        scheduledWindow: 'Tomorrow 4:00 PM - 6:00 PM',
      }).success,
      false
    );

    // Schema rejects TEXT clue with photoUrl, and service forces PENDING_REVIEW if photoUrl is present
    const { createClueSchema } = await import(
      '../src/modules/quests/quests.schemas.js'
    );
    const invalidTextWithPhoto = createClueSchema.safeParse({
      type: 'TEXT',
      clueText: 'Look near the fountain',
      publicLandmark: 'Main Fountain',
      photoUrl: `https://res.cloudinary.com/${cloudName}/image/upload/users/${trsId}/sample.jpg`,
    });
    assert.equal(invalidTextWithPhoto.success, false);
    const { approveAreaSchema } = await import(
      '../src/modules/quests/quests.schemas.js'
    );
    assert.equal(approveAreaSchema.safeParse({ approve: true }).success, false);
    assert.equal(
      approveAreaSchema.safeParse({ approve: true, expectedRevision: 1 }).success,
      true
    );

    // Account deletion cleanup removes user's clues, abandons hunts, and anonymizes participant IDs
    await questsRepository.deleteUserTreasureHuntsAndClues(expId);
    assert.equal(await QuestClueModel.countDocuments({ completedBy: expId }), 0);
    await questsRepository.deleteUserTreasureHuntsAndClues(trsId);
    const remainingClues = await QuestClueModel.countDocuments({ authorId: trsId });
    assert.equal(remainingClues, 0);
    const remainingRefs = await TreasureHuntModel.countDocuments({
      $or: [{ initiatorId: trsId }, { peerId: trsId }],
    });
    assert.equal(remainingRefs, 0);
  });
});
