import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.AUTH_MOCK_MODE = 'true';
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ||
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ||
  'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

describe("Release 2 Phase 11 — Liar's Dice (G70) Integration Suite", () => {
  let mongod: MongoMemoryServer;
  let diceEngine: typeof import('../src/modules/games/dice/dice.engine.js');
  let gamesRepository: typeof import('../src/modules/games/games.repository.js').gamesRepository;
  let gamesSchemas: typeof import('../src/modules/games/games.schemas.js');

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase11_dice_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
    const { GameSessionModel } = await import('../src/modules/games/gameSession.model.js');
    await GameSessionModel.init();
    diceEngine = await import('../src/modules/games/dice/dice.engine.js');
    gamesRepository = (await import('../src/modules/games/games.repository.js')).gamesRepository;
    gamesSchemas = await import('../src/modules/games/games.schemas.js');
  });

  after(async () => {
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await mongod.stop();
  });

  it('enforces explicit Roll once per player before bidding begins', () => {
    const {
      createInitialDiceState,
      applyDiceRoll,
      applyDiceRaiseBid,
    } = diceEngine;

    const init = createInitialDiceState('u1', 'u2', { autoRoll: false });
    assert.equal(init.state.phase, 'ROLLING');
    assert.equal(init.state.currentTurnUserId, null);
    assert.deepEqual(init.privateDice.rollsByUser, {});

    // Cannot bid before both players roll
    assert.throws(() => applyDiceRaiseBid(init.state, { actorId: 'u1', count: 1, face: 2 }));

    // Host rolls once
    const r1 = applyDiceRoll(init.state, init.privateDice, {
      actorId: 'u1',
      forcedRoll: [2, 5, 6],
    });
    assert.equal(r1.bothRolled, false);
    assert.equal(r1.state.phase, 'ROLLING');
    assert.deepEqual(r1.privateDice.rollsByUser.u1, [2, 5, 6]);

    // Repeat roll rejected
    assert.throws(() =>
      applyDiceRoll(r1.state, r1.privateDice, { actorId: 'u1' })
    );

    // Guest rolls -> transitions to BIDDING with host going first
    const r2 = applyDiceRoll(r1.state, r1.privateDice, {
      actorId: 'u2',
      forcedRoll: [1, 2, 4],
    });
    assert.equal(r2.bothRolled, true);
    assert.equal(r2.state.phase, 'BIDDING');
    assert.equal(r2.state.currentTurnUserId, 'u1');
    assert.deepEqual(r2.privateDice.rollsByUser.u1, [2, 5, 6]);
    assert.deepEqual(r2.privateDice.rollsByUser.u2, [1, 2, 4]);
  });

  it('validates dice rolls, bid bounds (1-6), strictly higher raises, turn order, and CUPS_REVEALED privacy', () => {
    const {
      rollThreeDice,
      validateDiceBid,
      createInitialDiceState,
      buildDicePrivateByUser,
      applyDiceRaiseBid,
      applyDiceChallenge,
    } = diceEngine;

    for (let i = 0; i < 20; i += 1) {
      const roll = rollThreeDice();
      assert.equal(roll.length, 3);
      for (const face of roll) {
        assert.ok(Number.isInteger(face) && face >= 1 && face <= 6);
      }
    }

    assert.equal(gamesSchemas.diceBidMoveDataSchema.safeParse({ count: 7, face: 2 }).success, false);
    assert.equal(gamesSchemas.diceBidMoveDataSchema.safeParse({ count: 1, face: 0 }).success, false);
    assert.equal(gamesSchemas.diceBidMoveDataSchema.safeParse({ count: 1, face: 7 }).success, false);
    assert.equal(gamesSchemas.diceBidMoveDataSchema.safeParse({ count: 3, face: 5 }).success, true);
    assert.throws(() => validateDiceBid(7, 2));
    assert.throws(() => validateDiceBid(0, 2));
    assert.throws(() => validateDiceBid(2, 7));

    const { state: initial, privateDice } = createInitialDiceState('user-a', 'user-b', {
      rollsByUser: {
        'user-a': [2, 2, 5],
        'user-b': [2, 4, 6],
      },
    });

    const priv = buildDicePrivateByUser(privateDice, 'user-a', 'user-b');
    assert.deepEqual(priv['user-a'].myDice, [2, 2, 5]);
    assert.deepEqual(priv['user-b'].myDice, [2, 4, 6]);
    assert.equal(initial.revealedRollsByUser, null);

    assert.throws(() => applyDiceChallenge(initial, privateDice, { actorId: 'user-a' }));
    assert.throws(() => applyDiceRaiseBid(initial, { actorId: 'user-b', count: 1, face: 2 }));

    const b1 = applyDiceRaiseBid(initial, { actorId: 'user-a', count: 2, face: 3 }).state;
    assert.throws(() => applyDiceRaiseBid(b1, { actorId: 'user-b', count: 2, face: 3 }));
    assert.throws(() => applyDiceRaiseBid(b1, { actorId: 'user-b', count: 1, face: 6 }));
    assert.throws(() => applyDiceRaiseBid(b1, { actorId: 'user-a', count: 3, face: 1 }));

    const b2 = applyDiceRaiseBid(b1, { actorId: 'user-b', count: 2, face: 4 }).state;
    const b3 = applyDiceRaiseBid(b2, { actorId: 'user-a', count: 3, face: 2 }).state;

    const ch = applyDiceChallenge(b3, privateDice, { actorId: 'user-b' });
    assert.equal(ch.matchingCount, 3);
    assert.equal(ch.bidderWon, true);
    assert.equal(ch.winnerId, 'user-a');
    assert.equal(ch.state.phase, 'CUPS_REVEALED');
    assert.deepEqual(ch.state.revealedRollsByUser?.['user-a'], [2, 2, 5]);
    assert.deepEqual(ch.state.revealedRollsByUser?.['user-b'], [2, 4, 6]);

    assert.throws(() => applyDiceRaiseBid(ch.state, { actorId: 'user-b', count: 4, face: 2 }));
    assert.throws(() => applyDiceChallenge(ch.state, privateDice, { actorId: 'user-a' }));
  });

  it('awards challenger when actual matching count is strictly less than bid (no wildcards)', () => {
    const { createInitialDiceState, applyDiceRaiseBid, applyDiceChallenge } = diceEngine;
    const { state: initial, privateDice } = createInitialDiceState('host', 'guest', {
      rollsByUser: {
        host: [1, 1, 3],
        guest: [4, 5, 6],
      },
    });
    const b1 = applyDiceRaiseBid(initial, { actorId: 'host', count: 3, face: 3 }).state;
    const ch = applyDiceChallenge(b1, privateDice, { actorId: 'guest' });
    assert.equal(ch.matchingCount, 1);
    assert.equal(ch.bidderWon, false);
    assert.equal(ch.winnerId, 'guest');
  });

  it('preserves dice on reconnect, rejects concurrent stale bids, and finalizes atomically', async () => {
    const {
      createInitialDiceState,
      buildDicePrivateByUser,
      applyDiceRaiseBid,
      applyDiceChallenge,
    } = diceEngine;

    const { GameSessionModel } = await import('../src/modules/games/gameSession.model.js');
    const created = await GameSessionModel.create({
      gameId: 'G70',
      matchId: 'match-dice-1',
      hostId: 'dice-host',
      mode: 'LIVE',
      status: 'ACTIVE',
      maxRounds: 1,
      stateData: { seq: 0, publicState: {}, privateByUser: {}, processedActions: {} },
    });
    const session = { id: String(created._id) };

    const init = createInitialDiceState('dice-host', 'dice-guest', {
      rollsByUser: {
        'dice-host': [3, 3, 6],
        'dice-guest': [3, 2, 1],
      },
    });
    const initialized = await gamesRepository.initializeDiceState(
      session.id,
      init.state as unknown as Record<string, unknown>,
      init.privateDice as unknown as Record<string, unknown>,
      buildDicePrivateByUser(init.privateDice, 'dice-host', 'dice-guest')
    );
    assert.ok(initialized);

    // Reconnect / reload returns identical private dice (never rerolled)
    const reloaded = await gamesRepository.getSession(session.id);
    assert.deepEqual(reloaded.stateData.privateDice.rollsByUser['dice-host'], [3, 3, 6]);
    assert.deepEqual(reloaded.stateData.privateDice.rollsByUser['dice-guest'], [3, 2, 1]);

    // Concurrent bids at seq 0: exactly one wins
    const bidA = applyDiceRaiseBid(init.state, {
      actorId: 'dice-host',
      count: 3,
      face: 3,
    }).state;
    const bidB = applyDiceRaiseBid(init.state, {
      actorId: 'dice-host',
      count: 4,
      face: 3,
    }).state;
    const [rA, rB] = await Promise.all([
      gamesRepository.persistDiceTransition(session.id, {
        expectedSeq: 0,
        actionId: 'concurrent-a',
        nextDice: bidA as unknown as Record<string, unknown>,
      }),
      gamesRepository.persistDiceTransition(session.id, {
        expectedSeq: 0,
        actionId: 'concurrent-b',
        nextDice: bidB as unknown as Record<string, unknown>,
      }),
    ]);
    assert.equal([rA, rB].filter(Boolean).length, 1);

    const winnerBid = (rA ?? rB).stateData.publicState.dice;
    // Duplicate actionId rejected
    const dup = await gamesRepository.persistDiceTransition(session.id, {
      expectedSeq: 1,
      actionId: rA ? 'concurrent-a' : 'concurrent-b',
      nextDice: winnerBid,
    });
    assert.equal(dup, null);

    // Challenge finalizes atomically with CUPS_REVEALED
    const ch = applyDiceChallenge(winnerBid, init.privateDice, {
      actorId: 'dice-guest',
    });
    const savedEnd = await gamesRepository.persistDiceTransition(session.id, {
      expectedSeq: 1,
      actionId: 'act-challenge-1',
      nextDice: ch.state as unknown as Record<string, unknown>,
      finalize: {
        winnerId: ch.winnerId,
        finalSummary: {
          reason: 'COMPLETED',
          matchingCount: ch.matchingCount,
          bidderWon: ch.bidderWon,
        },
      },
    });
    assert.ok(savedEnd);
    assert.equal(savedEnd.status, 'COMPLETED');
    assert.equal(savedEnd.stateData.publicState.dice.phase, 'CUPS_REVEALED');
    assert.equal(savedEnd.diceSnapshot.phase, 'CUPS_REVEALED');
  });

  it('keeps dice strictly hidden on abandonment/block/unmatch without overwriting completed games', async () => {
    const { GameSessionModel } = await import('../src/modules/games/gameSession.model.js');
    const activeDice = {
      phase: 'BIDDING',
      hostId: 'h',
      guestId: 'g',
      rolledByUser: { h: true, g: true },
      currentTurnUserId: 'h',
      currentBid: { userId: 'g', count: 2, face: 4 },
      bidHistory: [],
      challengedBy: null,
      revealedRollsByUser: null,
      matchingCount: null,
      winnerId: null,
      updatedAt: new Date().toISOString(),
    };
    const activeDoc = await GameSessionModel.create({
      gameId: 'G70',
      matchId: 'match-dice-abandon',
      hostId: 'h',
      mode: 'LIVE',
      status: 'ACTIVE',
      maxRounds: 1,
      stateData: {
        seq: 2,
        publicState: { dice: activeDice },
        privateDice: { rollsByUser: { h: [1, 2, 3], g: [4, 5, 6] } },
      },
      diceSnapshot: activeDice,
    });
    const completedDoc = await GameSessionModel.create({
      gameId: 'G70',
      matchId: 'match-dice-abandon',
      hostId: 'h',
      mode: 'LIVE',
      status: 'COMPLETED',
      winnerId: 'h',
      maxRounds: 1,
      stateData: {
        seq: 4,
        publicState: {
          dice: { ...activeDice, phase: 'CUPS_REVEALED', winnerId: 'h' },
        },
      },
      diceSnapshot: { ...activeDice, phase: 'CUPS_REVEALED', winnerId: 'h' },
    });

    await gamesRepository.abandonActiveSessionsForMatch('match-dice-abandon');

    const afterActive = await gamesRepository.getSession(String(activeDoc._id));
    assert.equal(afterActive.status, 'ABANDONED');
    assert.equal(afterActive.stateData.publicState.dice.phase, 'ABANDONED');
    assert.equal(afterActive.stateData.publicState.dice.currentTurnUserId, null);
    assert.equal(afterActive.stateData.publicState.dice.revealedRollsByUser, null);
    assert.equal(afterActive.diceSnapshot.phase, 'ABANDONED');
    assert.equal(afterActive.diceSnapshot.revealedRollsByUser, null);

    const afterCompleted = await gamesRepository.getSession(String(completedDoc._id));
    assert.equal(afterCompleted.status, 'COMPLETED');
    assert.equal(afterCompleted.stateData.publicState.dice.phase, 'CUPS_REVEALED');
    assert.equal(afterCompleted.winnerId, 'h');
  });

  it('cleans up G70 dice state and snapshots on explicit exit, disconnect timeout, and late reconnect', async () => {
    const { GameSessionModel } = await import('../src/modules/games/gameSession.model.js');
    const makeDice = () => ({
      phase: 'BIDDING',
      hostId: 'h',
      guestId: 'g',
      rolledByUser: { h: true, g: true },
      currentTurnUserId: 'h',
      currentBid: { userId: 'g', count: 2, face: 4 },
      bidHistory: [],
      challengedBy: null,
      revealedRollsByUser: null,
      matchingCount: null,
      winnerId: null,
      updatedAt: new Date().toISOString(),
    });

    // 1. Explicit exit (transitionSessionStatus)
    const exitDoc = await GameSessionModel.create({
      gameId: 'G70',
      matchId: 'match-dice-exit',
      hostId: 'h',
      mode: 'LIVE',
      status: 'ACTIVE',
      maxRounds: 1,
      stateData: { seq: 2, publicState: { dice: makeDice() } },
      diceSnapshot: makeDice(),
    });
    const exited = await gamesRepository.transitionSessionStatus(
      String(exitDoc._id),
      ['ACTIVE', 'PAUSED'],
      'ABANDONED'
    );
    assert.equal(exited.status, 'ABANDONED');
    assert.equal(exited.stateData.publicState.dice.phase, 'ABANDONED');
    assert.equal(exited.stateData.publicState.dice.currentTurnUserId, null);
    assert.equal(exited.stateData.publicState.dice.revealedRollsByUser, null);
    assert.equal(exited.diceSnapshot.phase, 'ABANDONED');
    assert.equal(exited.diceSnapshot.currentTurnUserId, null);

    // 2. Late reconnect (resumeSessionIfEligible after grace deadline)
    const past = new Date(Date.now() - 5000);
    const lateDoc = await GameSessionModel.create({
      gameId: 'G70',
      matchId: 'match-dice-late',
      hostId: 'h',
      mode: 'LIVE',
      status: 'PAUSED',
      disconnectedUserId: 'g',
      graceEndsAt: past,
      maxRounds: 1,
      stateData: { seq: 2, publicState: { dice: makeDice() } },
      diceSnapshot: makeDice(),
    });
    const lateRes = await gamesRepository.resumePausedSession(String(lateDoc._id), 'g');
    assert.equal(lateRes.expired, true);
    assert.equal(lateRes.session.status, 'ABANDONED');
    assert.equal(lateRes.session.stateData.publicState.dice.phase, 'ABANDONED');
    assert.equal(lateRes.session.stateData.publicState.dice.currentTurnUserId, null);
    assert.equal(lateRes.session.diceSnapshot.phase, 'ABANDONED');

    // 3. Disconnect timeout sweep (abandonDueGraceAndInactiveSessions)
    const sweepDoc = await GameSessionModel.create({
      gameId: 'G70',
      matchId: 'match-dice-sweep',
      hostId: 'h',
      mode: 'LIVE',
      status: 'PAUSED',
      disconnectedUserId: 'g',
      graceEndsAt: past,
      maxRounds: 1,
      stateData: { seq: 2, publicState: { dice: makeDice() } },
      diceSnapshot: makeDice(),
    });
    const swept = await gamesRepository.abandonDueGraceAndInactiveSessions();
    const hit = swept.find((s) => s.id === String(sweepDoc._id));
    assert.ok(hit);
    assert.equal(hit.status, 'ABANDONED');
    assert.equal(hit.stateData.publicState.dice.phase, 'ABANDONED');
    assert.equal(hit.stateData.publicState.dice.currentTurnUserId, null);
    assert.equal(hit.diceSnapshot.phase, 'ABANDONED');
  });

  it('repairs partially abandoned G70 sessions after interrupted public-state or snapshot writes on exit and late reconnect', async () => {
    const { GameSessionModel } = await import('../src/modules/games/gameSession.model.js');
    const past = new Date(Date.now() - 5000);
    const staleDice = () => ({
      phase: 'BIDDING',
      hostId: 'h',
      guestId: 'g',
      rolledByUser: { h: true, g: true },
      currentTurnUserId: 'h',
      currentBid: { userId: 'g', count: 2, face: 4 },
      bidHistory: [],
      challengedBy: null,
      revealedRollsByUser: null,
      matchingCount: null,
      winnerId: null,
      updatedAt: past.toISOString(),
    });
    const cleanDice = () => ({
      ...staleDice(),
      phase: 'ABANDONED',
      currentTurnUserId: null,
      revealedRollsByUser: null,
    });

    // 1. Exit retry: publicState.dice still BIDDING while snapshot is ABANDONED
    const exitPublicFail = await GameSessionModel.create({
      gameId: 'G70', matchId: 'm-rec-1', hostId: 'h', mode: 'LIVE', status: 'ABANDONED', endedAt: past, maxRounds: 1,
      stateData: { seq: 2, publicState: { dice: staleDice() } },
      diceSnapshot: cleanDice(),
    });
    const r1 = await gamesRepository.transitionSessionStatus(String(exitPublicFail._id), ['ACTIVE', 'PAUSED'], 'ABANDONED');
    assert.equal(r1.stateData.publicState.dice.phase, 'ABANDONED');
    assert.equal(r1.stateData.publicState.dice.currentTurnUserId, null);
    assert.equal(r1.diceSnapshot.phase, 'ABANDONED');

    // 2. Exit retry: diceSnapshot still BIDDING while publicState.dice is ABANDONED
    const exitSnapFail = await GameSessionModel.create({
      gameId: 'G70', matchId: 'm-rec-2', hostId: 'h', mode: 'LIVE', status: 'ABANDONED', endedAt: past, maxRounds: 1,
      stateData: { seq: 2, publicState: { dice: cleanDice() } },
      diceSnapshot: staleDice(),
    });
    const r2 = await gamesRepository.transitionSessionStatus(String(exitSnapFail._id), ['ACTIVE', 'PAUSED'], 'ABANDONED');
    assert.equal(r2.stateData.publicState.dice.phase, 'ABANDONED');
    assert.equal(r2.diceSnapshot.phase, 'ABANDONED');
    assert.equal(r2.diceSnapshot.currentTurnUserId, null);

    // 3. Late reconnect retry: publicState.dice still BIDDING
    const latePublicFail = await GameSessionModel.create({
      gameId: 'G70', matchId: 'm-rec-3', hostId: 'h', mode: 'LIVE', status: 'ABANDONED', endedAt: past,
      disconnectedUserId: 'g', graceEndsAt: past, maxRounds: 1,
      stateData: { seq: 2, publicState: { dice: staleDice() } },
      diceSnapshot: cleanDice(),
    });
    const r3 = await gamesRepository.resumePausedSession(String(latePublicFail._id), 'g');
    assert.equal(r3.expired, true);
    assert.equal(r3.session.stateData.publicState.dice.phase, 'ABANDONED');
    assert.equal(r3.session.stateData.publicState.dice.currentTurnUserId, null);
    assert.equal(r3.session.diceSnapshot.phase, 'ABANDONED');

    // 4. Late reconnect retry: diceSnapshot still BIDDING
    const lateSnapFail = await GameSessionModel.create({
      gameId: 'G70', matchId: 'm-rec-4', hostId: 'h', mode: 'LIVE', status: 'ABANDONED', endedAt: past,
      disconnectedUserId: 'g', graceEndsAt: past, maxRounds: 1,
      stateData: { seq: 2, publicState: { dice: cleanDice() } },
      diceSnapshot: staleDice(),
    });
    const r4 = await gamesRepository.resumePausedSession(String(lateSnapFail._id), 'g');
    assert.equal(r4.expired, true);
    assert.equal(r4.session.stateData.publicState.dice.phase, 'ABANDONED');
    assert.equal(r4.session.diceSnapshot.phase, 'ABANDONED');
    assert.equal(r4.session.diceSnapshot.currentTurnUserId, null);
  });
});
