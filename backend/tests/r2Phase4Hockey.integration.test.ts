import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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

describe('Release 2 Phase 4 — Neon Air Hockey (G63) Integration Suite', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase4_hockey_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
    const { seedR2Catalog } = await import('../src/scripts/seedR2Catalog.js');
    await seedR2Catalog();
  });

  after(async () => {
    const { stopAllHockeyLoops } = await import(
      '../src/modules/games/hockey/hockey.worker.js'
    );
    stopAllHockeyLoops();
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await mongod.stop();
  });

  it('enforces state protection, countdown, puck recovery, server timing, reaction preservation, atomic win, post-match reactions, disconnect recovery, and rematch reset', async () => {
    const { UserModel } = await import('../src/modules/users/user.model.js');
    const { GameSessionModel } = await import(
      '../src/modules/games/gameSession.model.js'
    );
    const { matchesRepository } = await import(
      '../src/modules/matches/matches.repository.js'
    );
    const { gamesService } = await import(
      '../src/modules/games/games.service.js'
    );
    const {
      createInitialHockeyState,
      stepHockeyPhysics,
    } = await import('../src/modules/games/hockey/hockey.engine.js');

    const [u1, u2] = await UserModel.create([
      {
        phoneE164: '+919900004401',
        phoneVerified: true,
        displayName: 'Host Player',
        dateOfBirth: new Date('1996-01-01'),
        gender: 'Man',
        accountStatus: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      },
      {
        phoneE164: '+919900004402',
        phoneVerified: true,
        displayName: 'Guest Player',
        dateOfBirth: new Date('1997-01-01'),
        gender: 'Women',
        accountStatus: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      },
    ]);
    const hostId = u1._id.toString();
    const guestId = u2._id.toString();
    const { match } = await matchesRepository.createOrGetMatchWithStatus(
      hostId,
      guestId
    );

    // 1. Invite & accept G63 session (first-to-5 enforces maxRounds = 5)
    const inv = await gamesService.createInvitation(hostId, {
      gameId: 'G63',
      matchId: match.id,
      idempotencyKey: 'hockey-test-inv-1',
    });
    const accepted = await gamesService.respondInvitation(
      inv.invitation.id,
      guestId,
      'ACCEPT'
    );
    const sessionId = accepted.session.id;
    assert.equal(accepted.session.maxRounds, 5);

    await gamesService.joinGameSession(sessionId, hostId);
    await gamesService.joinGameSession(sessionId, guestId);

    // 2. Start signal: both players must confirm Ready before hockey state activates
    const r1 = await gamesService.setReady(sessionId, hostId, true);
    assert.equal(r1.session.status, 'WAITING');
    const r2 = await gamesService.setReady(sessionId, guestId, true);
    assert.equal(r2.session.status, 'ACTIVE');
    assert.equal(r2.session.publicState.hockey.phase, 'READY_COUNTDOWN');

    // Item 1 (Sign-off): Wait past 1.5s countdown with ZERO client input and verify puck moves automatically!
    await new Promise((resolve) => setTimeout(resolve, 2100));
    const afterAutoCountdown = await gamesService.getSessionStatus(sessionId, hostId);
    assert.equal(afterAutoCountdown.session.publicState.hockey.phase, 'PLAYING');
    assert.ok(
      afterAutoCountdown.session.publicState.hockey.puck.x !== 0.5 ||
        afterAutoCountdown.session.publicState.hockey.puck.y !== 0.5
    );

    // Item 2: Moving a paddle during countdown MUST NOT bypass countdown or move puck
    const cdEngine = createInitialHockeyState(hostId, guestId, { countdownMs: 5000 });
    const cdStep = stepHockeyPhysics(cdEngine, {
      stepMs: 60,
      actorId: hostId,
      paddleX: 0.55,
      paddleY: 0.8,
    });
    assert.equal(cdStep.state.phase, 'READY_COUNTDOWN');
    assert.equal(cdStep.state.puck.x, 0.5);
    assert.equal(cdStep.state.puck.y, 0.5);

    // Item 3: Running 550 physics steps never leaves a dead/stationary puck in PLAYING
    let stallState = createInitialHockeyState(hostId, guestId);
    for (let i = 0; i < 550; i++) {
      const s = stepHockeyPhysics(stallState, { stepMs: 60 });
      stallState = s.state;
      if (stallState.phase === 'FINISHED') break;
      if (stallState.phase === 'PLAYING' && i > 400) {
        // Puck must remain recoverable (either active velocity or stalled counter counting toward re-serve)
        assert.ok(
          Math.hypot(stallState.puck.vx, stallState.puck.vy) > 0 ||
            (stallState.stalledTicks ?? 0) > 0
        );
      }
    }
    assert.ok(
      stallState.phase === 'FINISHED' ||
        Math.hypot(stallState.puck.vx, stallState.puck.vy) > 0
    );

    // Item 1: Client cannot overwrite protected hockey state via REACTION or unsupported move types
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'REACTION',
          moveData: { hockey: { scores: { [hostId]: 99 } } },
        }),
      (err: any) => err.code === 'SERVER_AUTHORITATIVE_ONLY'
    );
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'ARBITRARY_CHEAT',
          moveData: {},
        }),
      (err: any) => err.code === 'INVALID_MOVE_TYPE'
    );

    // Item 4: Client-supplied stepMs is rejected by strict paddle schema
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'HOCKEY_PADDLE',
          moveData: { x: 0.5, y: 0.8, stepMs: 999 },
        }),
      (err: any) => err.code === 'INVALID_COORDINATES'
    );

    // Item 8 / validation: Reject GOAL_EVENT, NaN, out-of-bounds, wrong half
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'GOAL_EVENT',
          moveData: { scorerId: hostId },
        }),
      (err: any) => err.code === 'SERVER_AUTHORITATIVE_ONLY'
    );
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'HOCKEY_PADDLE',
          moveData: { x: Number.NaN, y: 0.8 },
        }),
      (err: any) => err.code === 'INVALID_COORDINATES'
    );
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'HOCKEY_PADDLE',
          moveData: { x: 1.5, y: 0.8 },
        }),
      (err: any) => err.code === 'OUT_OF_BOUNDS'
    );
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'HOCKEY_PADDLE',
          moveData: { x: 0.5, y: 0.2 },
        }),
      (err: any) => err.code === 'WRONG_RINK_HALF'
    );
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, guestId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'HOCKEY_PADDLE',
          moveData: { x: 0.5, y: 0.8 },
        }),
      (err: any) => err.code === 'WRONG_RINK_HALF'
    );

    // Item 3 (Sign-off): Simultaneous paddle updates from BOTH players succeed with zero 409 conflicts
    const [simHost, simGuest] = await Promise.all([
      gamesService.makeMove(sessionId, hostId, {
        actionId: randomUUID(),
        expectedSeq: 0,
        moveType: 'HOCKEY_PADDLE',
        moveData: { x: 0.44, y: 0.82 },
      }),
      gamesService.makeMove(sessionId, guestId, {
        actionId: randomUUID(),
        expectedSeq: 0,
        moveType: 'HOCKEY_PADDLE',
        moveData: { x: 0.56, y: 0.18 },
      }),
    ]);
    assert.equal(simHost.state.hockey.paddles[hostId].x, 0.44);
    assert.equal(simGuest.state.hockey.paddles[guestId].x, 0.56);

    // Valid paddle move (without stepMs) & duplicate retry
    const moveActionId = randomUUID();
    const validMove = await gamesService.makeMove(sessionId, hostId, {
      actionId: moveActionId,
      expectedSeq: 0,
      moveType: 'HOCKEY_PADDLE',
      moveData: { x: 0.55, y: 0.8 },
    });
    assert.equal(validMove.state.hockey.paddles[hostId].x, 0.55);

    const dupMove = await gamesService.makeMove(sessionId, hostId, {
      actionId: moveActionId,
      expectedSeq: 0,
      moveType: 'HOCKEY_PADDLE',
      moveData: { x: 0.55, y: 0.8 },
    });
    assert.equal(dupMove.state.hockey.paddles[hostId].x, 0.55);

    // Item 5: Sending a REACTION preserves full authoritative hockey state
    const reactionRes = await gamesService.makeMove(sessionId, hostId, {
      actionId: randomUUID(),
      expectedSeq: 0,
      moveType: 'REACTION',
      moveData: { reactionId: 'wave', label: 'Wave 👋' },
    });
    assert.equal(reactionRes.seq, 1);
    assert.ok(reactionRes.state.hockey);
    assert.equal(reactionRes.state.hockey.paddles[hostId].x, 0.55);
    assert.equal(reactionRes.state.label, 'Wave 👋');

    // Stale expectedSeq on lifecycle/non-paddle action returns 409 STALE_STATE
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, guestId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'REACTION',
          moveData: { reactionId: 'cheers', label: 'Cheers 🥂' },
        }),
      (err: any) => err.code === 'STALE_STATE'
    );

    // Item 2 (Sign-off): Disconnect recovery + joinGameSession rejoin keeps status & hockey.phase in sync
    const paused = await gamesService.handleDisconnectInLiveSession(
      sessionId,
      guestId
    );
    assert.equal(paused?.status, 'PAUSED');
    assert.equal(paused?.publicState?.hockey?.phase, 'PAUSED');

    const rejoined = await gamesService.joinGameSession(sessionId, guestId);
    assert.equal(rejoined.session.status, 'ACTIVE');
    assert.equal(rejoined.session.publicState.hockey.phase, 'PLAYING');

    // Item 6: Atomic 5th-goal completion in a single update
    await GameSessionModel.updateOne(
      { _id: sessionId },
      {
        $set: {
          'stateData.publicState.hockey.scores': { [hostId]: 4, [guestId]: 2 },
          'stateData.publicState.hockey.puck': { x: 0.5, y: 0.05, vx: 0, vy: -0.03 },
        },
      }
    );
    const winMove = await gamesService.makeMove(sessionId, hostId, {
      actionId: randomUUID(),
      expectedSeq: 1,
      moveType: 'HOCKEY_STEP',
      moveData: {},
    });
    assert.equal(winMove.session.status, 'COMPLETED');
    assert.equal(winMove.session.winnerId, hostId);
    assert.equal(winMove.session.finalSummary.scores[hostId], 5);
    assert.equal(winMove.session.finalSummary.scores[guestId], 2);

    // Item 7: Post-match reaction works without altering score or winner
    const postReact = await gamesService.sendPostMatchReaction(sessionId, guestId, {
      reactionId: 'gg',
      label: 'GG! ✨',
    });
    assert.equal(postReact.reaction.label, 'GG! ✨');
    assert.equal(postReact.session.winnerId, hostId);
    assert.equal(postReact.session.finalSummary.scores[hostId], 5);

    // Mutual rematch resets hockey state to 0-0 while preserving previous session results
    const rm1 = await gamesService.rematchGameSession(sessionId, hostId, true);
    assert.equal(rm1.rematchStatus, 'PENDING');
    const rm2 = await gamesService.rematchGameSession(sessionId, guestId, true);
    assert.equal(rm2.rematchStatus, 'CREATED');
    assert.equal(rm2.newSession.publicState.hockey.scores[hostId], 0);
    assert.equal(rm2.newSession.publicState.hockey.scores[guestId], 0);
    assert.equal(rm2.newSession.publicState.hockey.phase, 'READY_COUNTDOWN');
  });

  it('scores naturally to 5 with varied serve angles and no zero-goal loop', async () => {
    const {
      createInitialHockeyState,
      stepHockeyPhysics,
      computeServeVelocity,
    } = await import('../src/modules/games/hockey/hockey.engine.js');

    const s0 = computeServeVelocity(0, true);
    const s1 = computeServeVelocity(1, false);
    const s2 = computeServeVelocity(2, true);
    assert.notDeepEqual(s0, s1);
    assert.notDeepEqual(s0, s2);

    const hostId = 'sim-host';
    const guestId = 'sim-guest';
    let state = createInitialHockeyState(hostId, guestId, { countdownMs: 0 });
    // Park paddles aside so serves/rebounds can score naturally
    state.paddles[hostId] = { x: 0.12, y: 0.85 };
    state.paddles[guestId] = { x: 0.88, y: 0.15 };

    let sawIntermediateScore = false;
    let ticks = 0;
    const maxTicks = 4000;
    while (state.phase !== 'FINISHED' && ticks < maxTicks) {
      const res = stepHockeyPhysics(state, { stepMs: 60 });
      state = res.state;
      const total = (state.scores[hostId] ?? 0) + (state.scores[guestId] ?? 0);
      if (total > 0 && state.phase !== 'FINISHED') {
        sawIntermediateScore = true;
      }
      ticks++;
    }

    assert.equal(state.phase, 'FINISHED', `expected match to end naturally within ${maxTicks} ticks`);
    assert.ok(sawIntermediateScore, 'expected at least one intermediate score before FINISHED');
    assert.ok((state.serveCount ?? 0) >= 4, 'expected varied serves to advance serveCount');
    assert.ok(
      state.scores[hostId] === 5 || state.scores[guestId] === 5,
      'expected a player to reach 5 goals naturally'
    );
  });

  it('preserves READY_COUNTDOWN across pause and rejoin instead of jumping to PLAYING', async () => {
    const { UserModel } = await import('../src/modules/users/user.model.js');
    const { matchesRepository } = await import(
      '../src/modules/matches/matches.repository.js'
    );
    const { gamesService } = await import(
      '../src/modules/games/games.service.js'
    );

    const [u1, u2] = await UserModel.create([
      {
        phoneE164: '+919900004403',
        phoneVerified: true,
        displayName: 'Countdown Host',
        dateOfBirth: new Date('1996-02-02'),
        gender: 'Man',
        accountStatus: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      },
      {
        phoneE164: '+919900004404',
        phoneVerified: true,
        displayName: 'Countdown Guest',
        dateOfBirth: new Date('1997-02-02'),
        gender: 'Women',
        accountStatus: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      },
    ]);
    const hostId = u1._id.toString();
    const guestId = u2._id.toString();
    const { match } = await matchesRepository.createOrGetMatchWithStatus(
      hostId,
      guestId
    );

    const inv = await gamesService.createInvitation(hostId, {
      gameId: 'G63',
      matchId: match.id,
      idempotencyKey: 'hockey-countdown-pause-inv',
    });
    const accepted = await gamesService.respondInvitation(
      inv.invitation.id,
      guestId,
      'ACCEPT'
    );
    const sessionId = accepted.session.id;

    await gamesService.joinGameSession(sessionId, hostId);
    await gamesService.joinGameSession(sessionId, guestId);
    await gamesService.setReady(sessionId, hostId, true);
    const readyRes = await gamesService.setReady(sessionId, guestId, true);
    assert.equal(readyRes.session.status, 'ACTIVE');
    assert.equal(readyRes.session.publicState.hockey.phase, 'READY_COUNTDOWN');

    // Immediately pause during READY_COUNTDOWN
    const paused = await gamesService.pauseGameSession(sessionId, hostId);
    assert.equal(paused.session.status, 'PAUSED');
    assert.equal(paused.session.publicState.hockey.phase, 'PAUSED');
    assert.equal(paused.session.publicState.hockey.prePausePhase, 'READY_COUNTDOWN');
    assert.ok(
      typeof paused.session.publicState.hockey.pausedCountdownRemainingMs === 'number' &&
        paused.session.publicState.hockey.pausedCountdownRemainingMs >= 500
    );

    // Rejoin must restore READY_COUNTDOWN with a future countdownEndsAt, NOT PLAYING
    const rejoined = await gamesService.joinGameSession(sessionId, hostId);
    assert.equal(rejoined.session.status, 'ACTIVE');
    assert.equal(rejoined.session.publicState.hockey.phase, 'READY_COUNTDOWN');
    assert.ok(
      rejoined.session.publicState.hockey.countdownEndsAt &&
        Date.parse(rejoined.session.publicState.hockey.countdownEndsAt) > Date.now()
    );
  });
});
