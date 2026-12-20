import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { AuthChallengeModel } from '../src/modules/auth/authChallenge.model.js';
import { RefreshSessionModel } from '../src/modules/auth/refreshSession.model.js';
import { authRepository } from '../src/modules/auth/auth.repository.js';
import {
  authService,
  clearPasswordResetCooldownsForTests,
} from '../src/modules/auth/auth.service.js';
import {
  clearLocalTestMailbox,
  getLocalTestMailbox,
} from '../src/modules/auth/providers/email.provider.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { authGuard } from '../src/middlewares/authGuard.js';
import { isSessionInvalidatedByPasswordReset } from '../src/modules/auth/sessionAuthz.js';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { datePlanRepository } from '../src/modules/dates/datePlan.repository.js';

describe('Phase 2 Final Closure — FINAL-01, FINAL-02 & FINAL-05 (isolated MongoDB)', () => {
  let mongod: MongoMemoryServer;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([
      UserModel.init(),
      RefreshSessionModel.init(),
      AuthChallengeModel.init(),
    ]);
  });

  after(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('FINAL-01 (FI-04/FI-08): failed password DB update preserves valid reset token for safe retry and keeps original password intact', async () => {
    clearLocalTestMailbox();
    clearPasswordResetCooldownsForTests();

    const email = `fi_retry_${Date.now()}@example.com`;
    const initial = await authService.registerWithEmail(
      { email, password: 'OriginalPassword1!' },
      { userAgent: 'Device-1' }
    );

    await authService.requestPasswordReset({ email });
    const resetUrl = getLocalTestMailbox()[0]?.resetUrl ?? '';
    const token = new URL(resetUrl).searchParams.get('token') ?? '';
    assert.ok(token.length >= 16);

    // Non-consuming validation (FINAL-02) can be called repeatedly without consuming token
    const v1 = await authService.validatePasswordResetToken(token);
    const v2 = await authService.validatePasswordResetToken(token);
    assert.deepEqual(v1, { valid: true });
    assert.deepEqual(v2, { valid: true });

    // Inject failure during UserModel.findByIdAndUpdate / updateById
    const origUpdateById = userRepository.updateById;
    const origFindByIdAndUpdate = UserModel.findByIdAndUpdate;
    (userRepository as any).updateById = async () => {
      throw new Error('Injected password write failure');
    };
    (UserModel as any).findByIdAndUpdate = async () => {
      throw new Error('Injected password write failure');
    };

    try {
      await assert.rejects(
        () => authService.resetPassword({ token, password: 'UpdatedPassword2!' }, {}),
        /Injected password write failure/
      );
    } finally {
      (userRepository as any).updateById = origUpdateById;
      (UserModel as any).findByIdAndUpdate = origFindByIdAndUpdate;
    }

    // Original password MUST still work; new password MUST fail; token MUST still be valid!
    const stillOld = await authService.loginWithEmail(
      { email, password: 'OriginalPassword1!' },
      {}
    );
    assert.ok(stillOld.tokens.accessToken);
    await assert.rejects(() =>
      authService.loginWithEmail({ email, password: 'UpdatedPassword2!' }, {})
    );
    const stillValid = await authService.validatePasswordResetToken(token);
    assert.deepEqual(stillValid, { valid: true });

    // Retry with the exact same reset link MUST now succeed and NOT auto-authenticate
    const retryRes = await authService.resetPassword(
      { token, password: 'UpdatedPassword2!' },
      {}
    );
    assert.deepEqual(retryRes, { reset: true, requiresSignIn: true });

    // After success: token cannot be validated or replayed, old password fails, new password succeeds, old session revoked
    await assert.rejects(() => authService.validatePasswordResetToken(token));
    await assert.rejects(() =>
      authService.resetPassword({ token, password: 'ThirdPassword3!' }, {})
    );
    await assert.rejects(() =>
      authService.loginWithEmail({ email, password: 'OriginalPassword1!' }, {})
    );
    const loginNew = await authService.loginWithEmail(
      { email, password: 'UpdatedPassword2!' },
      {}
    );
    assert.ok(loginNew.tokens.accessToken);

    const oldSession = await authRepository.findSessionById(
      (await RefreshSessionModel.findOne({ userId: initial.user.id }).sort({ createdAt: 1 }).lean())!._id.toString()
    );
    assert.equal(oldSession?.revoked, true);
  });

  it('FINAL-05: truthful session activity metadata, throttled updates, legacy null fallback, and revoked sessions never reactivate', async () => {
    const email = `meta_${Date.now()}@example.com`;
    const reg = await authService.registerWithEmail(
      { email, password: 'Password123!' },
      { userAgent: 'MetaDevice' }
    );

    const sessions = await authService.getUserSessions(reg.user.id);
    assert.equal(sessions.length, 1);
    const current = sessions[0]!;
    assert.ok(current.createdAt instanceof Date);
    assert.ok(current.lastActiveAt instanceof Date);

    // Immediate repeated touch is throttled (no excessive DB write)
    const throttled = await authRepository.touchSessionLastActive(current.id);
    assert.equal(throttled, false);

    // Legacy session with missing lastActiveAt returns null (NOT fabricated)
    await RefreshSessionModel.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(current.id) },
      { $unset: { lastActiveAt: '' } }
    );
    const legacySessions = await authService.getUserSessions(reg.user.id);
    assert.equal(legacySessions[0]?.lastActiveAt, null, 'Legacy session must report null rather than fabricated timestamp');

    // Legitimate activity updates lastActiveAt
    const touched = await authRepository.touchSessionLastActive(current.id);
    assert.equal(touched, true);
    const refreshedSessions = await authService.getUserSessions(reg.user.id);
    assert.ok(refreshedSessions[0]?.lastActiveAt instanceof Date);

    // Revoked session is NEVER updated/reactivated by activity tracking
    await authRepository.revokeSessionById(current.id);
    const afterRevokeTouch = await authRepository.touchSessionLastActive(current.id, 0);
    assert.equal(afterRevokeTouch, false);
  });

  it('P2-CLOSE-B (DB-07): exception during token consumption conditionally rolls back password so original password and token stay consistent', async () => {
    clearLocalTestMailbox();
    clearPasswordResetCooldownsForTests();

    const email = `db07_${Date.now()}@example.com`;
    await authService.registerWithEmail({ email, password: 'InitialPassword1!' }, {});
    await authService.requestPasswordReset({ email });
    const token = new URL(getLocalTestMailbox()[0]?.resetUrl ?? '').searchParams.get('token') ?? '';

    const origConsume = authRepository.consumePasswordResetByHashAtomically;
    (authRepository as any).consumePasswordResetByHashAtomically = async () => {
      throw new Error('Injected token consume exception');
    };
    try {
      await assert.rejects(
        () => authService.resetPassword({ token, password: 'RolledBackPassword2!' }, {}),
        /Injected token consume exception/
      );
    } finally {
      (authRepository as any).consumePasswordResetByHashAtomically = origConsume;
    }

    // Original password MUST still work; replacement password MUST fail; token MUST still be valid
    const stillOld = await authService.loginWithEmail({ email, password: 'InitialPassword1!' }, {});
    assert.ok(stillOld.tokens.accessToken);
    await assert.rejects(() =>
      authService.loginWithEmail({ email, password: 'RolledBackPassword2!' }, {})
    );
    const stillValid = await authService.validatePasswordResetToken(token);
    assert.deepEqual(stillValid, { valid: true });
  });

  it('P2-CLOSE-B (DB-08): exception during bulk RefreshSession revocation still invalidates prior access tokens immediately via credentialsRevokedAt', async () => {
    clearLocalTestMailbox();
    clearPasswordResetCooldownsForTests();

    const email = `db08_${Date.now()}@example.com`;
    const initial = await authService.registerWithEmail({ email, password: 'OldPassword1!' }, {});
    await authService.requestPasswordReset({ email });
    const token = new URL(getLocalTestMailbox()[0]?.resetUrl ?? '').searchParams.get('token') ?? '';

    const origRevokeAll = authRepository.revokeAllUserSessions;
    (authRepository as any).revokeAllUserSessions = async () => {
      throw new Error('Injected bulk revoke exception');
    };
    try {
      const res = await authService.resetPassword({ token, password: 'NewPassword2!' }, {});
      assert.deepEqual(res, { reset: true, requiresSignIn: true });
    } finally {
      (authRepository as any).revokeAllUserSessions = origRevokeAll;
    }

    // Pre-reset access token MUST be rejected by authGuard immediately via credentialsRevokedAt!
    const guardError = await new Promise<Error | null>((resolve) => {
      authGuard(
        { headers: { authorization: `Bearer ${initial.tokens.accessToken}` } } as any,
        {} as any,
        (err?: unknown) => resolve((err as Error) ?? null)
      );
    });
    assert.ok(guardError, 'Pre-reset access token must be rejected even if bulk revoke threw');

    // RC-02: pre-reset REFRESH token MUST also be rejected even if bulk revoke threw!
    await assert.rejects(
      () => authService.refreshSession(initial.tokens.refreshToken, {}),
      /revoked/i
    );

    // RC-02: shared Socket.IO handshake helper MUST report invalidated!
    const preResetSession = await RefreshSessionModel.findOne({ userId: initial.user.id })
      .sort({ createdAt: 1 })
      .lean();
    assert.equal(
      await isSessionInvalidatedByPasswordReset(initial.user.id, (preResetSession as any)?.createdAt),
      true
    );

    // Old password rejected, new password accepted
    await assert.rejects(() => authService.loginWithEmail({ email, password: 'OldPassword1!' }, {}));
    const relogin = await authService.loginWithEmail({ email, password: 'NewPassword2!' }, {});
    assert.ok(relogin.tokens.accessToken);
  });

  it('RC-01: concurrent DatePlan creation on identical legacySourceId returns the single winning canonical plan without raw E11000, while rejecting conflicting matchId', async () => {
    await DatePlanModel.init();
    const legacyId = `meetup-rc01-${Date.now()}`;
    const matchId = `match-rc01-${Date.now()}`;
    const users: [string, string] = ['user-a', 'user-b'];

    const payload = {
      matchId,
      users,
      proposerId: 'user-a',
      scheduledFor: new Date(Date.now() + 3600_000),
      activity: 'Coffee',
      venue: { provider: 'manual', externalId: 'v-1', name: 'Corner Cafe' },
      legacySource: 'meetups',
      legacySourceId: legacyId,
    };

    // 10 simultaneous calls competing for legacySourceId_1 MUST all resolve to the same canonical plan
    const results = await Promise.all(
      Array.from({ length: 10 }, () => datePlanRepository.createPlan(payload))
    );
    const uniqueIds = new Set(results.map((r) => r.id));
    assert.equal(uniqueIds.size, 1, 'All concurrent callers must receive the single canonical DatePlan ID');

    // Conflicting matchId for the same legacySourceId MUST still throw E11000
    await assert.rejects(
      () => datePlanRepository.createPlan({ ...payload, matchId: 'different-match-id' }),
      /duplicate key/i
    );
  });

  it('FG-01: subsequent failed password reset rollback preserves prior credentialsRevokedAt invalidation boundary', async () => {
    clearLocalTestMailbox();
    clearPasswordResetCooldownsForTests();

    const email = `fg01_${Date.now()}@example.com`;
    const s0 = await authService.registerWithEmail({ email, password: 'PasswordOne1!' }, {});

    // First successful reset establishes credentialsRevokedAt boundary
    await authService.requestPasswordReset({ email });
    const t1 = new URL(getLocalTestMailbox()[0]?.resetUrl ?? '').searchParams.get('token') ?? '';
    await authService.resetPassword({ token: t1, password: 'PasswordTwo2!' }, {});
    const afterFirstReset = await UserModel.findById(s0.user.id).select('credentialsRevokedAt').lean();
    const firstBoundary = (afterFirstReset as any)?.credentialsRevokedAt as Date | undefined;
    assert.ok(firstBoundary instanceof Date);

    // Second reset fails during token consumption — rollback MUST preserve firstBoundary!
    clearPasswordResetCooldownsForTests();
    clearLocalTestMailbox();
    await authService.requestPasswordReset({ email });
    const t2 = new URL(getLocalTestMailbox()[0]?.resetUrl ?? '').searchParams.get('token') ?? '';

    const origConsume = authRepository.consumePasswordResetByHashAtomically;
    (authRepository as any).consumePasswordResetByHashAtomically = async () => {
      throw new Error('Injected second-reset consume failure');
    };
    try {
      await assert.rejects(
        () => authService.resetPassword({ token: t2, password: 'PasswordThree3!' }, {}),
        /Injected second-reset consume failure/
      );
    } finally {
      (authRepository as any).consumePasswordResetByHashAtomically = origConsume;
    }

    const afterRollback = await UserModel.findById(s0.user.id).select('credentialsRevokedAt').lean();
    const restoredBoundary = (afterRollback as any)?.credentialsRevokedAt as Date | undefined;
    assert.ok(restoredBoundary instanceof Date, 'credentialsRevokedAt must NOT be unset on rollback');
    assert.equal(restoredBoundary.getTime(), firstBoundary.getTime(), 'Prior invalidation boundary must be preserved exactly');

    // Prior session s0 MUST still be rejected!
    assert.equal(
      await isSessionInvalidatedByPasswordReset(s0.user.id, new Date(firstBoundary.getTime() - 1000)),
      true
    );
    // PasswordTwo2! remains valid; PasswordThree3! fails
    const okLogin = await authService.loginWithEmail({ email, password: 'PasswordTwo2!' }, {});
    assert.ok(okLogin.tokens.accessToken);
    await assert.rejects(() => authService.loginWithEmail({ email, password: 'PasswordThree3!' }, {}));
  });

  it('FG-02: historical session lacking createdAt is allowed before reset but rejected once credentialsRevokedAt exists', async () => {
    const email = `fg02_${Date.now()}@example.com`;
    const reg = await authService.registerWithEmail({ email, password: 'HistPassword1!' }, {});

    // Before any password reset (no credentialsRevokedAt), missing createdAt remains allowed
    assert.equal(await isSessionInvalidatedByPasswordReset(reg.user.id, undefined), false);
    assert.equal(await isSessionInvalidatedByPasswordReset(reg.user.id, null), false);

    // After password reset establishes credentialsRevokedAt, missing createdAt MUST fail-safe to rejected!
    await UserModel.updateOne(
      { _id: reg.user.id },
      { $set: { credentialsRevokedAt: new Date() } }
    );
    assert.equal(await isSessionInvalidatedByPasswordReset(reg.user.id, undefined), true);
    assert.equal(await isSessionInvalidatedByPasswordReset(reg.user.id, null), true);
  });

  it('TC-BND-049: deterministic password-reset expiration boundary (before expiresAt, at expiresAt, after expiresAt)', async () => {
    clearLocalTestMailbox();
    clearPasswordResetCooldownsForTests();

    const email = `bnd049_${Date.now()}@example.com`;
    await authService.registerWithEmail({ email, password: 'BoundaryOld1!' }, {});
    await authService.requestPasswordReset({ email });
    const token = new URL(getLocalTestMailbox()[0]?.resetUrl ?? '').searchParams.get('token') ?? '';
    const tokenHash = (await import('../src/utils/crypto.js')).sha256(token);

    const exactExpiry = new Date();
    await AuthChallengeModel.updateOne(
      { codeHash: tokenHash },
      { $set: { expiresAt: exactExpiry } }
    );

    // 1. Immediately before expiresAt -> active
    const before = await authRepository.findActivePasswordResetByHash(
      tokenHash,
      new Date(exactExpiry.getTime() - 1)
    );
    assert.ok(before, 'Token must be valid 1ms before expiresAt');

    // 2. Exactly at expiresAt -> rejected (strict $gt)
    const atExact = await authRepository.findActivePasswordResetByHash(tokenHash, exactExpiry);
    assert.equal(atExact, null, 'Token must be expired exactly at expiresAt');

    // 3. Immediately after expiresAt -> rejected
    const after = await authRepository.findActivePasswordResetByHash(
      tokenHash,
      new Date(exactExpiry.getTime() + 1)
    );
    assert.equal(after, null, 'Token must be expired 1ms after expiresAt');
  });
});
