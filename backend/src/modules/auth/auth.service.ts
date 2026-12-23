import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import jwt, { type SignOptions } from 'jsonwebtoken';
import {
  disconnectAllUserSockets,
  disconnectSessionSockets,
} from '../../realtime/socket.js';
import { cache } from '../../config/cache.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  generateOpaqueToken,
  generateOtpCode,
  hashPassword,
  sha256,
  timingSafeEqualHex,
  verifyPassword,
} from '../../utils/crypto.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../../utils/errors.js';
import type { UserRecord } from '../users/user.repository.js';
import { userRepository } from '../users/user.repository.js';
import { userService, type PublicUserProfile } from '../users/user.service.js';
import { authRepository } from './auth.repository.js';
import { isSessionInvalidatedByPasswordReset } from './sessionAuthz.js';
import { getEmailProvider } from './providers/email.provider.js';
import { verifyAppleIdToken, verifyGoogleIdToken } from './providers/google.provider.js';
import { getWhatsAppProvider } from './providers/whatsapp.provider.js';
import { getPhoneProvider } from './providers/phone.provider.js';

export interface RequestMeta {
  userAgent?: string;
  ipAddress?: string;
}

export interface AuthResponse {
  user: PublicUserProfile;
  tokens: {
    accessToken: string;
    refreshToken: string;
    tokenType: 'Bearer';
    expiresIn: string;
  };
}

const OTP_TTL_MS = 5 * 60_000;
const OTP_RESEND_COOLDOWN_MS = 30_000;
const pendingOtpIssues = new Set<string>();

async function issueOtpChallenge(input: Parameters<typeof authRepository.createChallenge>[0] & {
  channel: 'email' | 'whatsapp' | 'phone_sms';
}) {
  const key = input.channel + ':' + input.target;
  const cooldown = () => new TooManyRequestsError(
    'Please wait before requesting another code.', 'OTP_RESEND_COOLDOWN'
  );
  // Serialize the read and issue on this worker, even for overlapping requests.
  if (pendingOtpIssues.has(key)) throw cooldown();
  pendingOtpIssues.add(key);
  try {
    const latest = await authRepository.findLatestChallengeCreatedAt(input.channel, input.target);
    if (latest && Date.now() - latest.getTime() < OTP_RESEND_COOLDOWN_MS) throw cooldown();
    if (!(await authRepository.reserveIssuance(input.channel, input.target, OTP_RESEND_COOLDOWN_MS))) {
      throw cooldown();
    }
    return await authRepository.createChallenge(input);
  } finally {
    pendingOtpIssues.delete(key);
  }
}

// Configurable reset link lifetime via validated env (default 15 minutes)
const PASSWORD_RESET_TTL_MS = env.PASSWORD_RESET_TTL_MINUTES * 60_000;
const PASSWORD_RESET_COOLDOWN_MS = 30_000;
const passwordResetCooldowns = new Map<string, number>();
const inFlightPasswordResets = new Set<string>();

function pruneExpiredPasswordResetCooldowns(nowMs: number): void {
  for (const [key, ts] of passwordResetCooldowns) {
    if (nowMs - ts >= PASSWORD_RESET_COOLDOWN_MS) {
      passwordResetCooldowns.delete(key);
    }
  }
}

export function clearPasswordResetCooldownsForTests(): void {
  passwordResetCooldowns.clear();
}

