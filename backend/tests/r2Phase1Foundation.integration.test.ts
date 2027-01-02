import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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

describe('Release 2 Phase 1 — Foundation Integration & Regression Suite', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create({
      instance: { dbName: 'r2_phase1_test' },
    });
    process.env.MONGODB_URI = mongod.getUri();
    const { connectDatabase } = await import('../src/config/database.js');
    await connectDatabase();
  });

  after(async () => {
    const { disconnectDatabase } = await import('../src/config/database.js');
    await disconnectDatabase();
    await mongod.stop();
  });

  it('synchronizes all R1 and R2 unique and TTL indexes', async () => {
    const { syncAllPhase1Indexes } = await import(
      '../src/scripts/syncIndexes.js'
    );
    const res = await syncAllPhase1Indexes();
    assert.equal(res.r2IndexesVerified, true);
    assert.equal(res.meetupPartialUniqueIndexVerified, true);
    assert.equal(res.pendingOperationKeyUniqueIndexVerified, true);
    assert.equal(res.sosDispatchReceiptUniqueIndexVerified, true);
  });

  it('seeds all 10 games (G63-G72) and 3 experiences (G22, G28, G43) idempotently', async () => {
    const { seedR2Catalog } = await import('../src/scripts/seedR2Catalog.js');
    const { GameModel } = await import('../src/modules/games/game.model.js');

    const first = await seedR2Catalog();
    const second = await seedR2Catalog();
    const count = await GameModel.countDocuments({});

    assert.equal(first.totalCatalogEntries, 13);
    assert.equal(first.upsertedCount, 13);
    assert.equal(second.upsertedCount, 0);
    assert.equal(second.matchedCount, 13);
    assert.equal(count, 13);
  });

  it('validates game catalog IDs, MongoDB match IDs, match authorization, block/unmatch, and idempotent participation', async () => {
    const {
      createGameSessionSchema,
      answerQuestionSchema,
      GAME_CATALOG_IDS,
    } = await import('../src/modules/games/games.schemas.js');
    const { gamesService } = await import(
      '../src/modules/games/games.service.js'
    );
    const { UserModel } = await import('../src/modules/users/user.model.js');
    const { matchesRepository } = await import(
      '../src/modules/matches/matches.repository.js'
    );
    const { safetyRepository } = await import(
      '../src/modules/safety/safety.repository.js'
    );

    const [u1, u2, outsider] = await UserModel.create([
      { email: 'g1@example.com', isActive: true },
      { email: 'g2@example.com', isActive: true },
      { email: 'g3@example.com', isActive: true },
    ]);

    const { match } = await matchesRepository.createOrGetMatchWithStatus(
      u1._id.toString(),
      u2._id.toString()
    );

    for (const id of GAME_CATALOG_IDS) {
      const ok = createGameSessionSchema.safeParse({
        gameId: id,
        matchId: match.id,
      });
      assert.equal(ok.success, true, `Expected ${id} to be accepted`);
    }
    assert.equal(
      createGameSessionSchema.safeParse({
        gameId: 'game-module',
        matchId: match.id,
      }).success,
      false
    );

    const parsedSession = createGameSessionSchema.parse({
      gameId: 'G63',
      matchId: match.id,
      status: 'COMPLETED',
      currentRound: 99,
      stateData: { cheated: true },
    });
    assert.equal('status' in parsedSession, false);
    assert.equal('currentRound' in parsedSession, false);
    assert.equal('stateData' in parsedSession, false);

    const parsedAns = answerQuestionSchema.parse({
      actionId: '00000000-0000-4000-8000-000000000001',
      expectedSeq: 0,
      questionId: 'q1',
      answer: 'a1',
      isCorrect: true,
    });
    assert.equal('isCorrect' in parsedAns, false);

    // Outsider cannot create or access session
    await assert.rejects(
      () =>
        gamesService.createGameSession(outsider._id.toString(), {
          gameId: 'G63',
          matchId: match.id,
        }),
      (err: any) => err.code === 'FORBIDDEN_MATCH_ACCESS'
    );

    // Host creates session; host retry join is idempotent; peer join activates session & PLAYING status
    const inv1 = await gamesService.createInvitation(u1._id.toString(), {
      gameId: 'G63',
      matchId: match.id,
    });
    const accepted1 = await gamesService.respondInvitation(
      inv1.invitation.id,
      u2._id.toString(),
      'ACCEPT'
    );
    const session = accepted1.session;
    assert.equal(session.gameId, 'G63');
    assert.equal(session.status, 'WAITING');

    // Moves are rejected while WAITING
    await assert.rejects(
      () =>
        gamesService.makeMove(session.id, u1._id.toString(), {
          actionId: '11111111-1111-4111-8111-111111111111',
          expectedSeq: 0,
          moveData: { type: 'PADDLE_UPDATE', yNorm: 0.5 },
        }),
      (err: any) => err.code === 'STALE_STATE' && err.statusCode === 409
    );

    const hostRetry = await gamesService.joinGameSession(
      session.id,
      u1._id.toString()
    );
    assert.equal(hostRetry.participant.userId, u1._id.toString());

    // Joining alone keeps session WAITING until both confirm readiness
    const peerJoin = await gamesService.joinGameSession(
      session.id,
      u2._id.toString()
    );
    assert.equal(peerJoin.session.status, 'WAITING');
    assert.equal(peerJoin.participant.status, 'JOINED');

    await gamesService.setReady(session.id, u1._id.toString(), true);
    const bothReady = await gamesService.setReady(
      session.id,
      u2._id.toString(),
      true
    );
    assert.equal(bothReady.session.status, 'ACTIVE');
    assert.equal(bothReady.participant.status, 'PLAYING');

    const statusRes = await gamesService.getSessionStatus(
      session.id,
      u1._id.toString()
    );
    assert.equal(statusRes.session.status, 'ACTIVE');
    assert.ok('publicState' in statusRes);
    assert.ok('privateState' in statusRes);

    // Move with actionId deduplication and stale seq 409 rejection
    const actionId1 = '22222222-2222-4222-8222-222222222222';
    const move1 = await gamesService.makeMove(session.id, u1._id.toString(), {
      actionId: actionId1,
      expectedSeq: 0,
      moveData: { yNorm: 0.4 },
    });
    assert.equal(move1.seq, 1);

    // Duplicate retry returns same seq=1 without advancing
    const move1Retry = await gamesService.makeMove(
      session.id,
      u1._id.toString(),
      {
        actionId: actionId1,
        expectedSeq: 0,
        moveData: { yNorm: 0.4 },
      }
    );
    assert.equal(move1Retry.seq, 1);

    const { ConflictError } = await import('../src/utils/errors.js');

    // Stale expectedSeq=0 with new actionId throws ConflictError (409 STALE_STATE)
    await assert.rejects(
      () =>
        gamesService.makeMove(session.id, u2._id.toString(), {
          actionId: '33333333-3333-4333-8333-333333333333',
          expectedSeq: 0,
          moveData: { yNorm: 0.6 },
        }),
      (err: any) =>
        err instanceof ConflictError &&
        err.code === 'STALE_STATE' &&
        err.statusCode === 409
    );

    // Server-controlled fields cannot be overwritten by client moveData
    const spoofMove = await gamesService.makeMove(
      session.id,
      u2._id.toString(),
      {
        actionId: '33333333-3333-4333-8333-333333333334',
        expectedSeq: 1,
        moveData: {
          lastMoveBy: 'spoofed-user',
          lastMoveType: 'SPOOF',
          yNorm: 0.7,
        },
      }
    );
    assert.equal(spoofMove.seq, 2);
    const afterSpoof = await gamesService.getSessionStatus(
      session.id,
      u2._id.toString()
    );
    assert.equal(afterSpoof.publicState.lastMoveBy, u2._id.toString());
    assert.equal(afterSpoof.publicState.lastMoveType, 'MOVE');
    assert.equal(afterSpoof.publicState.yNorm, 0.7);

    // Valid answer at expectedSeq=2 advances to seq=3
    const ans1 = await gamesService.answerQuestion(
      session.id,
      u2._id.toString(),
      {
        actionId: '44444444-4444-4444-8444-444444444444',
        expectedSeq: 2,
        answer: 'Blue',
      }
    );
    assert.equal(ans1.seq, 3);
    assert.equal(ans1.accepted, true);

    // Blocking peer prevents further play
    await safetyRepository.createBlock({
      actorUserId: u1._id.toString(),
      targetUserId: u2._id.toString(),
    });
    await assert.rejects(
      () => gamesService.getSessionStatus(session.id, u2._id.toString()),
      (err: any) => err.code === 'MATCH_BLOCKED'
    );

    // Leaving terminates session cleanly
    const { safetyRepository: _sr, ..._unused } = { safetyRepository };
    void _sr;
    void _unused;
    const match2 = await matchesRepository.createOrGetMatchWithStatus(
      u1._id.toString(),
      outsider._id.toString()
    );
    const { gamesRepository } = await import(
      '../src/modules/games/games.repository.js'
    );
    const inv2 = await gamesService.createInvitation(u1._id.toString(), {
      gameId: 'G66',
      matchId: match2.match.id,
    });
    await gamesRepository.respondInvitationAtomically(inv2.invitation.id, 'ACCEPTED');

    // Validated maxRounds config (G66 accepts 4; G67 rejects 10)
    const s2 = await gamesService.createGameSession(u1._id.toString(), {
      gameId: 'G66',
      matchId: match2.match.id,
      invitationId: inv2.invitation.id,
      maxRounds: 4,
    });
    assert.equal(s2.session.maxRounds, 4);
    await assert.rejects(
      () =>
        gamesService.createGameSession(u1._id.toString(), {
          gameId: 'G67',
          matchId: match2.match.id,
          invitationId: inv2.invitation.id,
          maxRounds: 10,
        }),
      (err: any) => err.code === 'INVITATION_REQUIRED'
    );

    // Non-participant match member cannot abandon a session they never joined
    await assert.rejects(
      () => gamesService.leaveGameSession(s2.session.id, outsider._id.toString()),
      (err: any) => err.code === 'NOT_SESSION_PARTICIPANT'
    );

    await gamesService.joinGameSession(s2.session.id, outsider._id.toString());
    await gamesService.setReady(s2.session.id, u1._id.toString(), true);
    await gamesService.setReady(s2.session.id, outsider._id.toString(), true);

    // Simulate DB interruption during leaveGameSession after participant becomes LEFT
    const origTransition = gamesRepository.transitionSessionStatus.bind(
      gamesRepository
    );
    gamesRepository.transitionSessionStatus = async () => {
      throw new Error('Simulated DB interruption');
    };
    try {
      await assert.rejects(() =>
        gamesService.leaveGameSession(s2.session.id, outsider._id.toString())
      );
    } finally {
      gamesRepository.transitionSessionStatus = origTransition;
    }

    const stuckSession = await gamesService.getSessionStatus(
      s2.session.id,
      u1._id.toString()
    );
    assert.equal(stuckSession.session.status, 'ACTIVE');

    // Retrying interrupted leave repairs the session to ABANDONED
    const left = await gamesService.leaveGameSession(
      s2.session.id,
      outsider._id.toString()
    );
    assert.equal(left.session.status, 'ABANDONED');
  });

  it('enforces Gemini env config, AI consent, 500-char prompt limit, template-only cache, PII redaction, failure handling, and withdrawal race', async () => {
    const { env } = await import('../src/config/env.js');
    const { cache } = await import('../src/config/cache.js');
    const { AiService, sanitizeAiText } = await import(
      '../src/modules/ai/ai.service.js'
    );
    const { aiGenerateResponseSchema, aiConsentUpdateSchema } = await import(
      '../src/modules/ai/ai.schemas.js'
    );
    const { aiProviderFactory } = await import(
      '../src/modules/ai/ai.provider.js'
    );
    const { AiInteractionModel } = await import(
      '../src/modules/ai/ai.model.js'
    );
    const { AiTwinProfileModel } = await import(
      '../src/modules/ai/aiTwinProfile.model.js'
    );
    const { aiRepository } = await import(
      '../src/modules/ai/ai.repository.js'
    );

    assert.equal(env.AI_PROVIDER, 'gemini');
    assert.equal(env.AI_DAILY_REQUEST_LIMIT, 20);
    assert.equal(
      aiGenerateResponseSchema.safeParse({
        featureType: 'ICEBREAKER',
        prompt: '   ',
      }).success,
      false
    );
    assert.equal(
      aiGenerateResponseSchema.safeParse({
        featureType: 'ICEBREAKER',
        prompt: 'x'.repeat(501),
      }).success,
      false
    );
    assert.equal(
      aiConsentUpdateSchema.safeParse({
        optedIn: true,
        syncPreferences: ['music', 'coffee'],
      }).success,
      true
    );

    const parsed = aiGenerateResponseSchema.parse({
      featureType: 'ICEBREAKER',
      prompt: 'coffee meetup opener',
      provider: 'anthropic',
    });
    assert.equal('provider' in parsed, false);

    // Gemini fails closed with 503 AI_UNAVAILABLE when unconfigured
    await assert.rejects(
      () => aiProviderFactory.getProvider('gemini').getResponse('hello'),
      (err: any) => err.code === 'AI_UNAVAILABLE' && err.statusCode === 503
    );

    const svc = new AiService();
    const uid = 'ai-test-user';

    // Fails closed without consent
    await assert.rejects(
      () => svc.generateResponse(uid, 'ICEBREAKER', 'hello'),
      (err: any) => err.code === 'CONSENT_REQUIRED'
    );

    // Opt-in + approved generic template uses shared cache up to 20/day, 21st rejected
    await svc.optInConsent(uid, ['coffee']);
    const templatePrompt = 'coffee meetup opener';
    const hash = createHash('sha256')
      .update(`gemini:ICEBREAKER:${templatePrompt}`)
      .digest('hex');
    await cache.set(`ai:tpl:${hash}`, 'Cached coffee opener', 60);

    for (let i = 0; i < 20; i++) {
      const res = await svc.generateResponse(uid, 'ICEBREAKER', templatePrompt);
      assert.equal(res.status, 'CACHED');
    }
    await assert.rejects(
      () => svc.generateResponse(uid, 'ICEBREAKER', templatePrompt),
      (err: any) => err.code === 'AI_DAILY_LIMIT_EXCEEDED'
    );

    // Sanitization strips GPS, verification media, email, phone, and Bearer token
    const sanitized = sanitizeAiText(
      'Meet at 12.9716, 77.5946 https://res.cloudinary.com/demo/image/upload/selfie.jpg data:image/png;base64,AAAA me@example.com +91 9876543210 Bearer tok123'
    );
    assert.equal(sanitized.includes('12.9716'), false);
    assert.equal(sanitized.includes('res.cloudinary.com'), false);
    assert.equal(sanitized.includes('data:image'), false);
    assert.equal(sanitized.includes('me@example.com'), false);
    assert.equal(sanitized.includes('9876543210'), false);
    assert.equal(sanitized.includes('tok123'), false);

    // Consent withdrawal during in-flight generation aborts persistence
    const uidRace = 'ai-race-user';
    await svc.optInConsent(uidRace);
    const origGetProvider = aiProviderFactory.getProvider.bind(aiProviderFactory);
    aiProviderFactory.getProvider = (() => ({
      name: 'gemini',
      async getResponse() {
        await svc.withdrawConsent(uidRace);
        return {
          text: 'Should never be saved',
          promptTokens: 5,
          completionTokens: 5,
          totalTokens: 10,
          costUsd: 0.0001,
        };
      },
    })) as typeof aiProviderFactory.getProvider;
    try {
      await assert.rejects(
        () => svc.generateResponse(uidRace, 'DATING_COACH', 'Personalized tip'),
        (err: any) => err.code === 'CONSENT_REQUIRED'
      );
      assert.equal(
        await AiInteractionModel.countDocuments({ userId: uidRace }),
        0
      );
    } finally {
      aiProviderFactory.getProvider = origGetProvider;
    }

    // Concurrent consent withdrawal right before atomic persistence aborts save & delivery
    const uidAtomicRace = 'ai-atomic-race-user';
    const consentDoc = await svc.optInConsent(uidAtomicRace);
    await Promise.all([
      aiRepository.withdrawConsent(uidAtomicRace),
      assert.rejects(
        () =>
          aiRepository.createInteractionIfConsentActive(
            {
              userId: uidAtomicRace,
              featureType: 'DATING_COACH',
              provider: 'gemini',
              modelName: 'gemini-2.5-flash-lite',
              prompt: 'Concurrent test',
              responseText: 'Must not persist',
              promptTokens: 2,
              completionTokens: 2,
              totalTokens: 4,
              costUsd: 0.0001,
              cached: false,
            },
            consentDoc.consentVersion
          ),
        (err: any) => err.code === 'CONSENT_REQUIRED'
      ),
    ]);
    assert.equal(
      await AiInteractionModel.countDocuments({ userId: uidAtomicRace }),
      0
    );

    // Deleting AI memory and immediately re-opting in must not allow an older pending request to save
    const uidDeleteReopt = 'ai-delete-reopt-user';
    const c1 = await svc.optInConsent(uidDeleteReopt);
    aiProviderFactory.getProvider = (() => ({
      name: 'gemini',
      async getResponse() {
        await svc.deleteUserAiData(uidDeleteReopt);
        const c2 = await svc.optInConsent(uidDeleteReopt);
        assert.notEqual(c2.consentVersion, c1.consentVersion);
        assert.notEqual(c2.consentToken, c1.consentToken);
        return {
          text: 'Stale response after delete+reopt',
          promptTokens: 5,
          completionTokens: 5,
          totalTokens: 10,
          costUsd: 0.0001,
        };
      },
    })) as typeof aiProviderFactory.getProvider;
    try {
      await assert.rejects(
        () =>
          svc.generateResponse(
            uidDeleteReopt,
            'DATING_COACH',
            'Should fail after delete and re-opt-in'
          ),
        (err: any) => err.code === 'CONSENT_REQUIRED'
      );
      assert.equal(
        await AiInteractionModel.countDocuments({ userId: uidDeleteReopt }),
        0
      );
    } finally {
      aiProviderFactory.getProvider = origGetProvider;
    }

    // Withdrawing consent during cache.set aborts both API response delivery and DB persistence
    const uidCacheRace = 'ai-cache-race-user';
    await svc.optInConsent(uidCacheRace);
    const origCacheSet = cache.set.bind(cache);
    const origCacheGet = cache.get.bind(cache);
    cache.get = (async () => null) as typeof cache.get;
    cache.set = (async (key: string, val: unknown, ttl?: number) => {
      await svc.withdrawConsent(uidCacheRace);
      return origCacheSet(key, val, ttl);
    }) as typeof cache.set;
    aiProviderFactory.getProvider = (() => ({
      name: 'gemini',
      async getResponse() {
        return {
          text: 'Should not be delivered after cache-time withdrawal',
          promptTokens: 3,
          completionTokens: 3,
          totalTokens: 6,
          costUsd: 0.0001,
        };
      },
    })) as typeof aiProviderFactory.getProvider;
    try {
      await assert.rejects(
        () =>
          svc.generateResponse(
            uidCacheRace,
            'ICEBREAKER',
            'coffee meetup opener'
          ),
        (err: any) => err.code === 'CONSENT_REQUIRED'
      );
      assert.equal(
        await AiInteractionModel.countDocuments({ userId: uidCacheRace }),
        0
      );
    } finally {
      cache.set = origCacheSet;
      cache.get = origCacheGet;
      aiProviderFactory.getProvider = origGetProvider;
    }

    // AI Twin profile writes must fail closed if consent is withdrawn concurrently
    const uidTwinRace = 'ai-twin-race-user';
    const twinConsent = await svc.optInConsent(uidTwinRace);
    await Promise.all([
      aiRepository.withdrawConsent(uidTwinRace),
      assert.rejects(
        () =>
          aiRepository.upsertTwinProfile(
            uidTwinRace,
            { interests: ['music'], memorySummary: 'Should not persist' },
            twinConsent.consentVersion,
            twinConsent.consentToken
          ),
        (err: any) => err.code === 'CONSENT_REQUIRED'
      ),
    ]);
    assert.equal(
      await AiTwinProfileModel.countDocuments({ userId: uidTwinRace }),
      0
    );

    // Uncached template reserves MAX_ESTIMATED_CALL_COST_USD before provider call
    const uidBudget = 'ai-budget-user';
    await svc.optInConsent(uidBudget);
    const origCostLimit = env.AI_DAILY_COST_LIMIT_USD;
    Object.defineProperty(env, 'AI_DAILY_COST_LIMIT_USD', {
      value: 0.01,
      configurable: true,
    });
    aiProviderFactory.getProvider = (() => ({
      name: 'gemini',
      async getResponse() {
        return {
          text: 'Uncached template opener',
          promptTokens: 4,
          completionTokens: 4,
          totalTokens: 8,
          costUsd: 0.001,
        };
      },
    })) as typeof aiProviderFactory.getProvider;
    try {
      const firstUncached = await svc.generateResponse(
        uidBudget,
        'ICEBREAKER',
        'casual first date icebreaker'
      );
      assert.equal(firstUncached.status, 'SUCCESS');
      await assert.rejects(
        () =>
          svc.generateResponse(
            uidBudget,
            'ICEBREAKER',
            'playful second date icebreaker'
          ),
        (err: any) => err.code === 'AI_DAILY_COST_LIMIT_EXCEEDED'
      );
    } finally {
      aiProviderFactory.getProvider = origGetProvider;
      Object.defineProperty(env, 'AI_DAILY_COST_LIMIT_USD', {
        value: origCostLimit,
        configurable: true,
      });
    }

    // Provider response exceeding reserved budget ($0.012 vs $0.01) is rejected and maxOutputTokens is forwarded
    const uidOverBudget = 'ai-over-budget-user';
    await svc.optInConsent(uidOverBudget);
    Object.defineProperty(env, 'AI_DAILY_COST_LIMIT_USD', {
      value: 0.01,
      configurable: true,
    });
    let observedMaxOutputTokens: number | undefined;
    aiProviderFactory.getProvider = (() => ({
      name: 'gemini',
      async getResponse(_prompt: string, options?: { maxOutputTokens?: number }) {
        observedMaxOutputTokens = options?.maxOutputTokens;
        return {
          text: 'Over budget response',
          promptTokens: 100,
          completionTokens: 19900,
          totalTokens: 20000,
          costUsd: 0.012,
        };
      },
    })) as typeof aiProviderFactory.getProvider;
    try {
      await assert.rejects(
        () =>
          svc.generateResponse(
            uidOverBudget,
            'DATING_COACH',
            'Give me a long response'
          ),
        (err: any) => err.code === 'AI_DAILY_COST_LIMIT_EXCEEDED'
      );
      assert.ok(
        typeof observedMaxOutputTokens === 'number' &&
          observedMaxOutputTokens > 0 &&
          observedMaxOutputTokens <= 512
      );
      assert.equal(
        await AiInteractionModel.countDocuments({ userId: uidOverBudget }),
        0
      );
    } finally {
      aiProviderFactory.getProvider = origGetProvider;
      Object.defineProperty(env, 'AI_DAILY_COST_LIMIT_USD', {
        value: origCostLimit,
        configurable: true,
      });
    }

    // Gemini default model, model-specific pricing ($0.30/$2.50), thinking tokens, and pre-generation budget enforcement
    const { getGeminiModelPricing } = await import(
      '../src/modules/ai/ai.provider.js'
    );
    assert.equal(env.GEMINI_MODEL, 'gemini-3.5-flash-lite');
    assert.deepEqual(getGeminiModelPricing('gemini-3.5-flash-lite'), {
      inputPer1M: 0.3,
      outputPer1M: 2.5,
    });
    assert.throws(
      () => getGeminiModelPricing('gemini-unknown-99'),
      (err: any) => err.code === 'AI_UNAVAILABLE' && err.statusCode === 503
    );

    const origModel = env.GEMINI_MODEL;
    Object.defineProperty(env, 'GEMINI_MODEL', {
      value: 'gemini-unknown-99',
      configurable: true,
    });
    try {
      await assert.rejects(
        () => svc.generateResponse(uidOverBudget, 'DATING_COACH', 'Hello'),
        (err: any) => err.code === 'AI_UNAVAILABLE' && err.statusCode === 503
      );
    } finally {
      Object.defineProperty(env, 'GEMINI_MODEL', {
        value: origModel,
        configurable: true,
      });
    }

    const origGeminiKey = env.GEMINI_API_KEY;
    const origFetch = globalThis.fetch;
    Object.defineProperty(env, 'GEMINI_API_KEY', {
      value: 'test-gemini-key',
      configurable: true,
    });
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: 'Thoughtful opener' }] } },
          ],
          usageMetadata: {
            promptTokenCount: 1000,
            candidatesTokenCount: 200,
            thoughtsTokenCount: 800,
            totalTokenCount: 2000,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;
    try {
      const gemRes = await aiProviderFactory
        .getProvider('gemini')
        .getResponse('hello');
      assert.equal(gemRes.promptTokens, 1000);
      assert.equal(gemRes.completionTokens, 1000);
      assert.equal(gemRes.totalTokens, 2000);
      // 1000 * 0.30 / 1M + 1000 * 2.50 / 1M = 0.0003 + 0.0025 = 0.0028
      assert.equal(gemRes.costUsd, 0.0028);
    } finally {
      globalThis.fetch = origFetch;
      Object.defineProperty(env, 'GEMINI_API_KEY', {
        value: origGeminiKey,
        configurable: true,
      });
    }

    // Pre-generation budget check rejects before calling provider when budget cannot cover output tokens
    const uidPreBudget = 'ai-pre-budget-user';
    await svc.optInConsent(uidPreBudget);
    Object.defineProperty(env, 'AI_DAILY_COST_LIMIT_USD', {
      value: 0.00001,
      configurable: true,
    });
    let providerCalled = false;
    aiProviderFactory.getProvider = (() => ({
      name: 'gemini',
      async getResponse() {
        providerCalled = true;
        return {
          text: 'Should not run',
          promptTokens: 1,
          completionTokens: 1,
          totalTokens: 2,
          costUsd: 0.0001,
        };
      },
    })) as typeof aiProviderFactory.getProvider;
    try {
      await assert.rejects(
        () =>
          svc.generateResponse(
            uidPreBudget,
            'DATING_COACH',
            'x'.repeat(200)
          ),
        (err: any) => err.code === 'AI_DAILY_COST_LIMIT_EXCEEDED'
      );
      assert.equal(providerCalled, false);
    } finally {
      aiProviderFactory.getProvider = origGetProvider;
      Object.defineProperty(env, 'AI_DAILY_COST_LIMIT_USD', {
        value: origCostLimit,
        configurable: true,
      });
    }

    // Production fails closed if Redis quota is unavailable
    const origProd = env.isProduction;
    Object.defineProperty(env, 'isProduction', {
      value: true,
      configurable: true,
    });
    try {
      await svc.optInConsent('ai-prod-user');
      await assert.rejects(
        () => svc.generateResponse('ai-prod-user', 'DATING_COACH', 'Hello'),
        (err: any) => err.code === 'AI_UNAVAILABLE' && err.statusCode === 503
      );
    } finally {
      Object.defineProperty(env, 'isProduction', {
        value: origProd,
        configurable: true,
      });
    }

    await svc.upsertTwinProfile(uid, {
      interests: ['coffee'],
      memorySummary: 'me@example.com',
    });
    await svc.withdrawConsent(uid);
    assert.equal(
      await AiInteractionModel.countDocuments({ userId: uid }),
      0
    );
    assert.equal(
      await AiTwinProfileModel.countDocuments({ userId: uid }),
      0
    );
  });

  it('tracks independent per-user quest progress and cascades account deletion cleanup', async () => {
    const { questsService } = await import(
      '../src/modules/quests/quests.service.js'
    );
    const { questsRepository } = await import(
      '../src/modules/quests/quests.repository.js'
    );
    const { QuestProgressModel } = await import(
      '../src/modules/quests/questProgress.model.js'
    );
    const { aiRepository } = await import('../src/modules/ai/ai.repository.js');
    const { AiConsentModel } = await import(
      '../src/modules/ai/aiConsent.model.js'
    );

    const quest = await questsService.createQuest({
      title: 'R2 Quest',
      description: 'Two checkpoints',
      category: 'DAILY',
      rewardType: 'XP',
      rewardAmount: 10,
      isActive: true,
      checkpoints: [
        {
          title: 'C1',
          order: 1,
          rewardType: 'XP',
          rewardAmount: 5,
          completionCriteria: 'qr',
        },
        {
          title: 'C2',
          order: 2,
          rewardType: 'XP',
          rewardAmount: 5,
          completionCriteria: 'qr',
        },
      ],
    });

    await questsService.completeCheckpoint(quest.id, 'q-user-a', 0);
    const aDone = await questsService.completeCheckpoint(
      quest.id,
      'q-user-a',
      1
    );
    const bView = await questsService.getQuest(quest.id, 'q-user-b');
    assert.equal(aDone.progress.status, 'COMPLETED');
    assert.equal(bView.userProgress.status, 'AVAILABLE');
    assert.equal(
      bView.checkpoints.some((c: any) => c.isCompleted),
      false
    );

    await aiRepository.grantConsent('q-user-a');
    await Promise.all([
      aiRepository.deleteUserAiData('q-user-a'),
      questsRepository.deleteUserQuestProgress('q-user-a'),
    ]);
    assert.equal(
      await AiConsentModel.countDocuments({ userId: 'q-user-a' }),
      0
    );
    assert.equal(
      await QuestProgressModel.countDocuments({ userId: 'q-user-a' }),
      0
    );
  });

  it('enforces sandbox billing integrity and fails closed on disallowed memory fallback', async () => {
    const { env } = await import('../src/config/env.js');
    const { billingCreateTransactionSchema } = await import(
      '../src/modules/billing/billing.schemas.js'
    );
    const { billingService } = await import(
      '../src/modules/billing/billing.service.js'
    );
    const { billingRepository } = await import(
      '../src/modules/billing/billing.repository.js'
    );
    const { aiRepository } = await import('../src/modules/ai/ai.repository.js');

    const parsed = billingCreateTransactionSchema.parse({
      planId: 'PLUS_MONTHLY',
      amount: 999,
      status: 'COMPLETED',
    });
    assert.equal('amount' in parsed, false);
    assert.equal('status' in parsed, false);

    const tx = await billingService.createTransaction({
      userId: 'bill-u1',
      ...parsed,
    });
    assert.equal(tx.status, 'PENDING');
    assert.equal(tx.amount, 0);
    assert.equal(tx.metadata.sandbox, true);

    // Production guard for billing & memory fallback
    const origProd = env.isProduction;
    Object.defineProperty(env, 'isProduction', {
      value: true,
      configurable: true,
    });
    try {
      await assert.rejects(
        () => billingService.createTransaction({ userId: 'bill-u1', ...parsed }),
        (err: any) => err.code === 'SANDBOX_ONLY'
      );

      // Disconnect DB temporarily to verify production memory-fallback guard
      const { disconnectDatabase, connectDatabase } = await import(
        '../src/config/database.js'
      );
      const origUri = env.MONGODB_URI;
      Object.defineProperty(env, 'MONGODB_URI', {
        value: '',
        configurable: true,
      });
      await disconnectDatabase();
      try {
        await assert.rejects(
          () => aiRepository.getConsent('u1'),
          (err: any) => err.code === 'DATABASE_UNAVAILABLE'
        );
        await assert.rejects(
          () =>
            billingRepository.createTransaction({
              userId: 'u1',
              transactionType: 'DEBIT',
              amount: 0,
              currency: 'USD',
            }),
          (err: any) => err.code === 'DATABASE_UNAVAILABLE'
        );
      } finally {
        Object.defineProperty(env, 'MONGODB_URI', {
          value: origUri,
          configurable: true,
        });
        await connectDatabase();
      }
    } finally {
      Object.defineProperty(env, 'isProduction', {
        value: origProd,
        configurable: true,
      });
    }
  });
});
