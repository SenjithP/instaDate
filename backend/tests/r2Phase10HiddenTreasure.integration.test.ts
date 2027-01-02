import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.AUTH_MOCK_MODE = 'true';
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ||
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ||
  'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

describe('Release 2 Phase 10 — Hidden Treasure Grid (G69) Integration Suite', () => {
  let mongod: MongoMemoryServer;
  let treasureEngine: typeof import('../src/modules/games/treasure/treasure.engine.js');
  let gamesRepository: typeof import('../src/modules/games/games.repository.js').gamesRepository;

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase10_treasure_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
    const { GameSessionModel } = await import('../src/modules/games/gameSession.model.js');
    await GameSessionModel.init();
    treasureEngine = await import('../src/modules/games/treasure/treasure.engine.js');
    gamesRepository = (await import('../src/modules/games/games.repository.js')).gamesRepository;
  });

  after(async () => {
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await mongod.stop();
  });

  it('enforces placement validation, immutable grid locks, privacy, alternating turns, repeated search rejection, and 3rd-cup victory', () => {
    const {
      applyTreasureSearch,
      buildTreasurePrivateByUser,
      createInitialTreasureState,
      lockTreasureGrid,
      validateCupPlacements,
    } = treasureEngine;

    // Invalid counts, duplicates, out-of-bounds rejected
    assert.throws(
      () => validateCupPlacements([{ row: 0, col: 0 }, { row: 1, col: 1 }]),
      (err: any) => err.code === 'INVALID_CUP_COUNT'
    );
    assert.throws(
      () =>
        validateCupPlacements([
          { row: 0, col: 0 },
          { row: 0, col: 0 },
          { row: 1, col: 1 },
        ]),
      (err: any) => err.code === 'DUPLICATE_CUP_CELL'
    );
    assert.throws(
      () =>
        validateCupPlacements([
          { row: 0, col: 0 },
          { row: 4, col: 0 },
          { row: 1, col: 1 },
        ]),
      (err: any) => err.code === 'INVALID_CELL'
    );

    const init = createInitialTreasureState('h1', 'g1', 1000);
    // Searching before both grids locked is rejected
    assert.throws(
      () => applyTreasureSearch(init.state, init.privateTreasure, { actorId: 'h1', row: 0, col: 0 }),
      (err: any) => err.code === 'GRIDS_NOT_LOCKED'
    );

    // Host locks 3 cups -> still HIDING, opponent sees lockedByUser only
    const hLock = lockTreasureGrid(init.state, init.privateTreasure, {
      actorId: 'h1',
      cups: [
        { row: 0, col: 0 },
        { row: 1, col: 1 },
        { row: 2, col: 2 },
      ],
    });
    assert.equal(hLock.state.phase, 'HIDING');
    assert.equal(hLock.state.lockedByUser.h1, true);
    assert.equal(hLock.startedSearching, false);

    // Cannot replace locked grid
    assert.throws(
      () =>
        lockTreasureGrid(hLock.state, hLock.privateTreasure, {
          actorId: 'h1',
          cups: [
            { row: 3, col: 0 },
            { row: 3, col: 1 },
            { row: 3, col: 2 },
          ],
        }),
      (err: any) => err.code === 'GRID_ALREADY_LOCKED'
    );

    // Private projection exposes ONLY each user's own cups
    const priv = buildTreasurePrivateByUser(hLock.privateTreasure, 'h1', 'g1');
    assert.equal((priv.h1?.myCups as any[]).length, 3);
    assert.equal((priv.g1?.myCups as any[]).length, 0);

    // Guest locks 3 cups -> SEARCHING starts with host turn & turn notification
    const gLock = lockTreasureGrid(hLock.state, hLock.privateTreasure, {
      actorId: 'g1',
      cups: [
        { row: 0, col: 1 },
        { row: 0, col: 2 },
        { row: 0, col: 3 },
      ],
    });
    assert.equal(gLock.state.phase, 'SEARCHING');
    assert.equal(gLock.startedSearching, true);
    assert.equal(gLock.notifyUserId, 'h1');

    // Out-of-turn search rejected
    assert.throws(
      () => applyTreasureSearch(gLock.state, gLock.privateTreasure, { actorId: 'g1', row: 0, col: 0 }),
      (err: any) => err.code === 'NOT_YOUR_TURN'
    );

    // Host hits cup 1 at (0,1)
    let res = applyTreasureSearch(gLock.state, gLock.privateTreasure, { actorId: 'h1', row: 0, col: 1 });
    assert.equal(res.hit, true);
    assert.equal(res.state.cupsFoundByUser.h1, 1);
    assert.equal(res.state.currentTurnUserId, 'g1');
    assert.equal(res.notifyUserId, 'g1');

    // Guest misses at (3,3)
    res = applyTreasureSearch(res.state, gLock.privateTreasure, { actorId: 'g1', row: 3, col: 3 });
    assert.equal(res.hit, false);
    assert.equal(res.state.currentTurnUserId, 'h1');

    // Repeated search rejected without losing turn or changing score
    assert.throws(
      () => applyTreasureSearch(res.state, gLock.privateTreasure, { actorId: 'h1', row: 0, col: 1 }),
      (err: any) => err.code === 'CELL_ALREADY_SEARCHED'
    );

    // Host hits cups 2 and 3 -> immediately wins!
    res = applyTreasureSearch(res.state, gLock.privateTreasure, { actorId: 'h1', row: 0, col: 2 });
    res = applyTreasureSearch(res.state, gLock.privateTreasure, { actorId: 'g1', row: 3, col: 2 });
    res = applyTreasureSearch(res.state, gLock.privateTreasure, { actorId: 'h1', row: 0, col: 3 });
    assert.equal(res.ended, true);
    assert.equal(res.state.phase, 'FINISHED');
    assert.equal(res.state.winnerId, 'h1');
    assert.equal(res.state.endReason, 'FOUND_ALL_CUPS');
    assert.equal(res.notifyUserId, null);

    // Post-win search rejected
    assert.throws(
      () => applyTreasureSearch(res.state, gLock.privateTreasure, { actorId: 'g1', row: 0, col: 0 }),
      (err: any) => err.code === 'GAME_FINISHED'
    );
  });

  async function searching(matchId: string) {
    const { GameSessionModel } = await import('../src/modules/games/gameSession.model.js');
    const treasure = {
      phase: 'SEARCHING', currentTurnUserId: 'h1', lastNotifiedTurnKey: 'turn-1',
    };
    return GameSessionModel.create({
      matchId, gameId: 'G69', hostId: 'h1', mode: 'ASYNC', status: 'ACTIVE',
      stateData: { publicState: { treasure } }, treasureSnapshot: treasure,
    });
  }

  for (const phase of ['FINISHED', 'EXPIRED'] as const) {
    it(`preserves ${phase} and emits no block event if the game ends after selection`, async (t) => {
      const { GameSessionModel } = await import('../src/modules/games/gameSession.model.js');
      const { gamesService } = await import('../src/modules/games/games.service.js');
      const { initSocketServer, closeSocketServer } = await import('../src/realtime/socket.js');
      const io = await initSocketServer(createServer());
      t.after(closeSocketServer);
      const events: string[] = [];
      t.mock.method(io.of('/').adapter, 'broadcast', (packet: { data: [string, { sessionId: string }] }) => {
        if (packet.data[0] === 'game:ended') events.push(packet.data[1].sessionId);
      });
      const match = 'race-' + phase;
      const session = await searching(match);
      const collection = GameSessionModel.collection;
      const write = collection.findOneAndUpdate.bind(collection);
      // Let a competing write win exactly between candidate selection and the conditional write.
      const competing = t.mock.method(collection, 'findOneAndUpdate', async (...args: Parameters<typeof write>) => {
        competing.mock.restore();
        if (phase === 'EXPIRED') {
          await GameSessionModel.updateOne({ _id: session._id }, { expiresAt: new Date(0) });
          await gamesRepository.abandonDueGraceAndInactiveSessions();
        } else {
          const result = { phase, endReason: 'FOUND_ALL_CUPS', winnerId: 'h1' };
          await GameSessionModel.updateOne({ _id: session._id }, { $set: {
            status: 'COMPLETED', winnerId: 'h1',
            'stateData.publicState.treasure': result, treasureSnapshot: result,
          } });
        }
        return write(...args);
      });
      await gamesService.handleMatchTerminated(match, 'USER_BLOCKED');
      const saved = await gamesRepository.getSession(session.id);
      assert.equal(saved.status, phase === 'EXPIRED' ? 'ABANDONED' : 'COMPLETED');
      assert.equal(saved.stateData.publicState.treasure.phase, phase);
      assert.equal(saved.treasureSnapshot.phase, phase);
      assert.deepEqual(events, []);

      // Positive control: competing block and unmatch may announce the same game only once.
      const next = await searching(match);
      await Promise.all([
        gamesService.handleMatchTerminated(match, 'USER_BLOCKED'),
        gamesService.handleMatchTerminated(match, 'MATCH_UNMATCHED'),
      ]);
      assert.deepEqual(events, [next.id]);
      const ended = await gamesRepository.getSession(next.id);
      for (const grid of [ended.stateData.publicState.treasure, ended.treasureSnapshot]) {
        assert.equal(grid.phase, 'ABANDONED');
        assert.equal(grid.currentTurnUserId, null);
        assert.equal(grid.lastNotifiedTurnKey, null);
      }
    });
  }

  it('repairs interrupted exit and block cleanup without announcing a second end', async () => {
    const { GameSessionModel } = await import('../src/modules/games/gameSession.model.js');
    for (const path of ['treasureSnapshot', 'stateData.publicState.treasure']) {
      for (const action of ['exit', 'block']) {
        const match = action + '-' + path;
        const session = await searching(match);
        await GameSessionModel.updateOne({ _id: session._id }, { $set: {
          status: 'ABANDONED', [path]: { phase: 'ABANDONED', currentTurnUserId: null, lastNotifiedTurnKey: null },
        } });
        if (action === 'exit') {
          await gamesRepository.transitionSessionStatus(session.id, ['ACTIVE'], 'ABANDONED');
        } else {
          assert.deepEqual(await gamesRepository.abandonActiveSessionsForMatch(match), []);
        }
        const saved = await gamesRepository.getSession(session.id);
        for (const grid of [saved.stateData.publicState.treasure, saved.treasureSnapshot]) {
          assert.equal(grid.phase, 'ABANDONED');
          assert.equal(grid.currentTurnUserId, null);
          assert.equal(grid.lastNotifiedTurnKey, null);
        }
      }
    }
  });

  it('expires inactive G69 sessions without revealing remaining hidden cups', async () => {
    const expired = await gamesRepository.createSession({
      gameId: 'G69',
      matchId: `m-g69-${Date.now()}`,
      status: 'ACTIVE',
      currentRound: 1,
      hostId: 'h1',
      mode: 'ASYNC',
      maxRounds: 1,
      stateData: {
        seq: 2,
        publicState: {
          treasure: {
            phase: 'SEARCHING',
            gridSize: 4,
            cupsRequired: 3,
            hostId: 'h1',
            guestId: 'g1',
            lockedByUser: { h1: true, g1: true },
            currentTurnUserId: 'h1',
            searchesByUser: { h1: [], g1: [] },
            cupsFoundByUser: { h1: 0, g1: 0 },
            winnerId: null,
            endReason: null,
            lastNotifiedTurnKey: 'start-h1',
            updatedAt: new Date().toISOString(),
          },
        },
        privateTreasure: {
          cupsByUser: { h1: [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 2 }] },
        },
        privateByUser: {},
        processedActions: {},
      },
      expiresAt: new Date(Date.now() - 1000),
    });

    const abandoned = await gamesRepository.abandonDueGraceAndInactiveSessions();
    const hit = abandoned.find((s) => s.id === expired.id);
    assert.ok(hit);
    assert.equal(hit.status, 'ABANDONED');
    assert.equal(hit.stateData.publicState.treasure.phase, 'EXPIRED');
    assert.equal(hit.stateData.publicState.treasure.endReason, 'EXPIRED');
    assert.equal(hit.stateData.publicState.treasure.currentTurnUserId, null);
    assert.equal(hit.stateData.publicState.treasure.lastNotifiedTurnKey, null);
    assert.equal(hit.stateData.publicState.treasure.cupsByUser, undefined);

    // Explicit abandonment cleans up treasure phase, turn owner, and notification key while keeping cups private
    const active = await gamesRepository.createSession({
      gameId: 'G69',
      matchId: `m-g69-ab-${Date.now()}`,
      status: 'ACTIVE',
      currentRound: 1,
      hostId: 'h1',
      mode: 'ASYNC',
      maxRounds: 1,
      stateData: {
        seq: 2,
        publicState: {
          treasure: {
            phase: 'SEARCHING',
            gridSize: 4,
            cupsRequired: 3,
            hostId: 'h1',
            guestId: 'g1',
            lockedByUser: { h1: true, g1: true },
            currentTurnUserId: 'h1',
            searchesByUser: { h1: [], g1: [] },
            cupsFoundByUser: { h1: 0, g1: 0 },
            winnerId: null,
            endReason: null,
            lastNotifiedTurnKey: 'turn-1-h1',
            updatedAt: new Date().toISOString(),
          },
        },
        privateTreasure: {
          cupsByUser: { h1: [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 2 }] },
        },
        privateByUser: {},
        processedActions: {},
      },
      expiresAt: new Date(Date.now() + 60_000),
    });
    const transitioned = await gamesRepository.transitionSessionStatus(
      active.id,
      ['WAITING', 'ACTIVE', 'PAUSED'],
      'ABANDONED'
    );
    assert.ok(transitioned);
    assert.equal(transitioned.status, 'ABANDONED');
    assert.equal(transitioned.stateData.publicState.treasure.phase, 'ABANDONED');
    assert.equal(transitioned.stateData.publicState.treasure.endReason, 'ABANDONED');
    assert.equal(transitioned.stateData.publicState.treasure.currentTurnUserId, null);
    assert.equal(transitioned.stateData.publicState.treasure.lastNotifiedTurnKey, null);
    assert.equal(transitioned.stateData.publicState.treasure.cupsByUser, undefined);

    // Block/unmatch must NEVER overwrite COMPLETED/FINISHED or EXPIRED G69 sessions
    const matchProtectId = `m-g69-protect-${Date.now()}`;
    const completed = await gamesRepository.createSession({
      gameId: 'G69',
      matchId: matchProtectId,
      currentRound: 1,
      hostId: 'h1',
      mode: 'ASYNC',
      maxRounds: 1,
      status: 'COMPLETED',
      stateData: {
        seq: 5,
        publicState: {
          treasure: {
            phase: 'FINISHED',
            endReason: 'FOUND_ALL_CUPS',
            winnerId: 'h1',
            currentTurnUserId: null,
            lastNotifiedTurnKey: null,
          },
        },
        privateTreasure: { cupsByUser: {} },
        privateByUser: {},
        processedActions: {},
      },
      expiresAt: new Date(Date.now() + 60_000),
    });
    await gamesRepository.updateSession(completed.id, {
      status: 'COMPLETED',
      winnerId: 'h1',
    });
    await gamesRepository.abandonActiveSessionsForMatch(matchProtectId);
    const afterBlock = await gamesRepository.getSession(completed.id);
    assert.equal(afterBlock.status, 'COMPLETED');
    assert.equal(afterBlock.winnerId, 'h1');
    assert.equal(afterBlock.stateData.publicState.treasure.phase, 'FINISHED');
    assert.equal(afterBlock.stateData.publicState.treasure.endReason, 'FOUND_ALL_CUPS');
  });
});