async function verifyOtpChallenge(
  channel: 'whatsapp' | 'email' | 'phone_sms' | 'password_reset',
  target: string,
  code: string
): Promise<void> {
  // Always enforce the authoritative issued challenge lifecycle — no mock bypass.
  const challenge = await authRepository.findLatestActiveChallenge(channel, target);
  if (!challenge) {
    throw new BadRequestError(
      'Verification code expired or not requested',
      'OTP_EXPIRED_OR_MISSING'
    );
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    await authRepository.consumeChallenge(challenge.id);
    throw new TooManyRequestsError(
      'Too many failed verification attempts. Request a new code.',
      'OTP_MAX_ATTEMPTS'
    );
  }

  const incomingHash = sha256(code);
  if (!timingSafeEqualHex(incomingHash, challenge.codeHash)) {
    const updated = await authRepository.incrementChallengeAttemptsAtomically(challenge.id);
    if (!updated || updated.attempts >= updated.maxAttempts) {
      throw new TooManyRequestsError(
        'Too many failed verification attempts. Request a new code.',
        'OTP_MAX_ATTEMPTS'
      );
    }
    throw new UnauthorizedError('Invalid verification code', 'INVALID_OTP');
  }

  // Atomic conditional consumption guarantees exactly one concurrent winner
  const consumed = await authRepository.consumeChallengeAtomically(
    challenge.id,
    incomingHash,
    new Date()
  );
  if (!consumed) {
    throw new BadRequestError(
      'Verification code has already been used or expired',
      'OTP_EXPIRED_OR_MISSING'
    );
  }
}

function getRefreshExpiryDate(): Date {
  return new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60_000);
}

async function issueAuthSession(
  user: UserRecord,
  meta: RequestMeta,
  existingFamilyId?: string
): Promise<AuthResponse> {
  if (!user.isActive) {
    throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
  }

  const familyId = existingFamilyId ?? randomUUID();
  const refreshToken = generateOpaqueToken(40);
  const tokenHash = sha256(refreshToken);

  const session = await authRepository.createSession({
    userId: user.id,
    tokenHash,
    familyId,
    ...(meta.userAgent ? { userAgent: meta.userAgent } : {}),
    ...(meta.ipAddress ? { ipAddress: meta.ipAddress } : {}),
    expiresAt: getRefreshExpiryDate(),
  });

  const expiresIn = env.JWT_ACCESS_TTL as Exclude<SignOptions['expiresIn'], undefined>;

  const accessToken = jwt.sign(
    {
      sub: user.id,
      sid: session.id,
      providers: user.providers,
      type: 'access',
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn }
  );

  return {
    user: userService.toPublicProfile(user),
    tokens: {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: env.JWT_ACCESS_TTL,
    },
  };
}

const REFRESH_RECOVERY_TTL_SECONDS = 15;

function getRefreshRecoveryCacheKey(tokenHash: string): string {
  return `auth:refresh:recovery:${tokenHash}`;
}

