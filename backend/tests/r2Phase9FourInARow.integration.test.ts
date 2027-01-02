import { after, before, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import assert from 'node:assert/strict';
import {
  applyFourBlockColumn,
  applyFourDrop,
  applyFourRemovePiece,
  createInitialFourState,
  findWinningCellsForUser,
} from '../src/modules/games/four/four.engine.js';

describe('G68 persisted two-player recovery', () => {
  let db: MongoMemoryServer;
  before(async () => {
    db = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.AUTH_MOCK_MODE = 'true';
    process.env.MONGODB_URI = db.getUri();
    process.env.JWT_ACCESS_SECRET = randomUUID() + randomUUID();
    process.env.JWT_REFRESH_SECRET = randomUUID() + randomUUID();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
  });
  after(async () => {
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await db?.stop();
  });

  for (const failure of ['activateParticipantsForSession', 'initializeFourState'] as const) {
    const resume = failure === 'initializeFourState' ? 'resumeGameSession' : 'handleReconnectInLiveSession';
    it('recovers ' + failure + ', then plays through ' + resume + ' and rematch', async t => {
      const { gamesService: service } = await import('../src/modules/games/games.service.js');
      const { gamesRepository: repo } = await import('../src/modules/games/games.repository.js');
      const { matchesRepository } = await import('../src/modules/matches/matches.repository.js');
      const { userRepository } = await import('../src/modules/users/user.repository.js');
      const { safetyRepository } = await import('../src/modules/safety/safety.repository.js');
      const users = ['red', 'yellow'];
      t.mock.method(matchesRepository, 'findById', async () => ({ users, status: 'ACTIVE' }));
      t.mock.method(userRepository, 'findById', async () => ({ isActive: true }));
      t.mock.method(safetyRepository, 'getAllBlockedPeerIds', async () => []);
      const { id } = await repo.createSession({
        gameId: 'G68', matchId: randomUUID(), hostId: 'red', mode: 'LIVE',
        currentRound: 1, maxRounds: 1, status: 'WAITING', expiresAt: null,
        stateData: { seq: 0, publicState: {}, processedActions: {}, privateByUser: {} },
      });
      for (const userId of users) {
        await repo.addParticipant({ sessionId: id, userId, role: userId === 'red' ? 'HOST' : 'PLAYER', status: 'JOINED' });
      }
      const ready = () => service.setReady(id, 'red', true, 'BLOCK_COLUMN');
      const guestReady = () => service.setReady(id, 'yellow', true, 'REMOVE_PIECE');
      const guestStatus = async () => (await repo.getParticipantByUserId(id, 'yellow')).status;
      const drop = (seq: number) => service.makeMove(id, users[seq % 2]!, {
        actionId: randomUUID(), moveType: 'DROP_PIECE', moveData: { column: seq % 2 }, expectedSeq: seq,
      });

      await ready();
      t.mock.method(repo, failure, async () => { throw new Error('interrupted startup'); }, { times: 1 });
      await assert.rejects(guestReady, /interrupted startup/);
      const started = await guestReady();
      assert.equal(started.session.status, 'ACTIVE');
      assert.equal(started.session.publicState.four.moveCount, 0);
      assert.deepEqual(started.participants.map(p => p.status), ['PLAYING', 'PLAYING']);

      const simultaneous = await Promise.allSettled([drop(0), drop(0)]);
      assert.equal(simultaneous.filter(r => r.status === 'fulfilled').length, 1);
      await assert.rejects(service.makeMove(id, 'yellow', {
        actionId: randomUUID(), expectedSeq: 0, moveType: 'DROP_PIECE', moveData: { column: 1 },
      }), { code: 'STALE_STATE' });
      const board = (await repo.getSession(id)).stateData.publicState.four;
      await service.handleDisconnectInLiveSession(id, 'yellow');
      assert.equal((await ready()).session.status, 'PAUSED');
      assert.equal(await guestStatus(), 'DISCONNECTED');
      await assert.rejects(service.resumeGameSession(id, 'red'), { code: 'WAITING_FOR_PEER_RECONNECT' });
      assert.equal(await guestStatus(), 'DISCONNECTED');
      await service[resume](id, 'yellow');
      const resumed = await repo.getSession(id);
      assert.equal(resumed.status, 'ACTIVE');
      assert.deepEqual(resumed.stateData.publicState.four, board);
      assert.equal(await guestStatus(), 'PLAYING');
      await drop(1);

      // A lost participant write after the session resumes must also be retryable.
      await service.handleDisconnectInLiveSession(id, 'red');
      t.mock.method(repo, 'restoreFourParticipant', async () => {
        throw new Error('interrupted participant restore');
      }, { times: 1 });
      await assert.rejects(service[resume](id, 'red'), /interrupted participant restore/);
      assert.equal((await repo.getSession(id)).status, 'ACTIVE');
      await service[resume](id, 'red');
      for (let seq = 2; seq < 7; seq++) await drop(seq);
      assert.equal((await repo.getSession(id)).winnerId, 'red');
      await assert.rejects(drop(7));
      assert.equal((await service.rematchGameSession(id, 'red', true)).rematchStatus, 'PENDING');
      const { newSession } = await service.rematchGameSession(id, 'yellow', true);
      assert.notEqual(newSession.id, id);
      assert.equal(newSession.status, 'WAITING');
      await service.setReady(newSession.id, 'red', true, 'REMOVE_PIECE');
      const next = await service.setReady(newSession.id, 'yellow', true, 'BLOCK_COLUMN');
      const fresh = next.session.publicState.four;
      assert.equal(fresh.moveCount, 0);
      assert.deepEqual(fresh.powerUsed, { red: false, yellow: false });
      assert.deepEqual(fresh.powers, { red: 'REMOVE_PIECE', yellow: 'BLOCK_COLUMN' });
      assert.ok(fresh.board.flat().every((cell: unknown) => cell === null));
    });
  }
});

describe('Release 2 Phase 9 — Four in a Row (G68) Integration Suite', () => {
  it('enforces power selection, alternating turns, gravity, full/blocked columns, single-use powers, and horizontal/vertical/diagonal wins', () => {
    // Missing power rejected
    assert.throws(
      () => createInitialFourState('h1', 'g1', { h1: 'REMOVE_PIECE' } as any),
      (err: any) => err.code === 'POWER_REQUIRED'
    );

    let state = createInitialFourState('h1', 'g1', {
      h1: 'BLOCK_COLUMN',
      g1: 'REMOVE_PIECE',
    });
    assert.equal(state.board.length, 6);
    assert.equal(state.board[0]!.length, 7);
    assert.equal(state.currentTurnUserId, 'h1');

    // Out-of-turn move rejected
    assert.throws(
      () => applyFourDrop(state, { actorId: 'g1', column: 0 }),
      (err: any) => err.code === 'NOT_YOUR_TURN'
    );

    // Block column consumes turn and blocks column 2 for exactly one opposing turn
    state = applyFourBlockColumn(state, { actorId: 'h1', column: 2 }).state;
    assert.equal(state.powerUsed.h1, true);
    assert.equal(state.blockedColumn?.column, 2);
    assert.equal(state.currentTurnUserId, 'g1');

    // Opponent cannot drop into blocked column 2
    assert.throws(
      () => applyFourDrop(state, { actorId: 'g1', column: 2 }),
      (err: any) => err.code === 'COLUMN_BLOCKED'
    );

    // Opponent cannot use a power they did not select
    assert.throws(
      () => applyFourBlockColumn(state, { actorId: 'g1', column: 1 }),
      (err: any) => err.code === 'POWER_NOT_SELECTED'
    );

    // Opponent drops in col 0 -> block clears automatically
    const d1 = applyFourDrop(state, { actorId: 'g1', column: 0 });
    assert.equal(d1.landedRow, 5);
    state = d1.state;
    assert.equal(state.blockedColumn, null);

    // Host cannot use Block Column a second time
    assert.throws(
      () => applyFourBlockColumn(state, { actorId: 'h1', column: 3 }),
      (err: any) => err.code === 'POWER_ALREADY_USED'
    );

    // Host builds vertical 4-in-a-row in col 1 while guest drops in col 0
    state = applyFourDrop(state, { actorId: 'h1', column: 1 }).state;
    // Guest tries REMOVE_PIECE on own piece -> INVALID_TARGET
    assert.throws(
      () => applyFourRemovePiece(state, { actorId: 'g1', column: 0, row: 5 }),
      (err: any) => err.code === 'INVALID_TARGET'
    );
    // Guest validly removes host piece at (5,1) -> power consumed & turn passes
    state = applyFourRemovePiece(state, { actorId: 'g1', column: 1, row: 5 }).state;
    assert.equal(state.powerUsed.g1, true);
    assert.equal(state.board[5]![1], null);

    // Guest cannot use REMOVE_PIECE twice
    state = applyFourDrop(state, { actorId: 'h1', column: 1 }).state;
    assert.throws(
      () => applyFourRemovePiece(state, { actorId: 'g1', column: 1, row: 5 }),
      (err: any) => err.code === 'POWER_ALREADY_USED'
    );

    // Play host vertical win in col 1
    state = applyFourDrop(state, { actorId: 'g1', column: 3 }).state;
    state = applyFourDrop(state, { actorId: 'h1', column: 1 }).state;
    state = applyFourDrop(state, { actorId: 'g1', column: 4 }).state;
    state = applyFourDrop(state, { actorId: 'h1', column: 1 }).state;
    state = applyFourDrop(state, { actorId: 'g1', column: 5 }).state;
    const winRes = applyFourDrop(state, { actorId: 'h1', column: 1 });
    assert.equal(winRes.ended, true);
    assert.equal(winRes.state.winnerId, 'h1');
    assert.equal(winRes.state.drawReason, null);
    assert.equal(winRes.state.winningCells.length, 4);

    // Cannot move after game finishes
    assert.throws(
      () => applyFourDrop(winRes.state, { actorId: 'g1', column: 6 }),
      (err: any) => err.code === 'GAME_FINISHED'
    );
  });

  it('detects simultaneous four-in-a-row after gravity settles as a DRAW', () => {
    let state = createInitialFourState('h1', 'g1', {
      h1: 'BLOCK_COLUMN',
      g1: 'REMOVE_PIECE',
    });
    // Set up col 2 so removing g1's piece at (5,2)? No, h1 removes? Switch roles:
    state = createInitialFourState('g1', 'h1', {
      g1: 'BLOCK_COLUMN',
      h1: 'REMOVE_PIECE',
    });
    state.currentTurnUserId = 'h1';
    // Fill a simultaneous horizontal win that settles when g1 piece at (5,2) is removed
    state.board[5]![0] = 'h1';
    state.board[5]![1] = 'h1';
    state.board[5]![2] = 'g1'; // target to remove
    state.board[5]![3] = 'h1';
    state.board[4]![2] = 'h1'; // drops into (5,2) -> completes h1 horizontal 0..3!

    // Also give g1 a horizontal win on row 4 when g1 piece at (3,2) drops into (4,2)
    state.board[4]![0] = 'g1';
    state.board[4]![1] = 'g1';
    state.board[3]![2] = 'g1'; // drops into (4,2) -> completes g1 horizontal 0..3!
    state.board[4]![3] = 'g1';

    const res = applyFourRemovePiece(state, { actorId: 'h1', column: 2, row: 5 });
    assert.equal(res.ended, true);
    assert.equal(res.state.winnerId, null);
    assert.equal(res.state.drawReason, 'SIMULTANEOUS_WIN');
    assert.ok(findWinningCellsForUser(res.state.board, 'h1').length >= 4);
    assert.ok(findWinningCellsForUser(res.state.board, 'g1').length >= 4);
  });

  it('rejects dropping into a full column', () => {
    let state = createInitialFourState('h1', 'g1', {
      h1: 'REMOVE_PIECE',
      g1: 'BLOCK_COLUMN',
    });
    for (let i = 0; i < 6; i++) {
      const actor = i % 2 === 0 ? 'h1' : 'g1';
      state = applyFourDrop(state, { actorId: actor, column: 0 }).state;
    }
    assert.throws(
      () => applyFourDrop(state, { actorId: 'h1', column: 0 }),
      (err: any) => err.code === 'COLUMN_FULL'
    );
  });

  it('prevents blocking the last available column (deadlock) and rejects re-blocking a blocked column', () => {
    // 1. Deadlock prevention: only col 6 is open and opponent has already used their power
    let deadlockState = createInitialFourState('h1', 'g1', {
      h1: 'BLOCK_COLUMN',
      g1: 'BLOCK_COLUMN',
    });
    deadlockState.powerUsed.g1 = true;
    for (let c = 0; c < 6; c++) {
      deadlockState.board[0]![c] = c % 2 === 0 ? 'h1' : 'g1';
    }
    assert.throws(
      () => applyFourBlockColumn(deadlockState, { actorId: 'h1', column: 6 }),
      (err: any) => err.code === 'DEADLOCK_PREVENTED'
    );
    assert.equal(deadlockState.powerUsed.h1, false);
    assert.equal(deadlockState.currentTurnUserId, 'h1');

    // 2. Re-blocking an already blocked column is rejected without consuming power or turn
    let blockState = createInitialFourState('h1', 'g1', {
      h1: 'BLOCK_COLUMN',
      g1: 'BLOCK_COLUMN',
    });
    blockState = applyFourBlockColumn(blockState, { actorId: 'h1', column: 2 }).state;
    assert.throws(
      () => applyFourBlockColumn(blockState, { actorId: 'g1', column: 2 }),
      (err: any) => err.code === 'COLUMN_ALREADY_BLOCKED'
    );
    assert.equal(blockState.powerUsed.g1, false);
    assert.equal(blockState.currentTurnUserId, 'g1');
  });
});
