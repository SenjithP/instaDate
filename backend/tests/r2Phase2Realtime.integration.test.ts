import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';

const require = createRequire(import.meta.url);
const { io: ioClient } = require('../../frontend/node_modules/socket.io-client');

process.env.NODE_ENV = 'test';
process.env.AUTH_MOCK_MODE = 'true';
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ||
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ||
  'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

function waitForEvent<T = any>(
  socket: any,
  event: string,
  predicate: (payload: T) => boolean = () => true,
  timeoutMs = 5000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event: ${event}`));
    }, timeoutMs);
    const handler = (payload: T) => {
      if (predicate(payload)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(payload);
      }
    };
    socket.on(event, handler);
  });
}

describe('Release 2 Phase 2 — Realtime Socket Lifecycle, Grace Pause & Block Termination', () => {
  let mongod: MongoMemoryServer;
  let httpServer: http.Server;
  let baseUrl: string;

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase2_realtime_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();

    const { createApp } = await import('../src/server.js');
    const { initSocketServer } = await import('../src/realtime/socket.js');
    httpServer = http.createServer(createApp());
    await initSocketServer(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    const { closeSocketServer } = await import('../src/realtime/socket.js');
    const { disconnectDatabase } = await import('../src/config/database.js');
    await closeSocketServer();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    // Allow any in-flight async socket disconnect handlers to finish before closing MongoDB
    await new Promise((r) => setTimeout(r, 150));
    await disconnectDatabase();
    await mongod.stop();
  });

  it('handles game:join, game:ready, game:move, privateState isolation, live disconnect grace pause, and block termination', async () => {
    const jwt = (await import('jsonwebtoken')).default;
    const { UserModel } = await import('../src/modules/users/user.model.js');
    const { matchesRepository } = await import(
      '../src/modules/matches/matches.repository.js'
    );
    const { gamesService } = await import(
      '../src/modules/games/games.service.js'
    );
    const { GameSessionModel } = await import(
      '../src/modules/games/gameSession.model.js'
    );
    const { safetyService } = await import(
      '../src/modules/safety/safety.service.js'
    );

    const [u1, u2] = await Promise.all([
      UserModel.create({ name: 'Sock P1', phone: '+919200000001' }),
      UserModel.create({ name: 'Sock P2', phone: '+919200000002' }),
    ]);
    const u1Id = u1._id.toString();
    const u2Id = u2._id.toString();
    const { match } = await matchesRepository.createOrGetMatchWithStatus(
      u1Id,
      u2Id
    );

    const { authRepository } = await import(
      '../src/modules/auth/auth.repository.js'
    );
    const [sess1, sess2] = await Promise.all([
      authRepository.createSession({
        userId: u1Id,
        familyId: 'fam-1',
        tokenHash: 'hash-1',
        expiresAt: new Date(Date.now() + 3600_000),
      }),
      authRepository.createSession({
        userId: u2Id,
        familyId: 'fam-2',
        tokenHash: 'hash-2',
        expiresAt: new Date(Date.now() + 3600_000),
      }),
    ]);

    const tok1 = jwt.sign(
      { type: 'access', sub: u1Id, sid: sess1.id },
      process.env.JWT_ACCESS_SECRET!,
      { expiresIn: '1h' }
    );
    const tok2 = jwt.sign(
      { type: 'access', sub: u2Id, sid: sess2.id },
      process.env.JWT_ACCESS_SECRET!,
      { expiresIn: '1h' }
    );

    const inv = await gamesService.createInvitation(u1Id, {
      gameId: 'G63',
      matchId: match.id,
    });
    const accepted = await gamesService.respondInvitation(
      inv.invitation.id,
      u2Id,
      'ACCEPT'
    );
    const sessionId = accepted.session.id;

    // Seed per-user privateState directly to verify isolation on game:state_sync
    await GameSessionModel.updateOne(
      { _id: sessionId },
      {
        $set: {
          'stateData.privateByUser': {
            [u1Id]: { secretHand: 'U1_ONLY' },
            [u2Id]: { secretHand: 'U2_ONLY' },
          },
        },
      }
    );

    const s1 = ioClient(baseUrl, { auth: { token: tok1 }, transports: ['websocket'] });
    const s2 = ioClient(baseUrl, { auth: { token: tok2 }, transports: ['websocket'] });
    await Promise.all([
      waitForEvent(s1, 'connect'),
      waitForEvent(s2, 'connect'),
    ]);

    try {
      // Join & check privateState isolation
      const sync1Promise = waitForEvent<any>(
        s1,
        'game:state_sync',
        (p) => p?.privateState?.secretHand === 'U1_ONLY'
      );
      const joinAck1 = await new Promise<any>((res) =>
        s1.emit('game:join', { sessionId }, res)
      );
      assert.equal(joinAck1.ok, true);
      const sync1 = await sync1Promise;
      assert.equal(sync1.privateState.secretHand, 'U1_ONLY');

      await new Promise<any>((res) => s2.emit('game:join', { sessionId }, res));

      // Mutual ready via socket activates session
      await new Promise<any>((res) =>
        s1.emit('game:ready', { sessionId, ready: true }, res)
      );
      const readyAck2 = await new Promise<any>((res) =>
        s2.emit('game:ready', { sessionId, ready: true }, res)
      );
      assert.equal(readyAck2.ok, true);
      assert.equal(readyAck2.session.status, 'ACTIVE');

      // Valid move + stale move snapshot recovery
      const moveAck = await new Promise<any>((res) =>
        s1.emit(
          'game:move',
          {
            sessionId,
            actionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            expectedSeq: 0,
            moveType: 'PADDLE_UPDATE',
            moveData: { yNorm: 0.55 },
          },
          res
        )
      );
      assert.equal(moveAck.ok, true);
      assert.equal(moveAck.seq, 1);

      const staleAck = await new Promise<any>((res) =>
        s2.emit(
          'game:move',
          {
            sessionId,
            actionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            expectedSeq: 0,
            moveData: { yNorm: 0.2 },
          },
          res
        )
      );
      assert.equal(staleAck.ok, false);
      assert.equal(staleAck.error, 'STALE_STATE');
      assert.equal(staleAck.snapshot.session.seq, 1);

      // REST makeMove also emits game:state_sync to peer's socket
      const restSyncPromise = waitForEvent<any>(
        s2,
        'game:state_sync',
        (p) => p?.session?.seq === 2
      );
      await gamesService.makeMove(sessionId, u1Id, {
        actionId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        expectedSeq: 1,
        moveType: 'REACTION',
        moveData: { reactionId: 'wave' },
      });
      const restSynced = await restSyncPromise;
      assert.equal(restSynced.session.seq, 2);

      // Unauthorized user calling game:sync must be rejected and NOT join game room
      const outsider = await UserModel.create({
        name: 'Outsider',
        phone: '+919200000099',
      });
      const outsiderId = outsider._id.toString();
      const outsiderSess = await authRepository.createSession({
        userId: outsiderId,
        familyId: 'fam-out',
        tokenHash: 'hash-out',
        expiresAt: new Date(Date.now() + 3600_000),
      });
      const tokOut = jwt.sign(
        { type: 'access', sub: outsiderId, sid: outsiderSess.id },
        process.env.JWT_ACCESS_SECRET!,
        { expiresIn: '1h' }
      );
      const sOut = ioClient(baseUrl, {
        auth: { token: tokOut },
        transports: ['websocket'],
      });
      await waitForEvent(sOut, 'connect');
      try {
        const outSyncAck = await new Promise<any>((res) =>
          sOut.emit('game:sync', { sessionId }, res)
        );
        assert.equal(outSyncAck.ok, false);
        assert.equal(outSyncAck.error, 'FORBIDDEN_MATCH_ACCESS');

        let leakedPaused = false;
        sOut.on('game:paused', () => {
          leakedPaused = true;
        });

        // Live disconnect triggers game:paused on remaining player's socket only
        const pausedPromise = waitForEvent<any>(
          s1,
          'game:paused',
          (p) => p?.sessionId === sessionId && p?.disconnectedUserId === u2Id
        );
        s2.disconnect();
        const pausedPayload = await pausedPromise;
        assert.equal(pausedPayload.disconnectedUserId, u2Id);
        await new Promise((r) => setTimeout(r, 80));
        assert.equal(leakedPaused, false);

        // Wrong player (s1) calling game:join while s2 is disconnected must NOT resume session
        const wrongJoinAck = await new Promise<any>((res) =>
          s1.emit('game:join', { sessionId }, res)
        );
        assert.equal(wrongJoinAck.ok, true);
        assert.equal(wrongJoinAck.session.status, 'PAUSED');
      } finally {
        sOut.disconnect();
      }

      // Reconnecting resumes session
      s2.connect();
      await waitForEvent(s2, 'connect');
      const resumeAck = await new Promise<any>((res) =>
        s2.emit('game:join', { sessionId }, res)
      );
      assert.equal(resumeAck.ok, true);
      assert.equal(resumeAck.session.status, 'ACTIVE');

      // Manual pause emits game:paused with null graceEndsAt/disconnectedUserId, and resume restores ACTIVE
      const manualPausePromise = waitForEvent<any>(
        s2,
        'game:paused',
        (p) => p?.sessionId === sessionId && !p?.disconnectedUserId
      );
      const pauseRes = await gamesService.pauseGameSession(sessionId, u1Id);
      assert.equal(pauseRes.session.status, 'PAUSED');
      assert.equal(pauseRes.session.graceEndsAt, null);
      const manualPaused = await manualPausePromise;
      assert.equal(manualPaused.graceEndsAt ?? null, null);

      const resumeRes = await gamesService.resumeGameSession(sessionId, u1Id);
      assert.equal(resumeRes.session.status, 'ACTIVE');

      // Reconnecting resumes session above; now test server engine finalization, rematchVotes projection and game:rematch_updated
      const completedEndedPromise = waitForEvent<any>(
        s2,
        'game:ended',
        (p) => p?.sessionId === sessionId && p?.reason === 'COMPLETED'
      );
      const finalized = await gamesService.finalizeGameByEngine(sessionId, {
        winnerId: u1Id,
        reason: 'COMPLETED',
        scores: { [u1Id]: 3, [u2Id]: 1 },
      });
      assert.equal(finalized.session.status, 'COMPLETED');
      assert.equal(finalized.session.winnerId, u1Id);
      const completedEnded = await completedEndedPromise;
      assert.equal(completedEnded.winnerId, u1Id);
      const rematchBroadcastPromise = waitForEvent<any>(
        s2,
        'game:rematch_updated',
        (p) => p?.sessionId === sessionId && p?.rematchStatus === 'PENDING'
      );
      await gamesService.rematchGameSession(sessionId, u1Id, true);
      const rematchBroadcast = await rematchBroadcastPromise;
      assert.equal(rematchBroadcast.rematchStatus, 'PENDING');

      const statusWithVotes = await gamesService.getSessionStatus(sessionId, u2Id);
      assert.equal(statusWithVotes.session.rematchVotes?.[u1Id], true);

      // Blocking immediately terminates active game and emits game:ended
      const inv2 = await gamesService.createInvitation(u1Id, {
        gameId: 'G63',
        matchId: match.id,
      });
      const acc2 = await gamesService.respondInvitation(
        inv2.invitation.id,
        u2Id,
        'ACCEPT'
      );
      const active2Id = acc2.session.id;
      await new Promise<any>((res) => s1.emit('game:join', { sessionId: active2Id }, res));
      await new Promise<any>((res) => s2.emit('game:join', { sessionId: active2Id }, res));
      await new Promise<any>((res) =>
        s1.emit('game:ready', { sessionId: active2Id, ready: true }, res)
      );
      await new Promise<any>((res) =>
        s2.emit('game:ready', { sessionId: active2Id, ready: true }, res)
      );

      const endedPromise = waitForEvent<any>(
        s2,
        'game:ended',
        (p) => p?.sessionId === active2Id && p?.reason === 'USER_BLOCKED'
      );
      await safetyService.block(u1Id, { targetUserId: u2Id });
      const ended = await endedPromise;
      assert.equal(ended.reason, 'USER_BLOCKED');

      const finalStatus = await GameSessionModel.findById(active2Id).lean();
      assert.equal(finalStatus?.status, 'ABANDONED');
    } finally {
      s1.disconnect();
      s2.disconnect();
      await new Promise((r) => setTimeout(r, 150));
    }
  });
});
