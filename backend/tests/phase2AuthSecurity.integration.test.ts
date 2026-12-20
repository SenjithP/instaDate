import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { AuthChallengeModel } from '../src/modules/auth/authChallenge.model.js';
import { RefreshSessionModel } from '../src/modules/auth/refreshSession.model.js';
import { isValidCountryAwareE164, passwordResetSchema } from '../src/modules/auth/auth.schemas.js';
import {
  authService,
  clearPasswordResetCooldownsForTests,
} from '../src/modules/auth/auth.service.js';
import {
  clearLocalTestMailbox,
  getLocalTestMailbox,
} from '../src/modules/auth/providers/email.provider.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { authGuard } from '../src/middlewares/authGuard.js';
import { sha256 } from '../src/utils/crypto.js';

describe('Phase 2 Auth, OTP Security, Password Recovery & Session Revocation (isolated MongoDB)', () => {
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

  it('Stage 2B: country-aware phone validation rejects invalid short Indian number +9112345', () => {
    assert.equal(isValidCountryAwareE164('+9112345'), false);
    assert.equal(isValidCountryAwareE164('+911234567890'), false);
    assert.equal(isValidCountryAwareE164('+919876543210'), true);
    assert.equal(isValidCountryAwareE164('+14155552671'), true);
    assert.equal(isValidCountryAwareE164('+12345'), false);
  });

  it('Stage 2C/2D/2E: removes mock OTP bypass, enforces resend cooldown, and allows exactly 1 concurrent winner', async () => {
    const phone = '+919876543210';

    // Without an issued challenge, even the configured MOCK_OTP_CODE must be rejected
    await assert.rejects(
      () => authService.verifyPhoneOtp({ phone, code: env.MOCK_OTP_CODE }, {}),
      /expired or not requested/i
    );

    const initial = await Promise.allSettled([
      authService.requestPhoneOtp({ phone }), authService.requestPhoneOtp({ phone }),
    ]);
    assert.equal(initial.filter(r => r.status === 'fulfilled' && r.value.sent).length, 1);
    assert.equal(initial.filter(r => r.status === 'rejected' && r.reason.code === 'OTP_RESEND_COOLDOWN').length, 1);
    await assert.rejects(authService.requestPhoneOtp({ phone }), { code: 'OTP_RESEND_COOLDOWN' });

    // Concurrent valid verification against one challenge -> EXACTLY ONE winner
    const results = await Promise.allSettled([
      authService.verifyPhoneOtp({ phone, code: env.MOCK_OTP_CODE }, {}),
      authService.verifyPhoneOtp({ phone, code: env.MOCK_OTP_CODE }, {}),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);

    // Replay after consumption must be rejected
    await assert.rejects(
      () => authService.verifyPhoneOtp({ phone, code: env.MOCK_OTP_CODE }, {}),
      /expired or not requested/i
    );
  });

  it('Package B (P2-F01/F02/F03): secure reset link, uniform cooldown privacy, no raw token in DB, single-use concurrency, and NO auto-auth', async () => {
    clearLocalTestMailbox();
    clearPasswordResetCooldownsForTests();

    const email = `reset_${Date.now()}@example.com`;
    const unknownEmail = `unknown_${Date.now()}@example.com`;

    const registered = await authService.registerWithEmail(
      { email, password: 'OldPassword1!' },
      { userAgent: 'Device-Initial' }
    );

    // 1. Unknown vs known email MUST return identical public acknowledgment AND identical 429 cooldown
    const unknownAck1 = await authService.requestPasswordReset({ email: unknownEmail });
    const knownAck1 = await authService.requestPasswordReset({ email });
    assert.deepEqual(unknownAck1, knownAck1);
    assert.equal(unknownAck1.sent, true);

    await assert.rejects(
      () => authService.requestPasswordReset({ email: unknownEmail }),
      /wait/i,
      'Unknown email immediate repeat must be rate-limited identically'
    );
    await assert.rejects(
      () => authService.requestPasswordReset({ email }),
      /wait/i,
      'Known email immediate repeat must be rate-limited identically'
    );

    // 2. Local test mailbox captured reset link for known account ONLY (never unknown)
    const mailbox = getLocalTestMailbox();
    assert.equal(mailbox.length, 1);
    assert.equal(mailbox[0]?.to, email);
    const resetUrl1 = mailbox[0]?.resetUrl ?? '';
    const token1 = new URL(resetUrl1).searchParams.get('token') ?? '';
    assert.ok(token1.length >= 16);

    // 3. Raw token MUST NOT be stored in DB — only SHA-256 digest
    const storedChallenge = await AuthChallengeModel.findOne({
      channel: 'password_reset',
      target: email,
    }).lean();
    assert.ok(storedChallenge);
    assert.notEqual(storedChallenge.codeHash, token1);
    assert.equal(storedChallenge.codeHash, sha256(token1));

    // 4. Schema rejects mismatched confirmPassword and accepts matching password
    assert.equal(
      passwordResetSchema.safeParse({
        token: token1,
        password: 'NewStrongPassword1!',
        confirmPassword: 'OtherPassword1!',
      }).success,
      false
    );
    assert.equal(
      passwordResetSchema.safeParse({
        token: token1,
        password: 'NewStrongPassword1!',
        confirmPassword: 'NewStrongPassword1!',
      }).success,
      true
    );

    // 5. Mismatch rejected at service level without consuming token
    await assert.rejects(
      () =>
        authService.resetPassword(
          {
            token: token1,
            password: 'NewStrongPassword1!',
            confirmPassword: 'WrongConfirm1!',
          },
          {}
        ),
      /do not match/i
    );

    // 6. Concurrent reset submissions -> EXACTLY ONE winner, NO auto-auth tokens returned
    const resetResults = await Promise.allSettled([
      authService.resetPassword(
        {
          token: token1,
          password: 'NewStrongPassword1!',
          confirmPassword: 'NewStrongPassword1!',
        },
        { userAgent: 'Device-Reset-1' }
      ),
      authService.resetPassword(
        {
          token: token1,
          password: 'AnotherStrongPassword2!',
          confirmPassword: 'AnotherStrongPassword2!',
        },
        { userAgent: 'Device-Reset-2' }
      ),
    ]);
    const winners = resetResults.filter((r) => r.status === 'fulfilled');
    assert.equal(winners.length, 1, 'Exactly one concurrent reset submission may succeed');
    const resetPayload = (winners[0] as PromiseFulfilledResult<{ reset: true; requiresSignIn: true }>).value;
    assert.deepEqual(resetPayload, { reset: true, requiresSignIn: true });
    assert.equal((resetPayload as any).tokens, undefined, 'Reset must NEVER auto-issue auth tokens');

    // 7. Old password rejected, new password accepted, pre-reset session rejected by authGuard
    await assert.rejects(() =>
      authService.loginWithEmail({ email, password: 'OldPassword1!' }, {})
    );
    const guardError = await new Promise<Error | null>((resolve) => {
      authGuard(
        { headers: { authorization: `Bearer ${registered.tokens.accessToken}` } } as any,
        {} as any,
        (err?: unknown) => resolve((err as Error) ?? null)
      );
    });
    assert.ok(guardError, 'Pre-reset access token must be rejected by authGuard');

    const relogin = await authService.loginWithEmail(
      { email, password: resetResults[0].status === 'fulfilled' ? 'NewStrongPassword1!' : 'AnotherStrongPassword2!' },
      { userAgent: 'Device-Relogin' }
    );
    assert.ok(relogin.tokens.accessToken);

    // 8. Replaying consumed reset token fails
    await assert.rejects(
      () => authService.resetPassword({ token: token1, password: 'ThirdPassword3!' }, {}),
      /invalid, expired, or has already been used/i
    );

    // 9. Superseded & expired tokens fail
    clearPasswordResetCooldownsForTests();
    clearLocalTestMailbox();
    await authService.requestPasswordReset({ email });
    const oldToken = new URL(getLocalTestMailbox()[0]?.resetUrl ?? '').searchParams.get('token') ?? '';
    clearPasswordResetCooldownsForTests();
    await authService.requestPasswordReset({ email });
    const freshToken = new URL(getLocalTestMailbox()[1]?.resetUrl ?? '').searchParams.get('token') ?? '';
    assert.notEqual(oldToken, freshToken);

    await assert.rejects(
      () => authService.resetPassword({ token: oldToken, password: 'SupersededAttempt1!' }, {}),
      /invalid, expired, or has already been used/i
    );

    // Expire freshToken manually and verify rejection at boundary
    await AuthChallengeModel.updateOne(
      { codeHash: sha256(freshToken) },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    await assert.rejects(
      () => authService.resetPassword({ token: freshToken, password: 'ExpiredAttempt1!' }, {}),
      /invalid, expired, or has already been used/i
    );
  });

  it('Stage 4 / Package C (P2-F07): aligned session contract, self-revocation protection, authoritative revocation & revoke-other-sessions', async () => {
    const email = `sess_${Date.now()}@example.com`;
    await authService.registerWithEmail({ email, password: 'Password123!' }, { userAgent: 'DevA' });

    const devA = await authService.loginWithEmail({ email, password: 'Password123!' }, { userAgent: 'Device A' });
    const devB = await authService.loginWithEmail({ email, password: 'Password123!' }, { userAgent: 'Device B' });
    const devC = await authService.loginWithEmail({ email, password: 'Password123!' }, { userAgent: 'Device C' });

    const listA = await authService.getUserSessions(devA.user.id);
    assert.ok(listA.length >= 3);
    const devASession = listA.find((s) => s.deviceInfo === 'Device A');
    const devBSession = listA.find((s) => s.deviceInfo === 'Device B');
    const devCSession = listA.find((s) => s.deviceInfo === 'Device C');
    assert.ok(devASession && devBSession && devCSession);
    assert.equal(devBSession.sessionId, devBSession.id);
    assert.ok(devBSession.createdAt instanceof Date);
    assert.ok(devBSession.lastActiveAt instanceof Date);

    // Server-side self-revocation protection
    await assert.rejects(
      () => authService.revokeSession(devA.user.id, devASession.id, devASession.id),
      /current session/i
    );

    // Cross-account revocation must fail
    const otherUserId = new mongoose.Types.ObjectId().toString();
    await assert.rejects(() => authService.revokeSession(otherUserId, devBSession.id));

    // Device A revokes Device B
    await authService.revokeSession(devA.user.id, devBSession.id, devASession.id);

    // Device B access token must now be rejected by authGuard
    const errB = await new Promise<Error | null>((resolve) => {
      authGuard(
        { headers: { authorization: `Bearer ${devB.tokens.accessToken}` } } as any,
        {} as any,
        (err?: unknown) => resolve((err as Error) ?? null)
      );
    });
    assert.ok(errB, 'Revoked Device B token must be rejected by authGuard');

    // Revoke all other sessions from Device A -> Device C revoked, Device A stays active
    const revokedOthers = await authService.revokeOtherSessions(devA.user.id, devASession.id);
    assert.ok(revokedOthers >= 1);

    const errC = await new Promise<Error | null>((resolve) => {
      authGuard(
        { headers: { authorization: `Bearer ${devC.tokens.accessToken}` } } as any,
        {} as any,
        (err?: unknown) => resolve((err as Error) ?? null)
      );
    });
    assert.ok(errC, 'Revoked Device C token must be rejected by authGuard');

    // Device A remains valid
    const errA = await new Promise<Error | null>((resolve) => {
      authGuard(
        { headers: { authorization: `Bearer ${devA.tokens.accessToken}` } } as any,
        {} as any,
        (err?: unknown) => resolve((err as Error) ?? null)
      );
    });
    assert.equal(errA, null, 'Device A must remain authorized');
  });
});
