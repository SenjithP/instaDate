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

describe('Release 2 Phase 5 — Co-op Tower Stack (G64) Integration Suite', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase5_tower_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
    const { seedR2Catalog } = await import('../src/scripts/seedR2Catalog.js');
    await seedR2Catalog();
  });

  after(async () => {
    const { stopAllTowerLoops } = await import(
      '../src/modules/games/tower/tower.worker.js'
    );
    stopAllTowerLoops();
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await mongod.stop();
  });

  it('handles deterministic movement, boundary bounce, perfect snap, partial overlap, tiny width, edge-only contact, and miss', async () => {
    const {
      createInitialTowerState,
      stepTowerMovement,
      resolveTowerDrop,
    } = await import('../src/modules/games/tower/tower.engine.js');

    let state = createInitialTowerState('h1', 'g1', { previousBest: 1 });
    assert.equal(state.height, 0);
    assert.equal(state.activePlayerId, 'h1');
    assert.equal(state.blocks.length, 1);

    // Direction bounce at right boundary
    state.movingBlock.x = 1 - state.movingBlock.width - 0.005;
    state.movingBlock.direction = 1;
    const bounced = stepTowerMovement(state, { stepMs: 60 });
    assert.equal(bounced.moved, true);
    assert.equal(bounced.state.movingBlock.direction, -1);

    // Perfect snap alignment
    const base = state.blocks[0]!;
    state.movingBlock.x = base.x + 0.005;
    const perf = resolveTowerDrop(state, {
      actorId: 'h1',
      actionId: 'a-1',
      blockId: state.movingBlock.id,
      expectedTurnVersion: state.turnVersion,
    });
    assert.equal(perf.perfect, true);
    assert.equal(perf.missed, false);
    assert.equal(perf.overhang, null);
    assert.equal(perf.state.height, 1);
    assert.equal(perf.state.activePlayerId, 'g1');
    assert.equal(perf.state.turnVersion, 1);

    // Partial overlap trims block and records overhang
    const nextState = perf.state;
    const top1 = nextState.blocks[nextState.blocks.length - 1]!;
    nextState.movingBlock.x = top1.x + 0.1;
    const partial = resolveTowerDrop(nextState, {
      actorId: 'g1',
      actionId: 'a-2',
      blockId: nextState.movingBlock.id,
      expectedTurnVersion: nextState.turnVersion,
    });
    assert.equal(partial.missed, false);
    assert.equal(partial.perfect, false);
    assert.ok(partial.overhang && partial.overhang.side === 'RIGHT');
    assert.ok(Math.abs(partial.overlapWidth - (top1.width - 0.1)) < 1e-5);
    assert.equal(partial.state.height, 2);
    assert.equal(partial.state.isNewRecord, true);
    assert.equal(partial.state.activePlayerId, 'h1');

    // Tiny remaining width stays playable
    const tinyState = partial.state;
    const top2 = tinyState.blocks[tinyState.blocks.length - 1]!;
    tinyState.movingBlock.x = top2.x + top2.width - 0.01;
    const tiny = resolveTowerDrop(tinyState, {
      actorId: 'h1',
      actionId: 'a-3',
      blockId: tinyState.movingBlock.id,
      expectedTurnVersion: tinyState.turnVersion,
    });
    assert.equal(tiny.missed, false);
    assert.ok(Math.abs(tiny.overlapWidth - 0.01) < 1e-5);

    // Edge-only contact (overlap === 0) ends the run
    const edgeState = tiny.state;
    const top3 = edgeState.blocks[edgeState.blocks.length - 1]!;
    edgeState.movingBlock.x = top3.x + top3.width;
    const edgeMiss = resolveTowerDrop(edgeState, {
      actorId: 'g1',
      actionId: 'a-4',
      blockId: edgeState.movingBlock.id,
      expectedTurnVersion: edgeState.turnVersion,
    });
    assert.equal(edgeMiss.missed, true);
    assert.equal(edgeMiss.matchEnded, true);
    assert.equal(edgeMiss.state.phase, 'FINISHED');
    assert.equal(edgeMiss.state.endReason, 'MISS');
    assert.equal(edgeMiss.state.height, 3);
  });

  it('enforces authorization, turn ownership, duplicate safety, pause/disconnect recovery, personal best, and rematch reset', async () => {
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

    const [u1, u2] = await UserModel.create([
      {
        phoneE164: '+919900005501',
        phoneVerified: true,
        displayName: 'Tower Host',
        dateOfBirth: new Date('1996-03-03'),
        gender: 'Man',
        accountStatus: 'ACTIVE',
        verificationStatus: 'VERIFIED',
      },
      {
        phoneE164: '+919900005502',
        phoneVerified: true,
        displayName: 'Tower Guest',
        dateOfBirth: new Date('1997-03-03'),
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

    // 1. Invite & accept G64
    const inv = await gamesService.createInvitation(hostId, {
      gameId: 'G64',
      matchId: match.id,
      idempotencyKey: 'tower-int-inv-1',
    });
    const accepted = await gamesService.respondInvitation(
      inv.invitation.id,
      guestId,
      'ACCEPT'
    );
    const sessionId = accepted.session.id;
    assert.equal(accepted.session.maxRounds, 1);

    await gamesService.joinGameSession(sessionId, hostId);
    await gamesService.joinGameSession(sessionId, guestId);
    await gamesService.setReady(sessionId, hostId, true);
    const start = await gamesService.setReady(sessionId, guestId, true);
    assert.equal(start.session.status, 'ACTIVE');
    assert.equal(start.session.publicState.tower.height, 0);
    assert.equal(start.session.publicState.tower.activePlayerId, hostId);

    // 2. Reject unauthorized fields, wrong turn, and bad move type
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'TOWER_DROP',
          moveData: { height: 99 },
        }),
      (err: any) => err.code === 'SERVER_AUTHORITATIVE_ONLY'
    );
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, guestId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'TOWER_DROP',
          moveData: { blockId: 'blk-any', turnVersion: 0 },
        }),
      (err: any) => err.code === 'NOT_YOUR_TURN'
    );
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: randomUUID(),
          expectedSeq: 0,
          moveType: 'TOWER_DROP',
          moveData: {},
        }),
      (err: any) => err.code === 'INVALID_TOWER_DROP'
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

    // 3. Pause freezes movement; resume restores PLAYING
    const paused = await gamesService.pauseGameSession(sessionId, hostId);
    assert.equal(paused.session.status, 'PAUSED');
    assert.equal(paused.session.publicState.tower.phase, 'PAUSED');
    const resumed = await gamesService.resumeGameSession(sessionId, hostId);
    assert.equal(resumed.session.status, 'ACTIVE');
    assert.equal(resumed.session.publicState.tower.phase, 'PLAYING');

    // 4. Stop background worker briefly to position the moving block deterministically
    const { isTowerLoopRunning, stopTowerLoop } = await import(
      '../src/modules/games/tower/tower.worker.js'
    );
    const { gamesRepository } = await import(
      '../src/modules/games/games.repository.js'
    );
    stopTowerLoop(sessionId);
    await GameSessionModel.updateOne(
      { _id: sessionId },
      { $set: { 'stateData.publicState.tower.movingBlock.x': 0.22 } }
    );
    const snap1 = await gamesService.getSessionStatus(sessionId, hostId);
    const dropActionId = randomUUID();
    const drop1 = await gamesService.makeMove(sessionId, hostId, {
      actionId: dropActionId,
      expectedSeq: snap1.session.seq,
      moveType: 'TOWER_DROP',
      moveData: {
        blockId: snap1.publicState.tower.movingBlock.id,
        turnVersion: snap1.publicState.tower.turnVersion,
      },
    });
    assert.equal(drop1.session.publicState.tower.height, 1);
    assert.equal(drop1.session.publicState.tower.activePlayerId, guestId);

    // Duplicate actionId replay must fail cleanly as NOT_YOUR_TURN (never double-count)
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, hostId, {
          actionId: dropActionId,
          expectedSeq: snap1.session.seq,
          moveType: 'TOWER_DROP',
          moveData: {
            blockId: snap1.publicState.tower.movingBlock.id,
            turnVersion: snap1.publicState.tower.turnVersion,
          },
        }),
      (err: any) => err.code === 'NOT_YOUR_TURN'
    );

    // 5. TC-R2-BND-010: Disconnect mid-drop pauses, joinGameSession rejoin restarts worker loop & moves block
    const discPaused = await gamesService.handleDisconnectInLiveSession(
      sessionId,
      guestId
    );
    assert.equal(discPaused?.status, 'PAUSED');
    assert.equal(discPaused?.publicState?.tower?.phase, 'PAUSED');
    assert.equal(isTowerLoopRunning(sessionId), false);

    const beforeRejoinX = discPaused.publicState.tower.movingBlock.x;
    const rejoined = await gamesService.joinGameSession(sessionId, guestId);
    assert.equal(rejoined.session.status, 'ACTIVE');
    assert.equal(rejoined.session.publicState.tower.phase, 'PLAYING');
    assert.equal(rejoined.session.publicState.tower.height, 1);
    assert.equal(rejoined.session.publicState.tower.activePlayerId, guestId);
    assert.equal(isTowerLoopRunning(sessionId), true);

    await new Promise((resolve) => setTimeout(resolve, 260));
    const afterRejoin = await gamesService.getSessionStatus(sessionId, guestId);
    assert.notEqual(
      afterRejoin.publicState.tower.movingBlock.x,
      beforeRejoinX,
      'expected moving block to advance automatically after joinGameSession rejoin'
    );

    // Stop worker so miss placement coordinate stays deterministic (no race with 80ms tick)
    stopTowerLoop(sessionId);
    // Verify a stale final miss drop does NOT write personal best before completion
    await GameSessionModel.updateOne(
      { _id: sessionId },
      {
        $set: {
          'stateData.publicState.tower.movingBlock.x': 0.99,
          'stateData.publicState.tower.movingBlock.direction': 1,
        },
      }
    );
    const snap2 = await gamesService.getSessionStatus(sessionId, guestId);
    await assert.rejects(
      () =>
        gamesService.makeMove(sessionId, guestId, {
          actionId: randomUUID(),
          expectedSeq: snap2.session.seq,
          moveType: 'TOWER_DROP',
          moveData: {
            blockId: snap2.publicState.tower.movingBlock.id,
            turnVersion: 999,
          },
        }),
      (err: any) => err.code === 'STALE_STATE'
    );
    const bestBeforeComplete = await gamesRepository.getTowerBest(match.id);
    assert.equal(bestBeforeComplete.bestHeight, 0);

    // 6. Valid miss by guest ends run cooperatively and records personal best = 1
    await GameSessionModel.updateOne(
      { _id: sessionId },
      {
        $set: {
          'stateData.publicState.tower.movingBlock.x': 0.99,
          'stateData.publicState.tower.movingBlock.direction': 1,
        },
      }
    );
    const snap3 = await gamesService.getSessionStatus(sessionId, guestId);
    const missDrop = await gamesService.makeMove(sessionId, guestId, {
      actionId: randomUUID(),
      expectedSeq: snap3.session.seq,
      moveType: 'TOWER_DROP',
      moveData: {
        blockId: snap3.publicState.tower.movingBlock.id,
        turnVersion: snap3.publicState.tower.turnVersion,
      },
    });
    assert.equal(missDrop.session.status, 'COMPLETED');
    assert.equal(missDrop.session.winnerId, null);
    assert.equal(missDrop.session.finalSummary.height, 1);
    assert.equal(missDrop.session.finalSummary.bestHeight, 1);
    assert.equal(missDrop.session.finalSummary.isNewRecord, true);
    assert.equal(missDrop.session.finalSummary.bestSynced, true);

    // Simulate unfinished post-completion best sync (both missing record & already-inserted same-session record)
    const { TowerBestModel } = await import(
      '../src/modules/games/tower/towerBest.model.js'
    );
    await TowerBestModel.deleteOne({ matchId: match.id });
    await GameSessionModel.updateOne(
      { _id: sessionId },
      { $set: { 'finalSummary.bestSynced': false } }
    );
    const repaired = await gamesService.getSessionStatus(sessionId, hostId);
    assert.equal(repaired.session.finalSummary.bestSynced, true);
    assert.equal(repaired.session.finalSummary.isNewRecord, true);
    assert.equal((await gamesRepository.getTowerBest(match.id)).bestHeight, 1);

    // Retry when TowerBestModel already holds the record for THIS session -> must preserve isNewRecord = true
    await GameSessionModel.updateOne(
      { _id: sessionId },
      { $set: { 'finalSummary.bestSynced': false } }
    );
    const repairedAgain = await gamesService.getSessionStatus(sessionId, hostId);
    assert.equal(repairedAgain.session.finalSummary.bestSynced, true);
    assert.equal(
      repairedAgain.session.finalSummary.isNewRecord,
      true,
      'recovery for the same record-setting session must preserve isNewRecord = true'
    );

    // 7. Rematch preserves previousBest = 1 even if best-record DB write fails temporarily
    await TowerBestModel.deleteOne({ matchId: match.id });
    await GameSessionModel.updateOne(
      { _id: sessionId },
      { $set: { 'finalSummary.bestSynced': false } }
    );
    const origRecordBest = gamesRepository.recordTowerBestIfHigher.bind(gamesRepository);
    gamesRepository.recordTowerBestIfHigher = async () => {
      throw new Error('SIMULATED_BEST_WRITE_FAILURE');
    };
    let rm1: any;
    let rm2: any;
    try {
      rm1 = await gamesService.rematchGameSession(sessionId, hostId, true);
      assert.equal(rm1.rematchStatus, 'PENDING');
      rm2 = await gamesService.rematchGameSession(sessionId, guestId, true);
    } finally {
      gamesRepository.recordTowerBestIfHigher = origRecordBest;
    }
    assert.equal(rm2.rematchStatus, 'CREATED');
    assert.equal(rm2.newSession.publicState.tower.height, 0);
    assert.equal(
      rm2.newSession.publicState.tower.previousBest,
      1,
      'rematch must preserve confirmed previousBest = 1 even when best DB write fails'
    );
    assert.equal(rm2.newSession.publicState.tower.phase, 'PLAYING');

    // Original completed session retains bestSynced = false until next recovery succeeds
    const stillPending = await GameSessionModel.findById(sessionId).lean();
    assert.equal((stillPending?.finalSummary as any)?.bestSynced, false);

    // Regression: tied score (1 == previousBest 1) MUST NEVER report isNewRecord = true even when DB record wasn't persisted yet
    const tiedRes = await gamesRepository.recordTowerBestIfHigher(
      match.id,
      1,
      rm2.newSession.id,
      [hostId, guestId],
      { confirmedPreviousBest: 1 }
    );
    assert.equal(tiedRes.bestHeight, 1);
    assert.equal(
      tiedRes.isNewRecord,
      false,
      'tied score against confirmedPreviousBest must never set isNewRecord = true'
    );

    const afterTie = await TowerBestModel.findOne({ matchId: match.id }).lean();
    assert.equal(afterTie?.bestHeight, 1);
    assert.equal(afterTie?.achievedBySessionId, sessionId);
    // Simulate a record already attributed to a later tie by the old code.
    await TowerBestModel.updateOne(
      { matchId: match.id },
      { $set: { achievedBySessionId: rm2.newSession.id } }
    );
    const recoveredAfterFailure = await gamesService.getSessionStatus(sessionId, hostId);
    assert.equal(recoveredAfterFailure.session.finalSummary.bestSynced, true);
    assert.equal(recoveredAfterFailure.session.finalSummary.isNewRecord, true);
    assert.deepEqual(await gamesRepository.getTowerBest(match.id), {
      bestHeight: 1, achievedBySessionId: sessionId,
    });

    // A lower run must rebuild a missing record without taking its ownership.
    await TowerBestModel.deleteOne({ matchId: match.id });
    const lower = await gamesRepository.recordTowerBestIfHigher(
      match.id, 0, rm2.newSession.id, [hostId, guestId], { confirmedPreviousBest: 1 }
    );
    assert.deepEqual(lower, { bestHeight: 1, isNewRecord: false });
    const afterLower = await TowerBestModel.findOne({ matchId: match.id }).lean();
    assert.equal(afterLower?.bestHeight, 1);
    assert.equal(afterLower?.achievedBySessionId, sessionId);

    // 8. Leaving while paused abandons session WITHOUT counting as a miss or altering best
    await gamesService.joinGameSession(rm2.newSession.id, hostId);
    await gamesService.joinGameSession(rm2.newSession.id, guestId);
    await gamesService.setReady(rm2.newSession.id, hostId, true);
    await gamesService.setReady(rm2.newSession.id, guestId, true);
    await gamesService.pauseGameSession(rm2.newSession.id, hostId);
    const abandoned = await gamesService.leaveGameSession(rm2.newSession.id, hostId);
    assert.equal(abandoned.session.status, 'ABANDONED');
    assert.equal(abandoned.session.publicState.tower.endReason, null);
    const bestAfterAbandon = await gamesRepository.getTowerBest(match.id);
    assert.equal(bestAfterAbandon.bestHeight, 1);
  });
});
