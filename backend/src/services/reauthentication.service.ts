import { createHash, randomInt, randomUUID } from 'node:crypto';
import { model, Schema } from 'mongoose';
import { isDatabaseEnabled } from '../config/database.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getEmailProvider } from '../modules/auth/providers/email.provider.js';
import { getPhoneProvider } from '../modules/auth/providers/phone.provider.js';
import { getWhatsAppProvider } from '../modules/auth/providers/whatsapp.provider.js';
import { userRepository } from '../modules/users/user.repository.js';
import { verifyPassword } from '../utils/crypto.js';

function hashToken(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
import {
  BadRequestError,
  ForbiddenError,
  UnauthorizedError,
} from '../utils/errors.js';

export type ReauthAction = 'EXPORT_DATA' | 'DELETE_ACCOUNT';

const REAUTH_TTL_SECONDS = 300;
const MAX_OTP_ATTEMPTS = 5;

interface ReauthRecordDoc {
  kind: 'OTP' | 'TOKEN';
  keyHash: string;
  userId: string;
  sessionId?: string;
  action: ReauthAction;
  codeHash?: string;
  attempts: number;
  expiresAt: Date;
}

const reauthRecordSchema = new Schema<ReauthRecordDoc>(
  {
    kind: { type: String, required: true, enum: ['OTP', 'TOKEN'] },
    keyHash: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    sessionId: { type: String },
    action: { type: String, required: true, enum: ['EXPORT_DATA', 'DELETE_ACCOUNT'] },
    codeHash: { type: String },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

reauthRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const ReauthRecordModel = model<ReauthRecordDoc>('ReauthRecord', reauthRecordSchema);

interface MemoryReauthOtp {
  codeHash: string;
  userId: string;
  action: ReauthAction;
  attempts: number;
  expiresAt: number;
}

interface MemoryReauthToken {
  userId: string;
  sessionId?: string;
  action: ReauthAction;
  expiresAt: number;
}

const memoryOtps = new Map<string, MemoryReauthOtp>();
const memoryTokens = new Map<string, MemoryReauthToken>();
const consumeLocks = new Map<string, Promise<void>>();

async function withConsumeLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = consumeLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => next);
  consumeLocks.set(key, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (consumeLocks.get(key) === chained) {
      consumeLocks.delete(key);
    }
  }
}

function getOtpKey(userId: string, action: ReauthAction): string {
  return `otp:${userId}:${action}`;
}

export async function requestReauthOtp(
  userId: string,
  action: ReauthAction
): Promise<{
  sent: boolean;
  channel: 'email' | 'phone';
  expiresInSeconds: number;
  devOtp?: string;
}> {
  const user = await userRepository.findByIdWithSecrets(userId);
  if (!user || !user.isActive || user.deletedAt) {
    throw new UnauthorizedError('Account unavailable', 'ACCOUNT_UNAVAILABLE');
  }

  const channel: 'email' | 'phone' = user.email ? 'email' : 'phone';
  if (channel === 'phone' && !user.phoneE164) {
    throw new BadRequestError(
      'No verified email or phone channel is available for reauthentication.',
      'REAUTH_CHANNEL_UNAVAILABLE'
    );
  }

  const code = String(randomInt(100000, 999999));
  const codeHash = hashToken(code);
  const expiresAt = new Date(Date.now() + REAUTH_TTL_SECONDS * 1000);
  const otpKey = getOtpKey(userId, action);

  if (isDatabaseEnabled()) {
    await ReauthRecordModel.findOneAndUpdate(
      { keyHash: otpKey },
      {
        $set: {
          kind: 'OTP',
          keyHash: otpKey,
          userId,
          action,
          codeHash,
          attempts: 0,
          expiresAt,
        },
      },
      { upsert: true, new: true }
    );
  } else {
    memoryOtps.set(otpKey, {
      codeHash,
      userId,
      action,
      attempts: 0,
      expiresAt: expiresAt.getTime(),
    });
  }

  try {
    if (channel === 'email' && user.email) {
      await getEmailProvider().sendOtp(user.email, code);
    } else if (user.phoneE164) {
      const preferWhatsApp =
        user.providers?.includes('whatsapp') || (env.hasWhatsApp && !env.hasSms);
      if (preferWhatsApp) {
        await getWhatsAppProvider().sendOtp(user.phoneE164, code);
      } else {
        await getPhoneProvider().sendOtp(user.phoneE164, code);
      }
    }
  } catch (err) {
    // Roll back challenge so failed delivery never leaves an unverified OTP active
    if (isDatabaseEnabled()) {
      await ReauthRecordModel.deleteOne({ keyHash: otpKey }).catch(() => {});
    } else {
      memoryOtps.delete(otpKey);
    }
    throw err;
  }

  logger.info(
    { userId, action, channel },
    'Delivered fresh reauthentication verification challenge'
  );

  return {
    sent: true,
    channel,
    expiresInSeconds: REAUTH_TTL_SECONDS,
    ...(env.NODE_ENV !== 'production' ? { devOtp: code } : {}),
  };
}

async function verifyAndConsumeOtp(
  userId: string,
  action: ReauthAction,
  otpCode: string
): Promise<void> {
  const otpKey = getOtpKey(userId, action);
  const providedHash = hashToken(otpCode.trim());
  const now = new Date();

  if (isDatabaseEnabled()) {
    const matched = await ReauthRecordModel.findOneAndDelete({
      kind: 'OTP',
      keyHash: otpKey,
      userId,
      action,
      codeHash: providedHash,
      attempts: { $lt: MAX_OTP_ATTEMPTS },
      expiresAt: { $gt: now },
    }).lean();

    if (matched) {
      return;
    }

    // Increment attempts while preserving the original expiresAt timestamp
    const existing = await ReauthRecordModel.findOneAndUpdate(
      {
        kind: 'OTP',
        keyHash: otpKey,
        userId,
        action,
        expiresAt: { $gt: now },
      },
      { $inc: { attempts: 1 } },
      { new: true }
    ).lean();

    if (!existing) {
      throw new ForbiddenError(
        'Verification code expired or not requested.',
        'REAUTH_OTP_EXPIRED'
      );
    }
    if (existing.attempts > MAX_OTP_ATTEMPTS) {
      await ReauthRecordModel.deleteOne({ _id: existing._id });
      throw new ForbiddenError(
        'Too many invalid verification attempts.',
        'REAUTH_OTP_LOCKED'
      );
    }
    throw new ForbiddenError('Invalid verification code.', 'INVALID_OTP');
  }

  await withConsumeLock(otpKey, async () => {
    const stored = memoryOtps.get(otpKey);
    if (!stored || stored.userId !== userId || stored.action !== action || stored.expiresAt <= Date.now()) {
      memoryOtps.delete(otpKey);
      throw new ForbiddenError(
        'Verification code expired or not requested.',
        'REAUTH_OTP_EXPIRED'
      );
    }
    if (stored.attempts >= MAX_OTP_ATTEMPTS) {
      memoryOtps.delete(otpKey);
      throw new ForbiddenError(
        'Too many invalid verification attempts.',
        'REAUTH_OTP_LOCKED'
      );
    }
    if (stored.codeHash !== providedHash) {
      stored.attempts += 1;
      if (stored.attempts >= MAX_OTP_ATTEMPTS) {
        memoryOtps.delete(otpKey);
      }
      throw new ForbiddenError('Invalid verification code.', 'INVALID_OTP');
    }
    memoryOtps.delete(otpKey);
  });
}

export async function issueReauthToken(
  userId: string,
  action: ReauthAction,
  credentials: {
    password?: string;
    otpCode?: string;
    googleIdToken?: string;
  },
  sessionId?: string
): Promise<{ reauthToken: string; expiresInSeconds: number; action: ReauthAction }> {
  const user = await userRepository.findByIdWithSecrets(userId);
  if (!user || !user.isActive || user.deletedAt) {
    throw new UnauthorizedError('Account unavailable', 'ACCOUNT_UNAVAILABLE');
  }

  if (user.passwordHash && credentials.password) {
    const valid = await verifyPassword(credentials.password, user.passwordHash);
    if (!valid) {
      throw new ForbiddenError('Incorrect password.', 'INVALID_PASSWORD');
    }
  } else if (credentials.otpCode) {
    await verifyAndConsumeOtp(userId, action, credentials.otpCode);
  } else if (user.passwordHash) {
    throw new ForbiddenError(
      'Password confirmation is required to proceed.',
      'PASSWORD_REQUIRED'
    );
  } else {
    throw new ForbiddenError(
      'Fresh OTP verification is required to proceed.',
      'REAUTH_OTP_REQUIRED'
    );
  }

  const reauthToken = randomUUID();
  const keyHash = hashToken(reauthToken);
  const expiresAt = new Date(Date.now() + REAUTH_TTL_SECONDS * 1000);

  if (isDatabaseEnabled()) {
    await ReauthRecordModel.create({
      kind: 'TOKEN',
      keyHash,
      userId,
      ...(sessionId ? { sessionId } : {}),
      action,
      attempts: 0,
      expiresAt,
    });
  } else {
    memoryTokens.set(keyHash, {
      userId,
      ...(sessionId ? { sessionId } : {}),
      action,
      expiresAt: expiresAt.getTime(),
    });
  }

  return {
    reauthToken,
    expiresInSeconds: REAUTH_TTL_SECONDS,
    action,
  };
}

export async function verifyAndConsumeReauthToken(
  userId: string,
  token: string | undefined,
  expectedAction: ReauthAction,
  sessionId?: string
): Promise<void> {
  if (!token || !token.trim()) {
    throw new ForbiddenError(
      'Fresh identity confirmation is required for this action.',
      'REAUTH_REQUIRED'
    );
  }

  const keyHash = hashToken(token.trim());
  const now = new Date();

  if (isDatabaseEnabled()) {
    const consumed = await ReauthRecordModel.findOneAndDelete({
      kind: 'TOKEN',
      keyHash,
      userId,
      action: expectedAction,
      expiresAt: { $gt: now },
      ...(sessionId
        ? { sessionId }
        : { $or: [{ sessionId: { $exists: false } }, { sessionId: null }] }),
    }).lean();

    if (!consumed) {
      throw new ForbiddenError(
        'Identity confirmation is invalid, expired, or for a different session/action.',
        'REAUTH_INVALID'
      );
    }
    return;
  }

  await withConsumeLock(keyHash, async () => {
    const stored = memoryTokens.get(keyHash);
    if (
      !stored ||
      stored.expiresAt <= Date.now() ||
      stored.userId !== userId ||
      stored.action !== expectedAction ||
      (stored.sessionId ?? undefined) !== (sessionId ?? undefined)
    ) {
      throw new ForbiddenError(
        'Identity confirmation is invalid, expired, or for a different session/action.',
        'REAUTH_INVALID'
      );
    }
    memoryTokens.delete(keyHash);
  });
}
