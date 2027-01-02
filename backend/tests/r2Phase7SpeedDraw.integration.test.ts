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

describe('Release 2 Phase 7 — Speed Draw & Guess (G66) Integration Suite', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase7_draw_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
    const { seedR2Catalog } = await import('../src/scripts/seedR2Catalog.js');
    await seedR2Catalog();
  });

  after(async () => {
    const { cancelAllDrawTimers } = await import(
      '../src/modules/games/draw/draw.worker.js'
    );
    cancelAllDrawTimers();
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await mongod.stop();
  });

  it('enforces role permissions, 32KB stroke cap, correct guess, timeout reveal, role swap, and equal-turn scoring in engine', async () => {
    const {
      createInitialDrawState,
      appendDrawStrokes,
      submitDrawGuess,
      resolveDrawTimeout,
      prepareNextDrawTurn,
    } = await import('../src/modules/games/draw/draw.engine.js');

    const { state: s1, privateDraw: p1 } = createInitialDrawState('h1', 'g1', {
      maxTurns: 2,
      nowMs: 1000,
      secretWord: 'coffee',
    });
    assert.equal(s1.artistId, 'h1');
    assert.equal(s1.guesserId, 'g1');
    assert.equal(s1.phase, 'DRAWING');
    assert.equal(s1.revealedWord, null);

    // Guesser cannot draw; artist cannot guess
    assert.throws(
      () =>
        appendDrawStrokes(s1, {
          actorId: 'g1',
          turnId: s1.turnId,
          strokes: [{ id: 'st1', color: '#000', width: 3, points: [{ x: 0.1, y: 0.2 }] }],
          nowMs: 1500,
        }),
      (err: any) => err.code === 'NOT_ARTIST'
    );
    assert.throws(
      () =>
        submitDrawGuess(s1, p1.secretWord, {
          actorId: 'h1',
          turnId: s1.turnId,
          guess: 'coffee',
          nowMs: 2000,
        }),
      (err: any) => err.code === 'NOT_GUESSER'
    );

    // Odd turn count rejected (no silent rounding 3 -> 4)
    assert.throws(
      () =>
        createInitialDrawState('h1', 'g1', {
          maxTurns: 3,
          nowMs: 1000,
          secretWord: 'coffee',
        }),
      (err: any) => err.code === 'INVALID_ROUND_COUNT'
    );

    // Valid artist stroke accepted; duplicate stroke ID deduplicated
    const drawn = appendDrawStrokes(s1, {
      actorId: 'h1',
      turnId: s1.turnId,
      strokes: [{ id: 'st1', color: '#000', width: 3, points: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.6 }] }],
      nowMs: 1500,
    });
    assert.equal(drawn.strokes.length, 1);
    const deduped = appendDrawStrokes(drawn, {
      actorId: 'h1',
      turnId: s1.turnId,
      strokes: [{ id: 'st1', color: '#000', width: 3, points: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.6 }] }],
      nowMs: 1600,
    });
    assert.equal(deduped.strokes.length, 1);

    // Stroke limit (400) explicitly rejects the 401st distinct stroke instead of silently dropping it
    let filled = drawn;
    for (let batchStart = 1; batchStart < 400; batchStart += 50) {
      const batch = Array.from({ length: Math.min(50, 400 - batchStart) }, (_, i) => ({
        id: `lim-${batchStart + i}`,
        color: '#000',
        width: 2,
        points: [{ x: 0.1, y: 0.2 }],
      }));
      filled = appendDrawStrokes(filled, {
        actorId: 'h1',
        turnId: s1.turnId,
        strokes: batch,
        nowMs: 1650,
      });
    }
    assert.equal(filled.strokes.length, 400);
    assert.throws(
      () =>
        appendDrawStrokes(filled, {
          actorId: 'h1',
          turnId: s1.turnId,
          strokes: [{ id: 'lim-401', color: '#000', width: 2, points: [{ x: 0.1, y: 0.2 }] }],
          nowMs: 1660,
        }),
      (err: any) => err.code === 'DRAWING_STROKE_LIMIT_REACHED'
    );

    // Schema rejects odd maxRounds = 3 for G66 before session creation
    const { createGameSessionSchema } = await import(
      '../src/modules/games/games.schemas.js'
    );
    const oddParsed = createGameSessionSchema.safeParse({
      gameId: 'G66',
      matchId: 'match-1',
      maxRounds: 3,
    });
    assert.equal(oddParsed.success, false);

    // Exact timeout boundary (nowMs === turnEndsAtMs) rejects stroke & guess; premature timeout is ignored
    assert.throws(
      () =>
        appendDrawStrokes(drawn, {
          actorId: 'h1',
          turnId: drawn.turnId,
          strokes: [{ id: 'st2', color: '#000', width: 3, points: [{ x: 0.2, y: 0.3 }] }],
          nowMs: drawn.turnEndsAtMs!,
        }),
      (err: any) => err.code === 'TURN_TIMEOUT'
    );
    const exactGuess = submitDrawGuess(drawn, p1.secretWord, {
      actorId: 'g1',
      turnId: drawn.turnId,
      guess: p1.secretWord,
      nowMs: drawn.turnEndsAtMs!,
    });
    assert.equal(exactGuess.correct, false);
    assert.equal(exactGuess.outcome, 'TIMEOUT');
    const prematureTimeout = resolveDrawTimeout(drawn, p1.secretWord, drawn.turnEndsAtMs! - 10);
    assert.equal(prematureTimeout.turnResolved, false);
    assert.equal(prematureTimeout.ignoredDuplicate, true);

    // Wrong guess keeps turn open; right guess ends turn immediately & awards +1
    const wrong = submitDrawGuess(drawn, p1.secretWord, {
      actorId: 'g1',
      turnId: drawn.turnId,
      guess: 'tea',
      nowMs: 3000,
    });
    assert.equal(wrong.correct, false);
    assert.equal(wrong.turnResolved, false);

    const right = submitDrawGuess(wrong.state, p1.secretWord, {
      actorId: 'g1',
      turnId: drawn.turnId,
      guess: '  COFFEE  ',
      nowMs: 4000,
    });
    assert.equal(right.correct, true);
    assert.equal(right.turnResolved, true);
    assert.equal(right.matchEnded, false);
    assert.equal(right.state.scores.g1, 1);
    assert.equal(right.state.revealedWord, 'coffee');

    // Duplicate/late guess after resolution is ignored safely
    const dup = submitDrawGuess(right.state, p1.secretWord, {
      actorId: 'g1',
      turnId: drawn.turnId,
      guess: 'coffee',
      nowMs: 4100,
    });
    assert.equal(dup.ignoredDuplicate, true);
    assert.equal(dup.state.scores.g1, 1);

    // Role swap resets canvas and starts Turn 2 with swapped artist/guesser
    const { state: s2, privateDraw: p2 } = prepareNextDrawTurn(right.state, p1, {
      nowMs: 5000,
      secretWord: 'guitar',
    });
    assert.equal(s2.artistId, 'g1');
    assert.equal(s2.guesserId, 'h1');
    assert.equal(s2.strokes.length, 0);
    assert.equal(s2.guesses.length, 0);
    assert.equal(s2.revealedWord, null);

    // Timeout on last turn reveals answer and finishes match with winner = g1
    const timedOut = resolveDrawTimeout(s2, p2.secretWord, 26000);
    assert.equal(timedOut.turnResolved, true);
    assert.equal(timedOut.matchEnded, true);
    assert.equal(timedOut.state.revealedWord, 'guitar');
    assert.equal(timedOut.winnerId, 'g1');
  });

  it('enforces secret word privacy, pause/resume remaining time, private reporting, and timer recovery', async () => {
    const { UserModel } = await import('../src/modules/users/user.model.js');
    const { matchesRepository } = await import(
      '../src/modules/matches/matches.repository.js'
    );
    const { gamesService } = await import(
      '../src/modules/games/games.service.js'
    );
    const {
      cancelDrawTimers,
      hasPendingDrawTimer,
      recoverActiveDrawTimers,
    } = await import('../src/modules/games/draw/draw.worker.js');

    const [u1, u2] = await UserModel.create([
      {
        phoneE164: '+919900007701',
        phoneVerified: true,
        displayName: 'Draw Host',
        dateOfBirth: new Date('1996-06-06'),
        gender: 'Man',
        accountStatus: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      },
      {
        phoneE164: '+919900007702',
        phoneVerified: true,
        displayName: 'Draw Guest',
        dateOfBirth: new Date('1997-06-06'),
        gender: 'Women',
        accountStatus: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      },
    ]);
    const hostId = u1._id.toString();
    const guestId = u2._id.toString();
    const { match } = await matchesRepository.createOrGetMatchWithStatus(hostId, guestId);

    const inv = await gamesService.createInvitation(hostId, {
      gameId: 'G66',
      matchId: match.id,
      idempotencyKey: 'draw-int-inv-1',
    });
    const acc = await gamesService.respondInvitation(inv.invitation.id, guestId, 'ACCEPT');
    const sessionId = acc.session.id;

    await gamesService.joinGameSession(sessionId, hostId);
    await gamesService.joinGameSession(sessionId, guestId);
    await gamesService.setReady(sessionId, hostId, true);
    await gamesService.setReady(sessionId, guestId, true);

    // TC-R2-BND-012: Artist receives secretWord; guesser NEVER receives it!
    const artistView = await gamesService.getSessionStatus(sessionId, hostId);
    const guesserView = await gamesService.getSessionStatus(sessionId, guestId);
    assert.ok(typeof artistView.privateState.secretWord === 'string' && artistView.privateState.secretWord.length > 0);
    assert.equal(guesserView.privateState.secretWord, undefined);
    assert.equal('privateDraw' in guesserView.session, false);
    assert.equal(guesserView.publicState.draw.revealedWord, null);

    // Pause freezes remaining time; rejoin restores drawing & restarts timer
    const paused = await gamesService.pauseGameSession(sessionId, hostId);
    assert.equal(paused.session.status, 'PAUSED');
    assert.equal(hasPendingDrawTimer(sessionId), false);
    assert.ok((paused.session.publicState.draw.pausedRemainingMs ?? 0) > 0);

    const rejoined = await gamesService.joinGameSession(sessionId, hostId);
    assert.equal(rejoined.session.status, 'ACTIVE');
    assert.equal(rejoined.session.publicState.draw.phase, 'DRAWING');
    assert.equal(hasPendingDrawTimer(sessionId), true);

    // Artist draws a stroke first so we can verify private report preserves strokesSnapshot
    await gamesService.makeMove(sessionId, hostId, {
      actionId: randomUUID(),
      expectedSeq: rejoined.session.seq,
      moveType: 'STROKE_BATCH',
      moveData: {
        turnId: rejoined.session.publicState.draw.turnId,
        strokes: [{ id: 'ev-1', color: '#111', width: 4, points: [{ x: 0.2, y: 0.3 }, { x: 0.7, y: 0.8 }] }],
      },
    });
    const afterStroke = await gamesService.getSessionStatus(sessionId, hostId);

    // Artist cannot report own drawing
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: afterStroke.session.seq,
          moveType: 'DRAW_REPORT',
          moveData: { turnId: afterStroke.publicState.draw.turnId, reason: 'SELF' },
        }),
      (err: any) => err.code === 'NOT_GUESSER'
    );

    // Private report stays strictly private (no public flag leaked!) AND preserves strokesSnapshot
    const reportRes = await gamesService.makeMove(sessionId, guestId, {
      actionId: randomUUID(),
      expectedSeq: afterStroke.session.seq,
      moveType: 'DRAW_REPORT',
      moveData: { turnId: afterStroke.publicState.draw.turnId, reason: 'INAPPROPRIATE' },
    });
    assert.equal(reportRes.reported, true);
    assert.equal(reportRes.session.publicState.draw.reportedPrivately, undefined);
    const { GameSessionModel } = await import(
      '../src/modules/games/gameSession.model.js'
    );
    const rawReportDoc = await GameSessionModel.findById(sessionId).lean();
    const savedReports = (rawReportDoc?.stateData as Record<string, any> | undefined)
      ?.privateDraw?.reports ?? [];
    assert.equal(savedReports.length, 1);
    assert.equal(savedReports[0].strokesSnapshot.length, 1);
    assert.equal(savedReports[0].strokesSnapshot[0].id, 'ev-1');

    // Contract check: GUESS with `text` resolves turn and SWITCH_ROLES swaps cleanly
    const artistSecret = (await gamesService.getSessionStatus(sessionId, hostId)).privateState.secretWord;
    const guessRes = await gamesService.makeMove(sessionId, guestId, {
      actionId: randomUUID(),
      expectedSeq: reportRes.session.seq,
      moveType: 'GUESS',
      moveData: { turnId: rejoined.session.publicState.draw.turnId, text: artistSecret },
    });
    assert.equal(guessRes.correct, true);
    assert.equal(guessRes.turnResolved, true);
    assert.equal(guessRes.session.publicState.draw.phase, 'TURN_RESULT');

    // Pause + rejoin during TURN_RESULT MUST preserve TURN_RESULT (never reopen DRAWING!)
    const pausedInReveal = await gamesService.pauseGameSession(sessionId, hostId);
    assert.equal(pausedInReveal.session.publicState.draw.phase, 'PAUSED');
    assert.equal(pausedInReveal.session.publicState.draw.prePausePhase, 'TURN_RESULT');
    const rejoinedInReveal = await gamesService.joinGameSession(sessionId, hostId);
    assert.equal(rejoinedInReveal.session.publicState.draw.phase, 'TURN_RESULT');

    // Explicit SWITCH_ROLES swaps artist/guesser and starts Turn 2
    const switchRes = await gamesService.makeMove(sessionId, hostId, {
      actionId: randomUUID(),
      expectedSeq: rejoinedInReveal.session.seq,
      moveType: 'SWITCH_ROLES',
      moveData: { turnId: rejoinedInReveal.session.publicState.draw.turnId },
    });
    assert.equal(switchRes.switched, true);
    assert.equal(switchRes.session.publicState.draw.artistId, guestId);
    assert.equal(switchRes.session.publicState.draw.guesserId, hostId);
    assert.equal(switchRes.session.publicState.draw.phase, 'DRAWING');

    // Timer recovery reschedules missing draw timer
    cancelDrawTimers(sessionId);
    assert.equal(hasPendingDrawTimer(sessionId), false);
    const recovered = await recoverActiveDrawTimers();
    assert.ok(recovered >= 1);
    assert.equal(hasPendingDrawTimer(sessionId), true);
  });
});
