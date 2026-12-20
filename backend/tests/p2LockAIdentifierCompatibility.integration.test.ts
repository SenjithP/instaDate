import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { isValidMongoMatchId, matchesRepository } from '../src/modules/matches/matches.repository.js';
import { ensureActiveMatch } from '../src/modules/matches/matches.service.js';
import { MatchModel } from '../src/modules/matches/match.model.js';
import { chatService } from '../src/modules/chat/chat.service.js';
import { ForbiddenError, NotFoundError, BadRequestError } from '../src/utils/errors.js';

let mongod: MongoMemoryServer | null = null;

describe('P2-LOCK-A Correction A — Conversation Identifier Compatibility (MongoDB)', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await MatchModel.init();
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  it('validates strict 24-hex MongoDB ObjectIds', () => {
    assert.equal(isValidMongoMatchId(new mongoose.Types.ObjectId().toString()), true);
    assert.equal(isValidMongoMatchId('507f1f77bcf86cd799439011'), true);
    assert.equal(isValidMongoMatchId('550e8400-e29b-41d4-a716-446655440000'), false);
    assert.equal(isValidMongoMatchId('match-legacy-123'), false);
    assert.equal(isValidMongoMatchId('invalid@id'), false);
    assert.equal(isValidMongoMatchId(''), false);
  });

  it('returns null/no-op at repository boundary without CastError for unsupported IDs', async () => {
    const unsupportedIds = [
      '550e8400-e29b-41d4-a716-446655440000',
      'match-legacy-001',
      'match_123',
      'not-an-id',
      'invalid@id',
      '',
    ];

    for (const badId of unsupportedIds) {
      assert.equal(await matchesRepository.findById(badId), null);
      assert.equal(await matchesRepository.updateStatus(badId, 'CONFIRMED'), null);
      assert.equal(await matchesRepository.updateStatusIfActive(badId, 'CONFIRMED'), null);
      await matchesRepository.markFirstMessageSent(badId);
      assert.equal(await matchesRepository.unmatch(badId, 'u-1'), null);
      assert.equal(await matchesRepository.updateLocationConsent(badId, 'u-1', true), null);
    }
  });

  it('returns MATCH_NOT_FOUND (404) instead of CastError (500) for nonexistent ObjectId, UUID, and legacy IDs', async () => {
    const cases = [
      new mongoose.Types.ObjectId().toString(),
      '550e8400-e29b-41d4-a716-446655440000',
      'match-legacy-001',
      'not-a-valid-match',
    ];

    for (const id of cases) {
      await assert.rejects(
        () => ensureActiveMatch(id, 'user-a'),
        (err: unknown) =>
          err instanceof NotFoundError &&
          err.statusCode === 404 &&
          err.code === 'MATCH_NOT_FOUND'
      );

      await assert.rejects(
        () => chatService.getMessages('user-a', id, { limit: 20 }),
        (err: unknown) =>
          err instanceof NotFoundError &&
          err.statusCode === 404 &&
          err.code === 'MATCH_NOT_FOUND'
      );
    }
  });

  it('preserves valid active MongoDB match access, participant authorization, and unmatched rejection', async () => {
    const { match } = await matchesRepository.createOrGetMatchWithStatus('user-p1', 'user-p2');

    // Authorized participant succeeds
    const loaded = await ensureActiveMatch(match.id, 'user-p1');
    assert.equal(loaded.id, match.id);
    const msgs = await chatService.getMessages('user-p1', match.id, { limit: 20 });
    assert.ok(Array.isArray(msgs.messages));

    // Unauthorized account gets 403 FORBIDDEN
    await assert.rejects(
      () => ensureActiveMatch(match.id, 'user-outsider'),
      (err: unknown) =>
        err instanceof ForbiddenError &&
        err.statusCode === 403 &&
        err.code === 'FORBIDDEN'
    );

    // Unmatched match gets 400 MATCH_UNMATCHED
    await matchesRepository.unmatch(match.id, 'user-p1');
    await assert.rejects(
      () => ensureActiveMatch(match.id, 'user-p1'),
      (err: unknown) =>
        err instanceof BadRequestError &&
        err.statusCode === 400 &&
        err.code === 'MATCH_UNMATCHED'
    );
  });
});
