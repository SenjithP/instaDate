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

const sampleStroke = (id: string) => ({
  id,
  color: '#1E293B',
  width: 4,
  points: [
    { x: 0.2, y: 0.3 },
    { x: 0.6, y: 0.8 },
  ],
});

describe('Release 2 Phase 8 — Pass-the-Canvas (G67) Integration Suite', () => {
  let mongod: MongoMemoryServer;
  let canvasEngine: typeof import('../src/modules/games/canvas/canvas.engine.js');
  let gamesRepository: typeof import('../src/modules/games/games.repository.js').gamesRepository;
  let chatRepository: typeof import('../src/modules/chat/chat.repository.js').chatRepository;

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase8_canvas_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
    const { MessageModel } = await import('../src/modules/chat/message.model.js');
    const { GameSessionModel } = await import('../src/modules/games/gameSession.model.js');
    await Promise.all([MessageModel.init(), GameSessionModel.init()]);
    canvasEngine = await import('../src/modules/games/canvas/canvas.engine.js');
    gamesRepository = (await import('../src/modules/games/games.repository.js')).gamesRepository;
    chatRepository = (await import('../src/modules/chat/chat.repository.js')).chatRepository;
  });

  after(async () => {
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await mongod.stop();
  });

  it('enforces roles, neck marks, strict pre-reveal privacy, immutable locks, reveal, mutual save, discard, and private report', () => {
    const {
      createInitialCanvasState,
      discardCanvas,
      recordCanvasSaveDecision,
      reportCanvasPrivately,
      revealCanvas,
      submitCanvasBottom,
      submitCanvasTop,
      validateNeckMarks,
    } = canvasEngine;
    const { state: s0, privateCanvas: p0 } = createInitialCanvasState('host-1', 'guest-1', 1000);
    assert.equal(s0.phase, 'WAITING_TOP');
    assert.equal(s0.topArtistId, 'host-1');
    assert.equal(s0.bottomArtistId, 'guest-1');

    // Reject invalid neck marks (wrong count, out-of-bounds, collapsed, overlapping x, off-edge)
    assert.throws(() => validateNeckMarks([{ x: 0.5, y: 0.9 }]), (err: any) => err.code === 'INVALID_NECK_MARKS');
    assert.throws(
      () => validateNeckMarks([{ x: -0.1, y: 0.9 }, { x: 0.5, y: 0.9 }]),
      (err: any) => err.code === 'INVALID_CANVAS_POINT'
    );
    assert.throws(
      () => validateNeckMarks([{ x: 0.5, y: 0.9 }, { x: 0.51, y: 0.9 }]),
      (err: any) => err.code === 'INVALID_NECK_MARKS'
    );
    assert.throws(
      () => validateNeckMarks([{ x: 0.5, y: 0.86 }, { x: 0.5, y: 0.96 }]),
      (err: any) => err.code === 'INVALID_NECK_MARKS'
    );
    assert.throws(
      () => validateNeckMarks([{ x: 0.3, y: 0.5 }, { x: 0.7, y: 0.5 }]),
      (err: any) => err.code === 'INVALID_NECK_MARKS'
    );

    // Bottom artist cannot submit before top is locked
    assert.throws(
      () => submitCanvasBottom(s0, p0, { actorId: 'guest-1', strokes: [sampleStroke('b1')] }),
      (err: any) => err.code === 'TOP_NOT_READY'
    );

    // Guest cannot submit top half
    assert.throws(
      () =>
        submitCanvasTop(s0, p0, {
          actorId: 'guest-1',
          strokes: [sampleStroke('t1')],
          neckMarks: [{ x: 0.4, y: 0.95 }, { x: 0.6, y: 0.95 }],
        }),
      (err: any) => err.code === 'NOT_TOP_ARTIST'
    );

    // Host submits valid top half -> TOP_LOCKED, only neckMarks public, topStrokes strictly private
    const topRes = submitCanvasTop(s0, p0, {
      actorId: 'host-1',
      strokes: [sampleStroke('t1'), sampleStroke('t1')],
      neckMarks: [{ x: 0.6, y: 0.95 }, { x: 0.4, y: 0.95 }],
      nowMs: 2000,
    });
    assert.equal(topRes.state.phase, 'TOP_LOCKED');
    assert.equal(topRes.state.topLocked, true);
    assert.equal(topRes.state.revealedTopStrokes, null);
    assert.deepEqual(topRes.state.neckMarks, [
      { x: 0.4, y: 0.95 },
      { x: 0.6, y: 0.95 },
    ]);
    assert.equal(topRes.privateCanvas.topStrokes?.length, 1);

    // Immutable lock: host cannot replace top half
    assert.throws(
      () =>
        submitCanvasTop(topRes.state, topRes.privateCanvas, {
          actorId: 'host-1',
          strokes: [sampleStroke('t2')],
          neckMarks: [{ x: 0.3, y: 0.95 }, { x: 0.7, y: 0.95 }],
        }),
      (err: any) => err.code === 'TOP_ALREADY_LOCKED'
    );

    // Cannot reveal before bottom half is locked
    assert.throws(
      () => revealCanvas(topRes.state, topRes.privateCanvas, { actorId: 'host-1' }),
      (err: any) => err.code === 'HALVES_NOT_LOCKED'
    );

    // Guest submits bottom half -> BOTTOM_LOCKED, strokes still hidden until REVEAL
    const botRes = submitCanvasBottom(topRes.state, topRes.privateCanvas, {
      actorId: 'guest-1',
      strokes: [sampleStroke('b1')],
      nowMs: 3000,
    });
    assert.equal(botRes.state.phase, 'BOTTOM_LOCKED');
    assert.equal(botRes.state.revealedTopStrokes, null);
    assert.equal(botRes.state.revealedBottomStrokes, null);

    // Immutable lock: guest cannot replace bottom half
    assert.throws(
      () =>
        submitCanvasBottom(botRes.state, botRes.privateCanvas, {
          actorId: 'guest-1',
          strokes: [sampleStroke('b2')],
        }),
      (err: any) => err.code === 'BOTTOM_ALREADY_LOCKED'
    );

    // Reveal joins both halves
    const rev = revealCanvas(botRes.state, botRes.privateCanvas, { actorId: 'guest-1', nowMs: 4000 });
    assert.equal(rev.state.phase, 'REVEALED');
    assert.equal(rev.state.revealedTopStrokes?.length, 1);
    assert.equal(rev.state.revealedBottomStrokes?.length, 1);

    // Mutual save consent moves to recoverable SAVE_PENDING first (never premature SAVED_TO_CHAT!)
    const oneYes = recordCanvasSaveDecision(rev.state, { actorId: 'host-1', agree: true });
    assert.equal(oneYes.shouldSaveToChat, false);
    const bothYes = recordCanvasSaveDecision(oneYes.state, { actorId: 'guest-1', agree: true });
    assert.equal(bothYes.shouldSaveToChat, true);
    assert.equal(bothYes.state.phase, 'SAVE_PENDING');
    assert.equal(bothYes.state.savedMessageId, null);

    // Retrying while SAVE_PENDING stays retryable until chat message write succeeds
    const retryDecision = recordCanvasSaveDecision(bothYes.state, { actorId: 'host-1', agree: true });
    assert.equal(retryDecision.shouldSaveToChat, true);
    assert.equal(retryDecision.alreadyFinalized, false);

    // Save vs Discard mutual exclusion: cannot discard while SAVE_PENDING
    assert.throws(
      () => discardCanvas(bothYes.state, { actorId: 'host-1' }),
      (err: any) => err.code === 'SAVE_IN_PROGRESS'
    );

    // Save vs Report: report preserves private evidence and clears revealed strokes
    const reportedDuringSave = reportCanvasPrivately(bothYes.state, botRes.privateCanvas, {
      actorId: 'guest-1',
      reason: 'REPORTED_DURING_SAVE',
    });
    assert.equal(reportedDuringSave.state.phase, 'DISCARDED');
    assert.equal(reportedDuringSave.state.revealedTopStrokes, null);
    assert.equal(reportedDuringSave.privateCanvas.reports.length, 1);

    // Rejection discards without publishing
    const declined = recordCanvasSaveDecision(oneYes.state, { actorId: 'guest-1', agree: false });
    assert.equal(declined.discarded, true);
    assert.equal(declined.state.phase, 'DISCARDED');
    assert.equal(declined.state.revealedTopStrokes, null);

    // Discard & private report preserve evidence privately without publishing
    const discarded = discardCanvas(rev.state, { actorId: 'host-1' });
    assert.equal(discarded.state.phase, 'DISCARDED');
    assert.equal(discarded.state.revealedBottomStrokes, null);

    const reported = reportCanvasPrivately(rev.state, botRes.privateCanvas, {
      actorId: 'guest-1',
      reason: 'OFFENSIVE_CONTENT',
    });
    assert.equal(reported.state.reportedPrivately, true);
    assert.equal(reported.state.phase, 'DISCARDED');
    assert.equal(reported.privateCanvas.reports.length, 1);
    assert.equal(reported.privateCanvas.reports[0]?.topStrokesSnapshot?.length, 1);
    assert.equal(reported.privateCanvas.reports[0]?.bottomStrokesSnapshot?.length, 1);
  });

  for (const scenario of ['retry', 'report', 'cleanup', 'concurrent'] as const) {
    it('recovers a failed publication through the results API: ' + scenario, async t => {
      const { gamesService } = await import('../src/modules/games/games.service.js');
      const { matchesRepository } = await import('../src/modules/matches/matches.repository.js');
      const { userRepository } = await import('../src/modules/users/user.repository.js');
      const { safetyRepository } = await import('../src/modules/safety/safety.repository.js');
      const matchId = 'canvas-' + scenario;
      const users = ['artist-a', 'artist-b'];
      t.mock.method(matchesRepository, 'findById', async () => ({ users, status: 'ACTIVE' }));
      t.mock.method(userRepository, 'findById', async () => ({ isActive: true }));
      t.mock.method(safetyRepository, 'getAllBlockedPeerIds', async () => []);
      const initial = canvasEngine.createInitialCanvasState('artist-a', 'artist-b');
      const topStrokes = [sampleStroke('head')];
      const bottomStrokes = [sampleStroke('body')];
      const session = await gamesRepository.createSession({
        gameId: 'G67', matchId, hostId: 'artist-a', mode: 'ASYNC', maxRounds: 1,
        expiresAt: new Date(Date.now() + 60000),
        stateData: {
          seq: 1, processedActions: {}, privateByUser: {},
          privateCanvas: { topStrokes, bottomStrokes, reports: [] },
          publicState: { canvas: {
            ...initial.state, phase: 'SAVE_PENDING', topLocked: true, bottomLocked: true,
            revealedTopStrokes: topStrokes, revealedBottomStrokes: bottomStrokes,
            saveDecisions: { 'artist-a': true, 'artist-b': true },
          } },
        },
      });
      await gamesRepository.updateSession(session.id, { status: 'ACTIVE' });
      for (const userId of users) {
        await gamesRepository.addParticipant({
          sessionId: session.id, userId, role: userId === 'artist-a' ? 'HOST' : 'PLAYER', status: 'PLAYING',
        });
      }
      const retry = (user: string) => gamesService.recordHighlightConsent(session.id, user, { consent: true });
      const visible = async () => (await chatRepository.listMessages(matchId, { limit: 10 })).messages;
      t.mock.method(chatRepository, 'publishMessageById', async () => {
        throw new Error('interrupted publication');
      }, { times: 1 });
      const failed = await retry('artist-a');
      assert.equal(failed.sharedSaved, false);
      const pending = failed.session.publicState.canvas;
      assert.ok(pending.savedMessageId);
      assert.equal(pending.artworkPublished, false);
      assert.equal((await visible()).length, 0);
      if (scenario === 'report' || scenario === 'cleanup') {
        const report = () => gamesService.makeMove(session.id, 'artist-b', {
          actionId: '00000000-0000-4000-8000-000000000001', expectedSeq: failed.session.seq,
          moveType: 'CANVAS_REPORT', moveData: {},
        });
        if (scenario === 'cleanup') {
          t.mock.method(chatRepository, 'cancelHiddenArtwork', async () => {
            throw new Error('cleanup unavailable');
          }, { times: 1 });
          await assert.rejects(report, /cleanup unavailable/);
          assert.equal((await visible()).length, 0);
        }
        const reported = await report();
        assert.equal(reported.session.publicState.canvas.phase, 'DISCARDED');
        assert.equal(reported.session.publicState.canvas.revealedTopStrokes, null);
        const stored = await gamesRepository.getSession(session.id);
        assert.equal(stored.stateData.privateCanvas.reports.length, 1);
        await assert.rejects(chatRepository.publishMessageById(pending.savedMessageId));
        assert.equal((await retry('artist-a')).sharedSaved, false);
        assert.equal((await visible()).length, 0);
      } else {
        const results = await Promise.all((scenario === 'concurrent' ? users : ['artist-b']).map(retry));
        for (const result of results) {
          assert.equal(result.sharedSaved, true);
          assert.equal(result.session.publicState.canvas.artworkPublished, true);
        }
        assert.deepEqual((await visible()).map(m => m.id), [pending.savedMessageId]);
        assert.equal(await chatRepository.cancelHiddenArtwork(pending.savedMessageId), false);
      }
    });
  }

  it('guarantees single artwork chat message under concurrent saves, returns artwork via chat listing, and expires partial G67 sessions cleanly', async () => {
    const matchId = `m-g67-${Date.now()}`;
    const clientMessageId = `g67-canvas-sess-${Date.now()}`;
    const artwork = {
      sessionId: `sess-${Date.now()}`,
      topStrokes: [sampleStroke('top-art-1')],
      bottomStrokes: [sampleStroke('bot-art-1')],
    };
    const [m1, m2] = await Promise.all([
      chatRepository.createMessage({
        matchId,
        senderId: 'host-1',
        text: 'Pass-the-Canvas saved!',
        clientMessageId,
        canvasArtwork: artwork,
      }),
      chatRepository.createMessage({
        matchId,
        senderId: 'host-1',
        text: 'Pass-the-Canvas saved!',
        clientMessageId,
        canvasArtwork: artwork,
      }),
    ]);
    assert.equal(m1.message.id, m2.message.id);
    assert.equal([m1.created, m2.created].filter(Boolean).length, 1);
    assert.equal(m1.message.canvasArtwork?.topStrokes.length, 1);
    assert.equal(m1.message.canvasArtwork?.bottomStrokes.length, 1);

    const listed = await chatRepository.listMessages(matchId, { limit: 10 });
    assert.equal(listed.messages.length, 1);
    assert.equal(listed.messages[0]?.canvasArtwork?.topStrokes.length, 1);
    assert.equal(listed.messages[0]?.canvasArtwork?.bottomStrokes.length, 1);

    // Verify orphan artwork cleanup after a lost save race leaves 0 messages in chat
    await chatRepository.deleteMessageById(m1.message.id);
    const afterDelete = await chatRepository.listMessages(matchId, { limit: 10 });
    assert.equal(afterDelete.messages.length, 0);

    // Verify hidden-until-committed: unpublished/reported artwork is invisible EVEN if delete fails
    const hiddenArt = await chatRepository.createMessage({
      matchId,
      senderId: 'host-1',
      text: 'Pending artwork',
      clientMessageId: `${clientMessageId}-hidden`,
      hidden: true,
      canvasArtwork: artwork,
    });
    const whileHidden = await chatRepository.listMessages(matchId, { limit: 10 });
    assert.equal(whileHidden.messages.length, 0);

    // Publishing makes it visible exactly once
    await chatRepository.publishMessageById(hiddenArt.message.id);
    const afterPublish = await chatRepository.listMessages(matchId, { limit: 10 });
    assert.equal(afterPublish.messages.length, 1);
    assert.equal(afterPublish.messages[0]?.id, hiddenArt.message.id);
    assert.equal(afterPublish.messages[0]?.canvasArtwork?.topStrokes.length, 1);

    // Verify 24h expiry marks partial G67 session EXPIRED without revealing strokes
    const expiredSession = await gamesRepository.createSession({
      gameId: 'G67',
      matchId,
      hostId: 'host-1',
      mode: 'ASYNC',
      maxRounds: 1,
      stateData: {
        seq: 1,
        publicState: {
          canvas: {
            phase: 'TOP_LOCKED',
            topLocked: true,
            bottomLocked: false,
            revealedTopStrokes: [sampleStroke('should-clear')],
            revealedBottomStrokes: null,
          },
        },
        privateByUser: {},
        processedActions: {},
      },
      expiresAt: new Date(Date.now() - 1000),
    });
    const abandoned = await gamesRepository.abandonDueGraceAndInactiveSessions();
    const hit = abandoned.find((s) => s.id === expiredSession.id);
    assert.ok(hit);
    assert.equal(hit.status, 'ABANDONED');
    assert.equal(hit.stateData.publicState.canvas.phase, 'EXPIRED');
    assert.equal(hit.stateData.publicState.canvas.revealedTopStrokes, null);
  });
});
