import { randomUUID } from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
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
  TooManyRequestsError,
  UnauthorizedError,
} from '../../utils/errors.js';
import type { UserRecord } from '../users/user.repository.js';
import { userRepository } from '../users/user.repository.js';
import { userService, type PublicUserProfile } from '../users/user.service.js';
import { authRepository } from './auth.repository.js';
import { getEmailProvider } from './providers/email.provider.js';
import { verifyGoogleIdToken } from './providers/google.provider.js';
import { getWhatsAppProvider } from './providers/whatsapp.provider.js';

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

async function verifyOtpChallenge(
  channel: 'whatsapp' | 'email',
  target: string,
  code: string
): Promise<void> {
  const isChannelMock =
    channel === 'email'
      ? env.isMockMode && !env.hasSmtp
      : env.isMockMode && !env.hasWhatsApp;
  const isValidMockBypass = isChannelMock && code === env.MOCK_OTP_CODE;
  if (isValidMockBypass) return;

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
    await authRepository.incrementChallengeAttempts(challenge.id);
    throw new UnauthorizedError('Invalid verification code', 'INVALID_OTP');
  }

  await authRepository.consumeChallenge(challenge.id);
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
  }> {
    const code = env.isMockMode && !env.hasSmtp ? env.MOCK_OTP_CODE : generateOtpCode();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    await authRepository.createChallenge({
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
  }> {
    const useMock = env.isMockMode && !env.hasWhatsApp;
    const code = useMock ? env.MOCK_OTP_CODE : generateOtpCode();
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    await authRepository.createChallenge({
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
      const revokedAgoMs = existing.revokedAt
        ? Date.now() - existing.revokedAt.getTime()
        : Infinity;
      if (revokedAgoMs < 5_000) {
        throw new UnauthorizedError(
          'Refresh already in progress',
          'REFRESH_CONCURRENT'
        );
      }
      logger.warn(
        { userId: existing.userId, familyId: existing.familyId },
        'Refresh token reuse detected; revoking session family'
      );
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

    const user = await userRepository.findById(existing.userId);
    if (!user || !user.isActive) {
      await authRepository.revokeSessionFamily(existing.familyId);
      throw new UnauthorizedError('Account unavailable', 'ACCOUNT_UNAVAILABLE');
    }

    const consumed = await authRepository.consumeSessionIfActive(existing.id);
    if (!consumed) {
      throw new UnauthorizedError(
        'Refresh already in progress',
        'REFRESH_CONCURRENT'
      );
    }
    return issueAuthSession(user, meta, existing.familyId);
  },

  async logout(userId: string, refreshToken?: string): Promise<void> {
    if (refreshToken) {
      const existing = await authRepository.findSessionByTokenHash(sha256(refreshToken));
      if (existing && existing.userId === userId) {
        await authRepository.revokeSessionById(existing.id);
        return;
      }
    }
    await authRepository.revokeAllUserSessions(userId);
  },
};
