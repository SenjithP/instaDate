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

describe('Release 2 Phase 6 — Reaction Duel (G65) Integration Suite', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase6_duel_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
    const { seedR2Catalog } = await import('../src/scripts/seedR2Catalog.js');
    await seedR2Catalog();
  });

  after(async () => {
    const { cancelAllDuelTimers } = await import(
      '../src/modules/games/duel/duel.worker.js'
    );
    cancelAllDuelTimers();
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await mongod.stop();
  });

  it('handles false starts, reaction comparison, repeat tap ignoring, ties, network skew void, and three-win completion in engine', async () => {
    const {
      createInitialDuelState,
      issueDuelGoCue,
      recordDuelCueAck,
      resolveDuelTap,
      resolveDuelVoid,
      prepareNextDuelRound,
    } = await import('../src/modules/games/duel/duel.engine.js');

    const { state: init } = createInitialDuelState('h1', 'g1', { nowMs: 1000 });
    assert.equal(init.phase, 'WAITING_GO');
    assert.equal(init.targetWins, 3);
    assert.equal(init.scores.h1, 0);
    assert.equal(init.scores.g1, 0);

    // Early tap before GO -> FALSE_START, opponent +1
    const early = resolveDuelTap(init, {
      actorId: 'h1',
      roundId: init.roundId,
      nowMs: 1200,
    });
    assert.equal(early.outcome, 'FALSE_START');
    assert.equal(early.winnerId, 'g1');
    assert.equal(early.state.scores.g1, 1);

    // Indistinguishable tie -> 0 points, incrementScoredRound = false
    const { state: r2Wait } = prepareNextDuelRound(early.state, {
      incrementScoredRound: true,
      nowMs: 2000,
    });
    let { state: r2Go } = issueDuelGoCue(r2Wait, 3000);

    // Missing cue acks MUST void the round with 0 points instead of awarding a win
    const noAck1 = resolveDuelTap(r2Go, { actorId: 'h1', roundId: r2Go.roundId, nowMs: 3250 });
    const noAckVoid = resolveDuelTap(noAck1.state, { actorId: 'g1', roundId: r2Go.roundId, nowMs: 3400 });
    assert.equal(noAckVoid.outcome, 'VOID');
    assert.equal(noAckVoid.incrementScoredRound, false);
    assert.equal(noAckVoid.state.scores.h1, 0);
    assert.equal(noAckVoid.state.scores.g1, 1);

    // Now acknowledge GO for both players and verify indistinguishable tie
    r2Go = recordDuelCueAck(r2Go, { userId: 'h1', roundId: r2Go.roundId, nowMs: 3010 }).state;
    r2Go = recordDuelCueAck(r2Go, { userId: 'g1', roundId: r2Go.roundId, nowMs: 3020 }).state;
    const t1 = resolveDuelTap(r2Go, { actorId: 'h1', roundId: r2Go.roundId, nowMs: 3250 });
    assert.equal(t1.roundResolved, false);
    // Repeat tap ignored
    const dupTap = resolveDuelTap(t1.state, { actorId: 'h1', roundId: r2Go.roundId, nowMs: 3260 });
    assert.equal(dupTap.ignoredDuplicate, true);
    const tieRes = resolveDuelTap(t1.state, { actorId: 'g1', roundId: r2Go.roundId, nowMs: 3260 });
    assert.equal(tieRes.outcome, 'TIE');
    assert.equal(tieRes.incrementScoredRound, false);
    assert.equal(tieRes.state.scores.h1, 0);
    assert.equal(tieRes.state.scores.g1, 1);

    // Network ack skew voids round fairly (0 pts)
    const { state: r3Wait } = prepareNextDuelRound(tieRes.state, {
      incrementScoredRound: false,
      nowMs: 4000,
    });
    let { state: r3Go } = issueDuelGoCue(r3Wait, 5000);
    r3Go = recordDuelCueAck(r3Go, { userId: 'h1', roundId: r3Go.roundId, nowMs: 5010 }).state;
    r3Go = recordDuelCueAck(r3Go, { userId: 'g1', roundId: r3Go.roundId, nowMs: 6500 }).state;
    const s1 = resolveDuelTap(r3Go, { actorId: 'h1', roundId: r3Go.roundId, nowMs: 5200 });
    const skewVoid = resolveDuelTap(s1.state, { actorId: 'g1', roundId: r3Go.roundId, nowMs: 6700 });
    assert.equal(skewVoid.outcome, 'VOID');
    assert.equal(skewVoid.incrementScoredRound, false);

    // Explicit void also leaves round number intact
    const explicitVoid = resolveDuelVoid(r3Go, 'SIGNAL_TIMEOUT', 9000);
    assert.equal(explicitVoid.outcome, 'VOID');
    assert.equal(explicitVoid.incrementScoredRound, false);

    // Valid faster reaction wins round and reaches 3 wins to end match
    let cur = prepareNextDuelRound(skewVoid.state, { incrementScoredRound: false }).state;
    cur.scores.g1 = 2;
    cur = issueDuelGoCue(cur, 10000).state;
    cur = recordDuelCueAck(cur, { userId: 'h1', roundId: cur.roundId, nowMs: 10010 }).state;
    cur = recordDuelCueAck(cur, { userId: 'g1', roundId: cur.roundId, nowMs: 10020 }).state;
    const a1 = resolveDuelTap(cur, { actorId: 'h1', roundId: cur.roundId, nowMs: 10350 });
    const winRes = resolveDuelTap(a1.state, { actorId: 'g1', roundId: cur.roundId, nowMs: 10200 });
    assert.equal(winRes.outcome, 'WIN');
    assert.equal(winRes.winnerId, 'g1');
    assert.equal(winRes.matchEnded, true);
    assert.equal(winRes.state.phase, 'FINISHED');
    assert.equal(winRes.state.scores.g1, 3);
  });

  it('keeps GO timing private, enforces G65 validation, pauses/restarts timers, completes at 3 wins, and rematches cleanly', async () => {
    const { UserModel } = await import('../src/modules/users/user.model.js');
    const { matchesRepository } = await import(
      '../src/modules/matches/matches.repository.js'
    );
    const { gamesService } = await import(
      '../src/modules/games/games.service.js'
    );
    const { cancelDuelTimers, hasPendingDuelGoTimer } = await import(
      '../src/modules/games/duel/duel.worker.js'
    );

    const [u1, u2] = await UserModel.create([
      {
        phoneE164: '+919900006601',
        phoneVerified: true,
        displayName: 'Duel Host',
        dateOfBirth: new Date('1996-04-04'),
        gender: 'Man',
        accountStatus: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      },
      {
        phoneE164: '+919900006602',
        phoneVerified: true,
        displayName: 'Duel Guest',
        dateOfBirth: new Date('1997-04-04'),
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
      gameId: 'G65',
      matchId: match.id,
      idempotencyKey: 'duel-int-inv-1',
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
    await gamesService.setReady(sessionId, hostId, true);
    const started = await gamesService.setReady(sessionId, guestId, true);

    // Privacy check: unreleased scheduledGoAtMs / privateDuel MUST NOT appear in projected session
    assert.equal('privateDuel' in started.session, false);
    assert.equal('scheduledGoAtMs' in (started.session.publicState?.duel ?? {}), false);
    assert.equal(started.session.publicState.duel.phase, 'WAITING_GO');
    assert.equal(hasPendingDuelGoTimer(sessionId), true);

    // Reject client-forged reactionMs & missing roundId
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'DUEL_TAP',
          moveData: { roundId: started.session.publicState.duel.roundId, reactionMs: 5 },
        }),
      (err: any) => err.code === 'SERVER_AUTHORITATIVE_ONLY'
    );
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'DUEL_TAP',
          moveData: {},
        }),
      (err: any) => err.code === 'INVALID_DUEL_TAP'
    );

    // Pause cancels timer; rejoin restarts fresh WAITING_GO round without leaking timing
    const paused = await gamesService.pauseGameSession(sessionId, hostId);
    assert.equal(paused.session.status, 'PAUSED');
    assert.equal(hasPendingDuelGoTimer(sessionId), false);
    const rejoined = await gamesService.joinGameSession(sessionId, hostId);
    assert.equal(rejoined.session.status, 'ACTIVE');
    assert.equal(rejoined.session.publicState.duel.phase, 'WAITING_GO');
    assert.equal(hasPendingDuelGoTimer(sessionId), true);

    // 3 false starts by host award guest 3 points and finish match automatically
    cancelDuelTimers(sessionId);
    const { GameSessionModel } = await import(
      '../src/modules/games/gameSession.model.js'
    );
    for (let i = 0; i < 3; i++) {
      cancelDuelTimers(sessionId);
      const snap = await gamesService.getSessionStatus(sessionId, hostId);
      const roundId = snap.publicState.duel.roundId;
      const tapRes = await gamesService.makeMove(sessionId, hostId, {
        actionId: randomUUID(),
        expectedSeq: snap.session.seq,
        moveType: 'DUEL_TAP',
        moveData: { roundId },
      });
      if (i < 2) {
        assert.equal(tapRes.roundResolved, true);
        assert.equal(tapRes.outcome, 'FALSE_START');
        assert.equal(tapRes.matchEnded, false);
        cancelDuelTimers(sessionId);
        // Move deterministically to next WAITING_GO round
        const nextRoundId = `duel-r${i + 2}-test`;
        await GameSessionModel.updateOne(
          { _id: sessionId },
          {
            $set: {
              'stateData.publicState.duel.phase': 'WAITING_GO',
              'stateData.publicState.duel.roundNumber': i + 2,
              'stateData.publicState.duel.roundId': nextRoundId,
              'stateData.publicState.duel.taps': {},
              'stateData.publicState.duel.cueIssuedAt': null,
              'stateData.publicState.duel.cueIssuedAtMs': null,
            },
          }
        );
      } else {
        assert.equal(tapRes.matchEnded, true);
        assert.equal(tapRes.session.status, 'COMPLETED');
        assert.equal(tapRes.session.winnerId, guestId);
        assert.equal(tapRes.session.finalSummary.scores[guestId], 3);
      }
    }

    // Mutual rematch resets scores to 0-0 and round to 1 with fresh roundId
    const rm1 = await gamesService.rematchGameSession(sessionId, hostId, true);
    assert.equal(rm1.rematchStatus, 'PENDING');
    const rm2 = await gamesService.rematchGameSession(sessionId, guestId, true);
    assert.equal(rm2.rematchStatus, 'CREATED');
    assert.equal(rm2.newSession.publicState.duel.scores[hostId], 0);
    assert.equal(rm2.newSession.publicState.duel.scores[guestId], 0);
    assert.equal(rm2.newSession.publicState.duel.roundNumber, 1);
    assert.equal(rm2.newSession.publicState.duel.phase, 'WAITING_GO');
  });

  it('preserves simultaneous cue acks and taps, ignores delayed interruptions, and recovers timers', async () => {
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
      cancelDuelTimers,
      hasPendingDuelNextRoundTimer,
      recoverActiveDuelTimers,
    } = await import('../src/modules/games/duel/duel.worker.js');

    const [u1, u2] = await UserModel.create([
      {
        phoneE164: '+919900006603',
        phoneVerified: true,
        displayName: 'Race Host',
        dateOfBirth: new Date('1996-05-05'),
        gender: 'Man',
        accountStatus: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      },
      {
        phoneE164: '+919900006604',
        phoneVerified: true,
        displayName: 'Race Guest',
        dateOfBirth: new Date('1997-05-05'),
        gender: 'Women',
        accountStatus: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      },
    ]);
    const hostId = u1._id.toString();
    const guestId = u2._id.toString();
    const { match } = await matchesRepository.createOrGetMatchWithStatus(hostId, guestId);
    const inv = await gamesService.createInvitation(hostId, {
      gameId: 'G65',
      matchId: match.id,
      idempotencyKey: 'duel-race-inv-1',
    });
    const acc = await gamesService.respondInvitation(inv.invitation.id, guestId, 'ACCEPT');
    const sessionId = acc.session.id;

    await gamesService.joinGameSession(sessionId, hostId);
    await gamesService.joinGameSession(sessionId, guestId);
    await gamesService.setReady(sessionId, hostId, true);
    const started = await gamesService.setReady(sessionId, guestId, true);
    cancelDuelTimers(sessionId);

    const roundId = started.session.publicState.duel.roundId;
    const nowMs = Date.now() - 250;
    await GameSessionModel.updateOne(
      { _id: sessionId },
      {
        $set: {
          'stateData.publicState.duel.phase': 'GO',
          'stateData.publicState.duel.cueIssuedAt': new Date(nowMs).toISOString(),
          'stateData.publicState.duel.cueIssuedAtMs': nowMs,
        },
      }
    );

    // 1. Simultaneous cue acks MUST preserve BOTH players' acknowledgements
    await Promise.all([
      gamesService.makeMove(sessionId, hostId, {
        actionId: randomUUID(),
        expectedSeq: 0,
        moveType: 'DUEL_CUE_ACK',
        moveData: { roundId },
      }),
      gamesService.makeMove(sessionId, guestId, {
        actionId: randomUUID(),
        expectedSeq: 0,
        moveType: 'DUEL_CUE_ACK',
        moveData: { roundId },
      }),
    ]);
    const afterAcks = await gamesService.getSessionStatus(sessionId, hostId);
    assert.ok(afterAcks.publicState.duel.cueAcks[hostId]);
    assert.ok(afterAcks.publicState.duel.cueAcks[guestId]);

    // 2. Simultaneous taps MUST preserve BOTH taps and resolve the round once
    await Promise.all([
      gamesService.makeMove(sessionId, hostId, {
        actionId: randomUUID(),
        expectedSeq: afterAcks.session.seq,
        moveType: 'DUEL_TAP',
        moveData: { roundId },
      }),
      gamesService.makeMove(sessionId, guestId, {
        actionId: randomUUID(),
        expectedSeq: afterAcks.session.seq,
        moveType: 'DUEL_TAP',
        moveData: { roundId },
      }),
    ]);
    const afterTaps = await gamesService.getSessionStatus(sessionId, hostId);
    assert.equal(afterTaps.publicState.duel.phase, 'ROUND_RESULT');
    assert.ok(afterTaps.publicState.duel.taps[hostId]);
    assert.ok(afterTaps.publicState.duel.taps[guestId]);
    assert.equal(hasPendingDuelNextRoundTimer(sessionId), true);

    // 3. Delayed DUEL_INTERRUPTED during ROUND_RESULT MUST NOT cancel the next-round timer
    const staleInt = await gamesService.makeMove(sessionId, hostId, {
      actionId: randomUUID(),
      expectedSeq: afterTaps.session.seq,
      moveType: 'DUEL_INTERRUPTED',
      moveData: { roundId },
    });
    assert.equal(staleInt.ignoredStale, true);
    assert.equal(hasPendingDuelNextRoundTimer(sessionId), true);

    // 4. Server restart recovery reschedules missing timers
    cancelDuelTimers(sessionId);
    assert.equal(hasPendingDuelNextRoundTimer(sessionId), false);
    const recoveredCount = await recoverActiveDuelTimers();
    assert.ok(recoveredCount >= 1);
    assert.equal(hasPendingDuelNextRoundTimer(sessionId), true);

    // 5. Timer conditional write with stale expectedPhase/expectedSeq MUST NOT overwrite newer state
    const { gamesRepository } = await import(
      '../src/modules/games/games.repository.js'
    );
    const staleTimerWrite = await gamesRepository.applyDuelStateAtomic(sessionId, {
      expectedRoundId: roundId,
      expectedStatus: 'ACTIVE',
      expectedPhase: 'WAITING_GO',
      expectedSeq: 0,
      nextDuel: { ...afterTaps.publicState.duel, phase: 'GO' },
    });
    assert.equal(staleTimerWrite, null);

    // 6. Rematch setReady MUST schedule GO using the rematch's authoritative persisted roundId
    //    AND generate a FRESH random delay >= 1800ms AFTER both players become ready (even if ready is delayed)
    const { MAX_DUEL_TIMER_RETRIES, hasPendingDuelGoTimer } = await import(
      '../src/modules/games/duel/duel.worker.js'
    );
    assert.equal(MAX_DUEL_TIMER_RETRIES, 3);
    cancelDuelTimers(sessionId);
    await GameSessionModel.updateOne(
      { _id: sessionId },
      { $set: { status: 'COMPLETED', winnerId: hostId } }
    );
    await gamesService.rematchGameSession(sessionId, hostId, true);
    const rmCreated = await gamesService.rematchGameSession(sessionId, guestId, true);
    const rematchId = rmCreated.newSession.id;
    const expectedRematchRoundId = rmCreated.newSession.publicState.duel.roundId;

    // Simulate stale scheduledGoAtMs from before second player confirmed readiness
    await GameSessionModel.updateOne(
      { _id: rematchId },
      { $set: { 'stateData.privateDuel.scheduledGoAtMs': Date.now() - 5000 } }
    );
    await gamesService.joinGameSession(rematchId, hostId);
    await gamesService.joinGameSession(rematchId, guestId);
    await gamesService.setReady(rematchId, hostId, true);
    const beforeBothReadyMs = Date.now();
    const rematchStarted = await gamesService.setReady(rematchId, guestId, true);
    assert.equal(rematchStarted.session.publicState.duel.roundId, expectedRematchRoundId);
    assert.equal(hasPendingDuelGoTimer(rematchId), true);

    const persistedAfterReady = await GameSessionModel.findById(rematchId).lean();
    const scheduledAfterReady = Number(
      (persistedAfterReady?.stateData as Record<string, any> | undefined)?.privateDuel
        ?.scheduledGoAtMs ?? 0
    );
    const actualDelayMs = scheduledAfterReady - beforeBothReadyMs;
    assert.ok(
      actualDelayMs >= 1750 && actualDelayMs <= 5000,
      `expected fresh GO delay in [1800, 4800]ms after both ready, got ${actualDelayMs}ms`
    );

    // 7. Retry exhaustion: failing getSession stops scheduling after MAX_DUEL_TIMER_RETRIES + 1 attempts
    const origGetSession = gamesRepository.getSession.bind(gamesRepository);
    let getSessionCalls = 0;
    gamesRepository.getSession = async () => {
      getSessionCalls++;
      throw new Error('SIMULATED_TRANSIENT_DB_FAILURE');
    };
    const { scheduleDuelGo } = await import(
      '../src/modules/games/duel/duel.worker.js'
    );
    try {
      scheduleDuelGo(rematchId, expectedRematchRoundId, Date.now() + 20, MAX_DUEL_TIMER_RETRIES);
      await new Promise((resolve) => setTimeout(resolve, 250));
    } finally {
      gamesRepository.getSession = origGetSession;
    }
    assert.equal(getSessionCalls, 1);
    assert.equal(
      hasPendingDuelGoTimer(rematchId),
      false,
      'after retry exhaustion, timer must NOT continuously reschedule itself'
    );

    // Recovery: rescheduling with healthy DB transitions rematch to GO cleanly
    await GameSessionModel.updateOne(
      { _id: rematchId },
      { $set: { 'stateData.privateDuel.scheduledGoAtMs': Date.now() + 60 } }
    );
    scheduleDuelGo(rematchId, expectedRematchRoundId, Date.now() + 60);
    await new Promise((resolve) => setTimeout(resolve, 220));
    const rematchAfterGo = await gamesService.getSessionStatus(rematchId, hostId);
    assert.equal(rematchAfterGo.publicState.duel.phase, 'GO');
    assert.equal(rematchAfterGo.publicState.duel.roundId, expectedRematchRoundId);
    cancelDuelTimers(rematchId);
  });
});