export const authService = {
  async registerWithEmail(
    input: { email: string; password: string; displayName?: string },
    meta: RequestMeta
  ): Promise<AuthResponse> {
    const existing = await userRepository.findByEmailWithPassword(input.email);
    if (existing) {
      if (!existing.passwordHash && existing.providers.includes('google')) {
        throw new ConflictError(
          'This email is already registered with Google. Please continue with Google.',
          'ACCOUNT_EXISTS_WITH_PROVIDER',
          { providers: existing.providers }
        );
      }
      throw new ConflictError(
        'An account with this email already exists',
        'EMAIL_ALREADY_REGISTERED'
      );
    }

    const passwordHash = await hashPassword(input.password);
    const user = await userRepository.create({
      email: input.email,
      emailVerified: env.isMockMode,
      passwordHash,
      ...(input.displayName ? { displayName: input.displayName } : {}),
      providers: ['email'],
    });

    await userService.invalidateProfileCache(user.id);
    return issueAuthSession(user, meta);
  },

  async loginWithEmail(
    input: { email: string; password: string },
    meta: RequestMeta
  ): Promise<AuthResponse> {
    const user = await userRepository.findByEmailWithPassword(input.email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (!user.passwordHash) {
      throw new UnauthorizedError(
        'This account uses social sign-in. Please continue with Google or WhatsApp.',
        'PASSWORD_NOT_SET'
      );
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const updated =
      (await userRepository.updateById(user.id, { lastLoginAt: new Date() })) ?? user;
    await userService.invalidateProfileCache(user.id);
    return issueAuthSession(updated, meta);
  },

  async signInWithApple(input: { idToken: string }, meta: RequestMeta): Promise<AuthResponse> {
    const identity = await verifyAppleIdToken(input.idToken);
    let user = await userRepository.findByAppleId(identity.appleId);
    if (!user) {
      // Never merge identities solely because an email address matches.
      if (await userRepository.findByEmail(identity.email)) {
        throw new ConflictError('Please use the original sign-in method for this email.', 'EMAIL_ALREADY_EXISTS');
      }
      user = await userRepository.create({ ...identity, emailVerified: true, providers: ['apple'] });
    }
    return issueAuthSession(user, meta);
  },

  async signInWithGoogle(
    input: { idToken: string },
    meta: RequestMeta
  ): Promise<AuthResponse> {
    const googleProfile = await verifyGoogleIdToken(input.idToken);
    if (!googleProfile.emailVerified) {
      throw new UnauthorizedError(
        'Google account email must be verified',
        'EMAIL_NOT_VERIFIED'
      );
    }

    let user = await userRepository.findByGoogleIdOrEmail(
      googleProfile.googleId,
      googleProfile.email
    );

    if (user) {
      if (user.googleId && user.googleId !== googleProfile.googleId) {
        throw new ConflictError(
          'Email is already linked to a different Google account',
          'PROVIDER_LINK_CONFLICT'
        );
      }

      const providers = [...new Set([...user.providers, 'google' as const])];
      user =
        (await userRepository.updateById(user.id, {
          googleId: googleProfile.googleId,
          emailVerified: true,
          ...(googleProfile.displayName && !user.displayName
            ? { displayName: googleProfile.displayName }
            : {}),
          ...(googleProfile.avatarUrl && !user.avatarUrl
            ? { avatarUrl: googleProfile.avatarUrl }
            : {}),
          providers,
          lastLoginAt: new Date(),
        })) ?? user;
    } else {
      user = await userRepository.create({
        email: googleProfile.email,
        emailVerified: true,
        googleId: googleProfile.googleId,
        ...(googleProfile.displayName ? { displayName: googleProfile.displayName } : {}),
        ...(googleProfile.avatarUrl ? { avatarUrl: googleProfile.avatarUrl } : {}),
        providers: ['google'],
      });
    }

    await userService.invalidateProfileCache(user.id);
    return issueAuthSession(user, meta);
  },

  async requestEmailOtp(input: { email: string }): Promise<{
    sent: boolean;
    expiresInSeconds: number;
    mockMode?: boolean;
    challengeId: string;
    channel: string;
  }> {
    const code = env.isMockMode && !env.hasSmtp ? env.MOCK_OTP_CODE : generateOtpCode();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    const challenge = await issueOtpChallenge({
      channel: 'email',
      target: input.email,
      codeHash: sha256(code),
      expiresAt,
      maxAttempts: 5,
    });

    await getEmailProvider().sendOtp(input.email, code);

    return {
      sent: true,
      expiresInSeconds: OTP_TTL_MS / 1000,
      challengeId: challenge.id,
      channel: 'EMAIL',
      ...(env.isMockMode && !env.hasSmtp ? { mockMode: true } : {}),
    };
  },

  async verifyEmailOtp(
    input: { email: string; code: string },
    meta: RequestMeta
  ): Promise<AuthResponse> {
    await verifyOtpChallenge('email', input.email, input.code);

    let user = await userRepository.findByEmailWithPassword(input.email);
    if (user) {
      const providers = [...new Set([...user.providers, 'email' as const])];
      user =
        (await userRepository.updateById(user.id, {
          emailVerified: true,
          providers,
          lastLoginAt: new Date(),
        })) ?? user;
    } else {
      user = await userRepository.create({
        email: input.email,
        emailVerified: true,
        providers: ['email'],
      });
    }

    await userService.invalidateProfileCache(user.id);
    return issueAuthSession(user, meta);
  },

  async requestWhatsAppOtp(input: { phone: string }): Promise<{
    sent: boolean;
    expiresInSeconds: number;
    mockMode?: boolean;
    challengeId: string;
    channel: string;
  }> {
    const useMock = env.isMockMode && !env.hasWhatsApp;
    const code = useMock ? env.MOCK_OTP_CODE : generateOtpCode();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    const challenge = await issueOtpChallenge({
      channel: 'whatsapp',
      target: input.phone,
      codeHash: sha256(code),
      expiresAt,
      maxAttempts: 5,
    });

    await getWhatsAppProvider().sendOtp(input.phone, code);

    return {
      sent: true,
      expiresInSeconds: OTP_TTL_MS / 1000,
      challengeId: challenge.id,
      channel: 'WHATSAPP',
      ...(useMock ? { mockMode: true } : {}),
    };
  },

  async verifyWhatsAppOtp(
    input: { phone: string; code: string },
    meta: RequestMeta
  ): Promise<AuthResponse> {
    await verifyOtpChallenge('whatsapp', input.phone, input.code);

    let user = await userRepository.findByPhone(input.phone);
    if (user) {
      const providers = [...new Set([...user.providers, 'whatsapp' as const])];
      user =
        (await userRepository.updateById(user.id, {
          phoneVerified: true,
          providers,
          lastLoginAt: new Date(),
        })) ?? user;
    } else {
      user = await userRepository.create({
        phoneE164: input.phone,
        phoneVerified: true,
        providers: ['whatsapp'],
      });
    }

    await userService.invalidateProfileCache(user.id);
    return issueAuthSession(user, meta);
  },

  async requestPhoneOtp(input: { phone: string }): Promise<{
    sent: boolean;
    expiresInSeconds: number;
    mockMode?: boolean;
    challengeId: string;
    channel: string;
  }> {
    const useMock = env.isMockMode && !env.hasSms;
    const code = useMock ? env.MOCK_OTP_CODE : generateOtpCode();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    const challenge = await issueOtpChallenge({
      channel: 'phone_sms',
      target: input.phone,
      codeHash: sha256(code),
      expiresAt,
      maxAttempts: 5,
    });

    await getPhoneProvider().sendOtp(input.phone, code);

    return {
      sent: true,
      expiresInSeconds: OTP_TTL_MS / 1000,
      challengeId: challenge.id,
      channel: 'SMS',
      ...(useMock ? { mockMode: true } : {}),
    };
  },

  async verifyPhoneOtp(
    input: { phone: string; code: string },
    meta: RequestMeta
  ): Promise<AuthResponse> {
    await verifyOtpChallenge('phone_sms', input.phone, input.code);

    let user = await userRepository.findByPhone(input.phone);
    if (user) {
      const providers = [...new Set([...user.providers, 'phone' as const])];
      user =
        (await userRepository.updateById(user.id, {
          phoneVerified: true,
          providers,
          lastLoginAt: new Date(),
        })) ?? user;
    } else {
      user = await userRepository.create({
        phoneE164: input.phone,
        phoneVerified: true,
        providers: ['phone'],
      });
    }

    await userService.invalidateProfileCache(user.id);
    return issueAuthSession(user, meta);
  },

  async refreshSession(
    refreshToken: string,
    meta: RequestMeta
  ): Promise<AuthResponse> {
    const tokenHash = sha256(refreshToken);
    const existing = await authRepository.findSessionByTokenHash(tokenHash);
    if (!existing) {
      throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    if (existing.revoked) {
      if (!existing.rotated) {
        throw new UnauthorizedError('Session has been revoked or expired', 'SESSION_REVOKED');
      }
      const revokedAgoMs = existing.revokedAt
        ? Date.now() - existing.revokedAt.getTime()
        : Infinity;
      if (revokedAgoMs < REFRESH_RECOVERY_TTL_SECONDS * 1000) {
        const recovered = await cache
          .get<AuthResponse>(getRefreshRecoveryCacheKey(tokenHash))
          .catch(() => null);
        if (recovered && recovered.user?.id === existing.userId) {
          const [currentUser, pwdInvalidated, replacement] = await Promise.all([
            userRepository.findById(existing.userId),
            isSessionInvalidatedByPasswordReset(existing.userId, existing.createdAt),
            authRepository.findSessionByTokenHash(sha256(recovered.tokens.refreshToken)),
          ]);
          const replacementValid =
            Boolean(replacement) &&
            !replacement!.revoked &&
            replacement!.expiresAt > new Date();
          if (currentUser && currentUser.isActive && !pwdInvalidated && replacementValid) {
            return recovered;
          }
          await cache.del(getRefreshRecoveryCacheKey(tokenHash)).catch(() => {});
          if (!currentUser || !currentUser.isActive) {
            throw new UnauthorizedError('Account unavailable', 'ACCOUNT_UNAVAILABLE');
          }
          if (pwdInvalidated) {
            throw new UnauthorizedError('Session has been revoked or expired', 'SESSION_REVOKED');
          }
          throw new UnauthorizedError(
            'Refresh token reuse detected; session revoked',
            'TOKEN_REUSE_DETECTED'
          );
        }
        throw new ConflictError(
          'Refresh already in progress',
          'REFRESH_CONCURRENT'
        );
      }
      logger.warn(
        { userId: existing.userId, familyId: existing.familyId },
        'Refresh token reuse detected; revoking session family'
      );
      await cache.del(getRefreshRecoveryCacheKey(tokenHash)).catch(() => {});
      await authRepository.revokeSessionFamily(existing.familyId);
      throw new UnauthorizedError(
        'Refresh token reuse detected; session revoked',
        'TOKEN_REUSE_DETECTED'
      );
    }

    if (existing.expiresAt <= new Date()) {
      await authRepository.revokeSessionById(existing.id);
      throw new UnauthorizedError('Refresh token expired', 'REFRESH_TOKEN_EXPIRED');
    }

    if (await isSessionInvalidatedByPasswordReset(existing.userId, existing.createdAt)) {
      await authRepository.revokeSessionFamily(existing.familyId).catch(() => {});
      throw new UnauthorizedError('Session has been revoked or expired', 'SESSION_REVOKED');
    }

    const user = await userRepository.findById(existing.userId);
    if (!user || !user.isActive) {
      await authRepository.revokeSessionFamily(existing.familyId);
      throw new UnauthorizedError('Account unavailable', 'ACCOUNT_UNAVAILABLE');
    }

    const consumed = await authRepository.consumeSessionIfActive(existing.id);
    if (!consumed) {
      const latest = await authRepository.findSessionByTokenHash(tokenHash);
      if (!latest?.rotated) {
        throw new UnauthorizedError('Session has been revoked or expired', 'SESSION_REVOKED');
      }
      throw new ConflictError(
        'Refresh already in progress',
        'REFRESH_CONCURRENT'
      );
    }
    try {
      const nextSession = await issueAuthSession(user, meta, existing.familyId);
      await cache
        .set(getRefreshRecoveryCacheKey(tokenHash), nextSession, REFRESH_RECOVERY_TTL_SECONDS)
        .catch(() => {});
      return nextSession;
    } catch (err) {
      await authRepository.restoreConsumedSession(existing.id).catch(() => {});
      throw err;
    }
  },

  async logout(
    userId: string,
    refreshToken?: string,
    sessionId?: string
  ): Promise<void> {
    if (refreshToken) {
      const tokenHash = sha256(refreshToken);
      await cache.del(getRefreshRecoveryCacheKey(tokenHash)).catch(() => {});
      const existing = await authRepository.findSessionByTokenHash(tokenHash);
      if (existing && existing.userId === userId) {
        await authRepository.revokeSessionById(existing.id);
        return;
      }
    }
    if (sessionId) {
      const current = await authRepository.findSessionById(sessionId);
      if (current && current.userId === userId) {
        await authRepository.revokeSessionById(current.id);
        return;
      }
    }
  },

  async getUserSessions(
    userId: string,
    currentSessionId?: string
  ): Promise<{
    id: string;
    sessionId: string;
    deviceInfo: string;
    userAgent?: string;
    ipAddress?: string;
    createdAt: Date | null;
    lastActiveAt: Date | null;
    expiresAt: Date;
    isCurrent: boolean;
  }[]> {
    const sessions = await authRepository.getUserSessions(userId);
    return sessions.map((s) => ({
      id: s.id,
      sessionId: s.id,
      deviceInfo: s.userAgent ?? 'Unknown device',
      ...(s.userAgent ? { userAgent: s.userAgent } : {}),
      ...(s.ipAddress ? { ipAddress: s.ipAddress } : {}),
      // Truthful metadata only — never fabricate createdAt or lastActiveAt for legacy records
      createdAt: s.createdAt ?? null,
      lastActiveAt: s.lastActiveAt ?? null,
      expiresAt: s.expiresAt,
      isCurrent: Boolean(currentSessionId && s.id === currentSessionId),
    }));
  },

  async revokeOtherSessions(userId: string, currentSessionId: string): Promise<number> {
    const count = await authRepository.revokeOtherUserSessions(userId, currentSessionId);
    disconnectAllUserSockets(userId, currentSessionId);
    return count;
  },

  async revokeSession(
    userId: string,
    sessionId: string,
    currentSessionId?: string
  ): Promise<void> {
    if (currentSessionId && sessionId === currentSessionId) {
      throw new BadRequestError(
        'Cannot revoke your current session from device sessions. Use logout instead.',
        'CANNOT_REVOKE_CURRENT_SESSION'
      );
    }
    const success = await authRepository.revokeSessionByIdForUser(sessionId, userId);
    if (!success) {
      throw new NotFoundError('Session not found', 'SESSION_NOT_FOUND');
    }
    disconnectSessionSockets(sessionId);
  },

  async requestPasswordReset(input: { email: string }): Promise<{
    sent: boolean;
    message: string;
    expiresInSeconds: number;
  }> {
    const email = input.email.trim().toLowerCase();
    // Enforce uniform per-email cooldown for BOTH registered and unknown emails to prevent account enumeration
    const nowMs = Date.now();
    pruneExpiredPasswordResetCooldowns(nowMs);
    const lastRequestedAt = passwordResetCooldowns.get(email);
    if (lastRequestedAt && nowMs - lastRequestedAt < PASSWORD_RESET_COOLDOWN_MS) {
      throw new TooManyRequestsError(
        'Please wait before requesting another password reset link.',
        'RATE_LIMIT_EXCEEDED'
      );
    }
    passwordResetCooldowns.set(email, nowMs);

    const genericResponse = {
      sent: true,
      message: 'If an account matches that email, a password reset link has been sent.',
      expiresInSeconds: PASSWORD_RESET_TTL_MS / 1000,
    };

    const user = await userRepository.findByEmail(email);
    if (!user) {
      // Do not issue any reset token for unknown accounts; return identical public response
      return genericResponse;
    }

    const rawToken = generateOpaqueToken();
    const expiresAt = new Date(nowMs + PASSWORD_RESET_TTL_MS);

    await authRepository.supersedeActiveChallenges('password_reset', email);
    await authRepository.createChallenge({
      channel: 'password_reset',
      target: email,
      codeHash: sha256(rawToken),
      expiresAt,
      maxAttempts: 1,
    });

    const resetBase = env.PASSWORD_RESET_URL_BASE.trim();
    const separator = resetBase.includes('?') ? '&' : '?';
    const resetUrl = `${resetBase}${separator}token=${encodeURIComponent(rawToken)}`;

    try {
      await getEmailProvider().sendPasswordResetLink(email, resetUrl);
    } catch (err) {
      // Never leak account existence via SMTP failure status codes or log raw tokens/URLs
      logger.error(
        { email, errorName: err instanceof Error ? err.name : 'UnknownError' },
        'Failed to dispatch password reset email'
      );
    }

    return genericResponse;
  },

  async validatePasswordResetToken(token: string): Promise<{ valid: true }> {
    const tokenHash = sha256(token);
    const active = await authRepository.findActivePasswordResetByHash(tokenHash);
    if (!active) {
      throw new BadRequestError(
        'This password reset link is invalid, expired, or has already been used.',
        'RESET_TOKEN_INVALID_OR_EXPIRED'
      );
    }
    return { valid: true };
  },

  async resetPassword(
    input: {
      token: string;
      password?: string;
      newPassword?: string;
      confirmPassword?: string;
    },
    _meta: RequestMeta
  ): Promise<{ reset: true; requiresSignIn: true }> {
    const nextPassword = input.password ?? input.newPassword ?? '';
    if (nextPassword.length < 8) {
      throw new BadRequestError('Password must be at least 8 characters', 'VALIDATION_ERROR');
    }
    if (input.confirmPassword !== undefined && input.confirmPassword !== nextPassword) {
      throw new BadRequestError('Passwords do not match', 'VALIDATION_ERROR');
    }

    const tokenHash = sha256(input.token);
    // In-process single-flight guard serializes concurrent calls on standalone MongoDB / mock mode
    if (inFlightPasswordResets.has(tokenHash)) {
      throw new BadRequestError(
        'This password reset link is currently being processed. Please try again.',
        'RESET_TOKEN_IN_PROGRESS'
      );
    }
    inFlightPasswordResets.add(tokenHash);

    let committedUserId: string | null = null;
    try {
      // 1. Non-consuming check BEFORE hashing/updating so pre-commit failures preserve the token
      const active = await authRepository.findActivePasswordResetByHash(tokenHash);
      if (!active) {
        throw new BadRequestError(
          'This password reset link is invalid, expired, or has already been used.',
          'RESET_TOKEN_INVALID_OR_EXPIRED'
        );
      }

      const user = await userRepository.findByEmailWithPassword(active.target);
      if (!user) {
        throw new UnauthorizedError('Invalid reset request', 'INVALID_RESET_REQUEST');
      }

      // 2. Hash password BEFORE consuming token
      const passwordHash = await hashPassword(nextPassword);
      const now = new Date();

      // 3. Revalidate, update password, consume token, and revoke sessions consistently.
      //    Detect genuine replica-set / mongos transaction support via topology command `hello`
      //    so configured standalone MongoDB NEVER attempts unsupported retryable writes / transactions.
      let canUseMongoTx = false;
      if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
        try {
          const hello = await mongoose.connection.db.admin().command({ hello: 1 });
          canUseMongoTx = Boolean(hello?.setName || hello?.msg === 'isdbgrid');
        } catch {
          canUseMongoTx = false;
        }
      }

      if (canUseMongoTx) {
        const session = await mongoose.startSession();
        try {
          await session.withTransaction(async () => {
            const { AuthChallengeModel } = await import('./authChallenge.model.js');
            const { RefreshSessionModel } = await import('./refreshSession.model.js');
            const { UserModel } = await import('../users/user.model.js');

            const consumedDoc = await AuthChallengeModel.findOneAndUpdate(
              {
                channel: 'password_reset',
                codeHash: tokenHash,
                consumed: false,
                expiresAt: { $gt: now },
                $expr: { $lt: ['$attempts', '$maxAttempts'] },
              },
              { $set: { consumed: true } },
              { session, returnDocument: 'after' }
            ).lean();
            if (!consumedDoc) {
              throw new BadRequestError(
                'This password reset link is invalid, expired, or has already been used.',
                'RESET_TOKEN_INVALID_OR_EXPIRED'
              );
            }

            const updatedDoc = await UserModel.findByIdAndUpdate(
              user.id,
              { $set: { passwordHash, lastLoginAt: now, credentialsRevokedAt: now } },
              { session, returnDocument: 'after' }
            );
            if (!updatedDoc) {
              throw new UnauthorizedError('Failed to update password', 'INTERNAL_ERROR');
            }

            await RefreshSessionModel.updateMany(
              { userId: user.id, revoked: false },
              { $set: { revoked: true, revokedAt: now } },
              { session }
            );
          });
          committedUserId = user.id;
        } finally {
          await session.endSession();
        }
      } else {
        // Standalone MongoDB / mock mode path:
        // 1. Re-check token is active
        const stillActive = await authRepository.findActivePasswordResetByHash(tokenHash, now);
        if (!stillActive) {
          throw new BadRequestError(
            'This password reset link is invalid, expired, or has already been used.',
            'RESET_TOKEN_INVALID_OR_EXPIRED'
          );
        }

        // Capture any prior account-level credentialsRevokedAt BEFORE mutating so rollback
        // on token-consume failure NEVER erases an earlier security invalidation boundary (FG-01).
        let previousCredentialsRevokedAt: Date | null = null;
        if (mongoose.connection.readyState === 1) {
          const { UserModel } = await import('../users/user.model.js');
          const priorDoc = await UserModel.findById(user.id)
            .select('credentialsRevokedAt')
            .lean();
          previousCredentialsRevokedAt =
            (priorDoc as { credentialsRevokedAt?: Date } | null)?.credentialsRevokedAt ?? null;
        }

        // 2. Atomically update passwordHash AND credentialsRevokedAt together on User.
        //    This immediately invalidates all prior sessions at the User level even if
        //    bulk RefreshSession revocation throws afterward.
        const updatedUser = await userRepository.updateById(user.id, {
          passwordHash,
          lastLoginAt: now,
          ...( { credentialsRevokedAt: now } as Record<string, unknown> ),
        });
        if (!updatedUser) {
          throw new UnauthorizedError('Failed to update password', 'INTERNAL_ERROR');
        }

        // 3. Consume reset token — on ANY false result OR thrown exception, conditionally
        //    revert ONLY if our write is still the latest (never clobber a concurrent reset),
        //    and ALWAYS preserve any prior credentialsRevokedAt boundary (FG-01).
        let consumed: { target: string } | null = null;
        let consumeErr: unknown = null;
        try {
          consumed = await authRepository.consumePasswordResetByHashAtomically(tokenHash, now);
        } catch (err) {
          consumeErr = err;
        }

        if (!consumed) {
          if (user.passwordHash !== undefined) {
            if (mongoose.connection.readyState === 1) {
              const { UserModel } = await import('../users/user.model.js');
              const restoreUpdate = previousCredentialsRevokedAt
                ? {
                    $set: {
                      passwordHash: user.passwordHash,
                      credentialsRevokedAt: previousCredentialsRevokedAt,
                    },
                  }
                : {
                    $set: { passwordHash: user.passwordHash },
                    $unset: { credentialsRevokedAt: '' },
                  };
              await UserModel.updateOne(
                { _id: user.id, credentialsRevokedAt: now },
                restoreUpdate
              ).catch(() => {});
            } else {
              await userRepository
                .updateById(user.id, { passwordHash: user.passwordHash })
                .catch(() => {});
            }
          }
          if (consumeErr) throw consumeErr;
          throw new BadRequestError(
            'This password reset link is invalid, expired, or has already been used.',
            'RESET_TOKEN_INVALID_OR_EXPIRED'
          );
        }

        // 4. Bulk revoke RefreshSession rows — non-fatal if it throws because
        //    credentialsRevokedAt is already durably committed on the User document.
        try {
          await authRepository.revokeAllUserSessions(user.id);
        } catch (err) {
          logger.warn(
            { err, userId: user.id },
            'Non-fatal RefreshSession bulk revocation warning; credentialsRevokedAt enforces revocation'
          );
        }
        committedUserId = user.id;
      }

      // 4. Post-commit external effects (non-fatal if socket/cache cleanup throws)
      try {
        disconnectAllUserSockets(committedUserId);
      } catch (err) {
        logger.warn({ err, userId: committedUserId }, 'Non-fatal socket disconnect warning after password reset');
      }
      try {
        await userService.invalidateProfileCache(committedUserId);
      } catch (err) {
        logger.warn({ err, userId: committedUserId }, 'Non-fatal profile cache invalidation warning after password reset');
      }

      return { reset: true, requiresSignIn: true };
    } finally {
      inFlightPasswordResets.delete(tokenHash);
    }
  },
};
