import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.AUTH_MOCK_MODE = 'true';
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ||
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ||
  'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

describe('Release 2 Phase 2 — Play Hub, Invitations, Lobby, Recovery & Results', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase2_games_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
    const { seedR2Catalog } = await import('../src/scripts/seedR2Catalog.js');
    await seedR2Catalog();
  });

  after(async () => {
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await mongod.stop();
  });

  it('serves catalog, enforces invitation TTLs, permissions, idempotency, and expiry worker', async () => {
    const { UserModel } = await import('../src/modules/users/user.model.js');
    const { GameInvitationModel } = await import(
      '../src/modules/games/gameInvitation.model.js'
    );
    const { matchesRepository } = await import(
      '../src/modules/matches/matches.repository.js'
    );
    const { gamesService } = await import(
      '../src/modules/games/games.service.js'
    );
    const { runGameInvitationExpiryPass } = await import(
      '../src/modules/games/gameInvitation.worker.js'
    );

    const [u1, u2] = await Promise.all([
      UserModel.create({ name: 'P2 Host', phone: '+919100000001' }),
      UserModel.create({ name: 'P2 Peer', phone: '+919100000002' }),
    ]);
    const { match } = await matchesRepository.createOrGetMatchWithStatus(
      u1._id.toString(),
      u2._id.toString()
    );

    // 1. Catalog retrieval returns all 13 active entries
    const catalog = await gamesService.listCatalog();
    assert.equal(catalog.games.length, 13);
    const g63 = await gamesService.getCatalogGame('G63');
    assert.equal(g63.game.title, 'Neon Air Hockey');

    // 2. Uninvited session creation is rejected
    await assert.rejects(
      () =>
        gamesService.createGameSession(u1._id.toString(), {
          gameId: 'G63',
          matchId: match.id,
        }),
      (err: any) => err.code === 'INVITATION_REQUIRED'
    );

    // 3. Live invitation has ~120s TTL and idempotency prevents duplicate creation
    const inv1 = await gamesService.createInvitation(u1._id.toString(), {
      gameId: 'G63',
      matchId: match.id,
      idempotencyKey: 'idem-live-1',
    });
    const inv1Dup = await gamesService.createInvitation(u1._id.toString(), {
      gameId: 'G63',
      matchId: match.id,
      idempotencyKey: 'idem-live-1',
    });
    assert.equal(inv1.created, true);
    assert.equal(inv1Dup.created, false);
    assert.equal(inv1Dup.invitation.id, inv1.invitation.id);

    const liveTtlSec =
      (new Date(inv1.invitation.expiresAt).getTime() - Date.now()) / 1000;
    assert.ok(liveTtlSec > 100 && liveTtlSec <= 125);

    // 4. Inviter cannot accept, invitee cannot cancel
    await assert.rejects(
      () =>
        gamesService.respondInvitation(
          inv1.invitation.id,
          u1._id.toString(),
          'ACCEPT'
        ),
      (err: any) => err.statusCode === 403
    );
    await assert.rejects(
      () =>
        gamesService.respondInvitation(
          inv1.invitation.id,
          u2._id.toString(),
          'CANCEL'
        ),
      (err: any) => err.statusCode === 403
    );

    // 5. Invitee declines cleanly
    const declined = await gamesService.respondInvitation(
      inv1.invitation.id,
      u2._id.toString(),
      'DECLINE'
    );
    assert.equal(declined.invitation.status, 'DECLINED');

    // 6. Async invitation has ~15m TTL and expiry worker transitions due invites
    const asyncInv = await gamesService.createInvitation(u1._id.toString(), {
      gameId: 'G67',
      matchId: match.id,
    });
    const asyncTtlMin =
      (new Date(asyncInv.invitation.expiresAt).getTime() - Date.now()) / 60000;
    assert.ok(asyncTtlMin > 14 && asyncTtlMin <= 15.1);

    await GameInvitationModel.updateOne(
      { _id: asyncInv.invitation.id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const expiredCount = await runGameInvitationExpiryPass();
    assert.equal(expiredCount, 1);

    await assert.rejects(
      () =>
        gamesService.respondInvitation(
          asyncInv.invitation.id,
          u2._id.toString(),
          'ACCEPT'
        ),
      (err: any) => err.code === 'INVITE_EXPIRED' && err.statusCode === 409
    );
  });

  it('enforces mutual readiness, mode-specific expiry, completion, rematch, highlight consent, and unsafe clue checks', async () => {
    const { UserModel } = await import('../src/modules/users/user.model.js');
    const { matchesRepository } = await import(
      '../src/modules/matches/matches.repository.js'
    );
    const { gamesService } = await import(
      '../src/modules/games/games.service.js'
    );
    const { questsService } = await import(
      '../src/modules/quests/quests.service.js'
    );

    const [u1, u2] = await Promise.all([
      UserModel.create({ name: 'P2 Ready 1', phone: '+919100000003' }),
      UserModel.create({ name: 'P2 Ready 2', phone: '+919100000004' }),
    ]);
    const { match } = await matchesRepository.createOrGetMatchWithStatus(
      u1._id.toString(),
      u2._id.toString()
    );

    const inv = await gamesService.createInvitation(u1._id.toString(), {
      gameId: 'G64',
      matchId: match.id,
    });
    // 5 concurrent ACCEPT calls must produce exactly 1 initial session
    const acceptResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        gamesService.respondInvitation(
          inv.invitation.id,
          u2._id.toString(),
          'ACCEPT'
        )
      )
    );
    const uniqueSessionIds = new Set(acceptResults.map((r) => r.session?.id));
    assert.equal(uniqueSessionIds.size, 1);
    const { GameSessionModel } = await import(
      '../src/modules/games/gameSession.model.js'
    );
    assert.equal(
      await GameSessionModel.countDocuments({
        invitationId: inv.invitation.id,
        isRematch: false,
      }),
      1
    );

    const session = acceptResults[0]!.session;
    assert.equal(session.status, 'WAITING');
    assert.equal(session.mode, 'LIVE');
    assert.equal(session.expiresAt, null);

    // Completing a WAITING session before both players are ready is rejected
    await assert.rejects(
      () =>
        gamesService.completeGameSession(session.id, u1._id.toString(), {}),
      (err: any) => err.code === 'GAME_NOT_ACTIVE' && err.statusCode === 409
    );

    // Active recovery lists the waiting session
    const recovery = await gamesService.getActiveRecovery(u1._id.toString());
    assert.ok(recovery.sessions.some((s) => s.id === session.id));

    // Only one ready keeps WAITING; both ready activates ACTIVE
    const r1 = await gamesService.setReady(session.id, u1._id.toString(), true);
    assert.equal(r1.session.status, 'WAITING');
    const r2 = await gamesService.setReady(session.id, u2._id.toString(), true);
    assert.equal(r2.session.status, 'ACTIVE');

    // Manual pause & resume
    const paused = await gamesService.pauseGameSession(
      session.id,
      u1._id.toString()
    );
    assert.equal(paused.session.status, 'PAUSED');
    const resumed = await gamesService.resumeGameSession(
      session.id,
      u2._id.toString()
    );
    assert.equal(resumed.session.status, 'ACTIVE');

    // Disconnect pause: wrong player cannot resume, and expired grace abandons immediately
    await gamesService.handleDisconnectInLiveSession(
      session.id,
      u2._id.toString()
    );
    await assert.rejects(
      () => gamesService.resumeGameSession(session.id, u1._id.toString()),
      (err: any) => err.code === 'WAITING_FOR_PEER_RECONNECT'
    );
    const wrongJoin = await gamesService.joinGameSession(
      session.id,
      u1._id.toString()
    );
    assert.equal(wrongJoin.session.status, 'PAUSED');

    // Reconnecting player resumes cleanly while grace is active
    const peerResumed = await gamesService.resumeGameSession(
      session.id,
      u2._id.toString()
    );
    assert.equal(peerResumed.session.status, 'ACTIVE');

    // Expired grace on a second match must abandon immediately on resume attempt
    const invGrace = await gamesService.createInvitation(u1._id.toString(), {
      gameId: 'G63',
      matchId: match.id,
    });
    const accGrace = await gamesService.respondInvitation(
      invGrace.invitation.id,
      u2._id.toString(),
      'ACCEPT'
    );
    await gamesService.setReady(accGrace.session.id, u1._id.toString(), true);
    await gamesService.setReady(accGrace.session.id, u2._id.toString(), true);
    await gamesService.handleDisconnectInLiveSession(
      accGrace.session.id,
      u2._id.toString()
    );
    await GameSessionModel.updateOne(
      { _id: accGrace.session.id },
      { $set: { graceEndsAt: new Date(Date.now() - 5000) } }
    );
    await assert.rejects(
      () =>
        gamesService.resumeGameSession(
          accGrace.session.id,
          u2._id.toString()
        ),
      (err: any) => err.code === 'GAME_SESSION_NOT_JOINABLE'
    );
    const abandonedGrace = await GameSessionModel.findById(
      accGrace.session.id
    ).lean();
    assert.equal(abandonedGrace?.status, 'ABANDONED');

    // Client cannot supply winnerId or finalSummary; schema strips them and server computes results
    const { completeGameSessionSchema } = await import(
      '../src/modules/games/games.schemas.js'
    );
    const parsedComplete = completeGameSessionSchema.parse({
      winnerId: u2._id.toString(),
      finalSummary: { rigged: true },
      reason: 'COMPLETED',
    });
    assert.equal('winnerId' in parsedComplete, false);
    assert.equal('finalSummary' in parsedComplete, false);

    // Reactions, pings, and client-injected completion flags must NOT unlock completion
    for (let i = 0; i < 5; i++) {
      await gamesService.makeMove(session.id, u1._id.toString(), {
        actionId: `99999999-9999-4999-8999-${String(i + 1).padStart(12, '0')}`,
        expectedSeq: i,
        moveType: i % 2 === 0 ? 'REACTION' : 'ROUND_PING',
        moveData: {
          reactionId: 'wave',
          gameOver: true,
          ended: true,
          serverEnded: true,
          completedByServer: true,
        },
      });
    }
    await assert.rejects(
      () =>
        gamesService.completeGameSession(
          session.id,
          u1._id.toString(),
          parsedComplete
        ),
      (err: any) => err.code === 'GAME_NOT_COMPLETED'
    );

    // Only authoritative server engine completion finalizes the session (never raw client moves)
    const completed = await gamesService.finalizeGameByEngine(session.id, {
      reason: parsedComplete.reason,
    });
    assert.equal(completed.session.status, 'COMPLETED');
    assert.equal(completed.session.winnerId, null);

    // Retrying engine finalization on an already COMPLETED session is idempotent and preserves original outcome
    const retriedFinalize = await gamesService.finalizeGameByEngine(session.id, {
      winnerId: u2._id.toString(),
      reason: 'TIME_UP',
      scores: { [u2._id.toString()]: 99 },
    });
    assert.equal(retriedFinalize.session.status, 'COMPLETED');
    assert.equal(retriedFinalize.session.winnerId, null);
    assert.equal(retriedFinalize.session.finalSummary?.reason, 'COMPLETED');

    await assert.rejects(
      () =>
        gamesService.makeMove(session.id, u1._id.toString(), {
          actionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          expectedSeq: 0,
          moveData: { dropX: 0.5 },
        }),
      (err: any) => err.code === 'STALE_STATE' && err.statusCode === 409
    );

    // Mutual highlight consent required before saving sharedHighlight
    const h1 = await gamesService.recordHighlightConsent(
      session.id,
      u1._id.toString(),
      { consent: true, highlightText: 'Fun tower stack!' }
    );
    assert.equal(h1.sharedSaved, false);
    const h2 = await gamesService.recordHighlightConsent(
      session.id,
      u2._id.toString(),
      { consent: true }
    );
    assert.equal(h2.sharedSaved, true);
    assert.equal(h2.session.sharedHighlight.text, 'Fun tower stack!');

    // Mutual rematch creates one new WAITING session at round 1 (concurrent-safe)
    const rm1 = await gamesService.rematchGameSession(
      session.id,
      u1._id.toString(),
      true
    );
    assert.equal(rm1.rematchStatus, 'PENDING');
    const [rm2a, rm2b] = await Promise.all([
      gamesService.rematchGameSession(session.id, u2._id.toString(), true),
      gamesService.rematchGameSession(session.id, u2._id.toString(), true),
    ]);
    assert.equal(rm2a.rematchStatus, 'CREATED');
    assert.equal(rm2a.newSession.id, rm2b.newSession.id);
    assert.equal(rm2a.newSession.status, 'WAITING');
    assert.equal(rm2a.newSession.currentRound, 1);
    assert.notEqual(rm2a.newSession.id, session.id);
    assert.equal(
      await GameSessionModel.countDocuments({
        rematchFromSessionId: session.id,
        isRematch: true,
      }),
      1
    );

    const { GameParticipantModel } = await import(
      '../src/modules/games/gameParticipant.model.js'
    );
    const { GameInvitationModel } = await import(
      '../src/modules/games/gameInvitation.model.js'
    );

    // Interrupted invitation acceptance recovery: missing participant + unset invitation.sessionId are reconciled on retry
    await GameParticipantModel.deleteOne({
      sessionId: session.id,
      userId: u2._id,
    });
    await GameInvitationModel.updateOne(
      { _id: inv.invitation.id },
      { $unset: { sessionId: '' } }
    );
    const retriedAccept = await gamesService.respondInvitation(
      inv.invitation.id,
      u2._id.toString(),
      'ACCEPT'
    );
    assert.equal(retriedAccept.session.id, session.id);
    assert.equal(
      await GameParticipantModel.countDocuments({ sessionId: session.id }),
      2
    );
    const reconciledInv = await GameInvitationModel.findById(
      inv.invitation.id
    ).lean();
    assert.equal(reconciledInv?.sessionId?.toString(), session.id);

    // Interrupted rematch recovery: missing participant + unset rematchSessionId are reconciled on retry
    await GameParticipantModel.deleteOne({
      sessionId: rm2a.newSession.id,
      userId: u1._id,
    });
    await GameSessionModel.updateOne(
      { _id: session.id },
      { $unset: { rematchSessionId: '' } }
    );
    const retriedRematch = await gamesService.rematchGameSession(
      session.id,
      u2._id.toString(),
      true
    );
    assert.equal(retriedRematch.newSession.id, rm2a.newSession.id);
    assert.equal(
      await GameParticipantModel.countDocuments({
        sessionId: rm2a.newSession.id,
      }),
      2
    );
    assert.equal(
      await GameSessionModel.countDocuments({
        rematchFromSessionId: session.id,
        isRematch: true,
      }),
      1
    );

    // Unsafe clue detection, server-resolved reporting & recovery (2.031)
    const unsafe = questsService.validateClueSafety(
      'Follow her to her home address'
    );
    assert.equal(unsafe.safe, false);
    assert.ok(unsafe.flags.includes('PERSON_TRACKING'));

    // Reporting without any sessionId/matchId/targetUserId must fail closed (never fake reported: true)
    await assert.rejects(
      () =>
        questsService.reportUnsafeClue({
          reporterUserId: u1._id.toString(),
          clueText: 'Follow her to her home address',
        }),
      (err: any) => err.code === 'TARGET_REQUIRED'
    );

    // Reporting with sessionId resolves peer on server and persists SafetyReport
    const reportRes = await questsService.reportUnsafeClue({
      reporterUserId: u1._id.toString(),
      sessionId: session.id,
      clueText: 'Follow her to her home address',
    });
    assert.equal(reportRes.reported, true);
    assert.ok(typeof reportRes.reportId === 'string' && reportRes.reportId.length > 0);
    assert.equal(reportRes.blocked, true);

    // Recovery validation: missing sessionId, non-existent session, and unauthorized outsider must fail closed
    await assert.rejects(
      () =>
        questsService.recoverUnsafeClue({
          userId: u1._id.toString(),
          action: 'REPLACE',
          replacementClue: 'Meet near the main library fountain',
        }),
      (err: any) => err.code === 'SESSION_REQUIRED'
    );

    await assert.rejects(
      () =>
        questsService.recoverUnsafeClue({
          userId: u1._id.toString(),
          sessionId: '507f1f77bcf86cd799439011',
          action: 'ACCESSIBLE_ALTERNATIVE',
        }),
      (err: any) => err.code === 'GAME_SESSION_NOT_FOUND' || err.statusCode === 404
    );

    const u3 = await UserModel.create({
      email: 'p2-outsider@example.com',
      phone: '+15550000103',
      name: 'P2Outsider',
    });
    await assert.rejects(
      () =>
        questsService.recoverUnsafeClue({
          userId: u3._id.toString(),
          sessionId: rm2a.newSession.id,
          action: 'ACCESSIBLE_ALTERNATIVE',
        }),
      (err: any) => err.code === 'FORBIDDEN_MATCH_ACCESS'
    );

    const accAlt = await questsService.recoverUnsafeClue({
      userId: u1._id.toString(),
      sessionId: rm2a.newSession.id,
      action: 'ACCESSIBLE_ALTERNATIVE',
    });
    assert.equal(accAlt.recovered, true);
    assert.equal(accAlt.accessibleMode, true);

    await assert.rejects(
      () =>
        questsService.recoverUnsafeClue({
          userId: u1._id.toString(),
          sessionId: rm2a.newSession.id,
          action: 'REPLACE',
          replacementClue: 'Meet at my apartment',
        }),
      (err: any) => err.code === 'UNSAFE_CLUE'
    );

    const safeReplace = await questsService.recoverUnsafeClue({
      userId: u1._id.toString(),
      sessionId: rm2a.newSession.id,
      action: 'REPLACE',
      replacementClue: 'Meet near the main library fountain',
    });
    assert.equal(safeReplace.recovered, true);

    // STOP_GAME with matchId must actually stop the active session (and fail closed when none exists)
    const stopRes = await questsService.recoverUnsafeClue({
      userId: u1._id.toString(),
      matchId: match.id,
      action: 'STOP_GAME',
    });
    assert.equal(stopRes.recovered, true);
    assert.equal(stopRes.session?.status, 'ABANDONED');
    const stoppedInDb = await GameSessionModel.findById(rm2a.newSession.id).lean();
    assert.equal(stoppedInDb?.status, 'ABANDONED');

    await assert.rejects(
      () =>
        questsService.recoverUnsafeClue({
          userId: u1._id.toString(),
          matchId: match.id,
          action: 'STOP_GAME',
        }),
      (err: any) => err.code === 'GAME_SESSION_NOT_FOUND'
    );
  });
});
