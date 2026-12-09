import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { AuthChallengeModel } from './authChallenge.model.js';
import { RefreshSessionModel } from './refreshSession.model.js';

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  userAgent?: string;
  ipAddress?: string;
  revoked: boolean;
  revokedAt?: Date;
  expiresAt: Date;
}

export interface ChallengeRecord {
  id: string;
  channel: 'whatsapp' | 'email';
  target: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  consumed: boolean;
  expiresAt: Date;
}

const mockSessions = new Map<string, SessionRecord>();
const mockChallenges = new Map<string, ChallengeRecord>();

export const authRepository = {
  async createSession(input: {
    userId: string;
    tokenHash: string;
    familyId: string;
    userAgent?: string;
    ipAddress?: string;
    expiresAt: Date;
  }): Promise<SessionRecord> {
    if (!isDatabaseEnabled()) {
      const record: SessionRecord = {
        id: randomUUID(),
        userId: input.userId,
        tokenHash: input.tokenHash,
        familyId: input.familyId,
        ...(input.userAgent ? { userAgent: input.userAgent } : {}),
        ...(input.ipAddress ? { ipAddress: input.ipAddress } : {}),
        revoked: false,
        expiresAt: input.expiresAt,
      };
      mockSessions.set(record.id, record);
      return record;
    }

    const doc = await RefreshSessionModel.create(input);
    return {
      id: doc._id.toString(),
      userId: doc.userId.toString(),
      tokenHash: doc.tokenHash,
      familyId: doc.familyId,
      ...(doc.userAgent ? { userAgent: doc.userAgent } : {}),
      ...(doc.ipAddress ? { ipAddress: doc.ipAddress } : {}),
      revoked: doc.revoked,
      ...(doc.revokedAt ? { revokedAt: doc.revokedAt } : {}),
      expiresAt: doc.expiresAt,
    };
  },

  async findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const s of mockSessions.values()) {
        if (s.tokenHash === tokenHash) return s;
      }
      return null;
    }
    const doc = await RefreshSessionModel.findOne({ tokenHash }).lean();
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      userId: doc.userId.toString(),
      tokenHash: doc.tokenHash,
      familyId: doc.familyId,
      ...(doc.userAgent ? { userAgent: doc.userAgent } : {}),
      ...(doc.ipAddress ? { ipAddress: doc.ipAddress } : {}),
      revoked: doc.revoked,
      ...(doc.revokedAt ? { revokedAt: doc.revokedAt } : {}),
      expiresAt: doc.expiresAt,
    };
  },

  async consumeSessionIfActive(sessionId: string): Promise<boolean> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || s.revoked) return false;
      s.revoked = true;
      s.revokedAt = now;
      return true;
    }
    const updated = await RefreshSessionModel.findOneAndUpdate(
      { _id: sessionId, revoked: false },
      { $set: { revoked: true, revokedAt: now } }
    ).lean();
    return Boolean(updated);
  },

  async revokeSessionById(sessionId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (s) {
        s.revoked = true;
        s.revokedAt = now;
      }
      return;
    }
    await RefreshSessionModel.updateOne(
      { _id: sessionId, revoked: false },
      { $set: { revoked: true, revokedAt: now } }
    );
  },

  async revokeSessionFamily(familyId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const s of mockSessions.values()) {
        if (s.familyId === familyId && !s.revoked) {
          s.revoked = true;
          s.revokedAt = now;
        }
      }
      return;
    }
    await RefreshSessionModel.updateMany(
      { familyId, revoked: false },
      { $set: { revoked: true, revokedAt: now } }
    );
  },

  async revokeAllUserSessions(userId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const s of mockSessions.values()) {
        if (s.userId === userId && !s.revoked) {
          s.revoked = true;
          s.revokedAt = now;
        }
      }
      return;
    }
    await RefreshSessionModel.updateMany(
      { userId, revoked: false },
      { $set: { revoked: true, revokedAt: now } }
    );
  },

  async createChallenge(input: {
    channel: 'whatsapp' | 'email';
    target: string;
    codeHash: string;
    expiresAt: Date;
    maxAttempts?: number;
  }): Promise<ChallengeRecord> {
    if (!isDatabaseEnabled()) {
      for (const c of mockChallenges.values()) {
        if (c.channel === input.channel && c.target === input.target && !c.consumed) {
          c.consumed = true;
        }
      }
      const record: ChallengeRecord = {
        id: randomUUID(),
        channel: input.channel,
        target: input.target,
        codeHash: input.codeHash,
        attempts: 0,
        maxAttempts: input.maxAttempts ?? 5,
        consumed: false,
        expiresAt: input.expiresAt,
      };
      mockChallenges.set(record.id, record);
      return record;
    }

    await AuthChallengeModel.updateMany(
      { channel: input.channel, target: input.target, consumed: false },
      { $set: { consumed: true } }
    );
    const doc = await AuthChallengeModel.create({
      channel: input.channel,
      target: input.target,
      codeHash: input.codeHash,
      expiresAt: input.expiresAt,
      maxAttempts: input.maxAttempts ?? 5,
    });
    return {
      id: doc._id.toString(),
      channel: doc.channel,
      target: doc.target,
      codeHash: doc.codeHash,
      attempts: doc.attempts,
      maxAttempts: doc.maxAttempts,
      consumed: doc.consumed,
      expiresAt: doc.expiresAt,
    };
  },

  async findLatestActiveChallenge(
    channel: 'whatsapp' | 'email',
    target: string
  ): Promise<ChallengeRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      let latest: ChallengeRecord | null = null;
      for (const c of mockChallenges.values()) {
        if (
          c.channel === channel &&
          c.target === target &&
          !c.consumed &&
          c.expiresAt > now
        ) {
          latest = c;
        }
      }
      return latest;
    }

    const doc = await AuthChallengeModel.findOne({
      channel,
      target,
      consumed: false,
      expiresAt: { $gt: now },
    })
      .sort({ expiresAt: -1 })
      .lean();

    if (!doc) return null;
    return {
      id: doc._id.toString(),
      channel: doc.channel,
      target: doc.target,
      codeHash: doc.codeHash,
      attempts: doc.attempts,
      maxAttempts: doc.maxAttempts,
      consumed: doc.consumed,
      expiresAt: doc.expiresAt,
    };
  },

  async incrementChallengeAttempts(challengeId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const c = mockChallenges.get(challengeId);
      if (c) c.attempts += 1;
      return;
    }
    await AuthChallengeModel.updateOne(
      { _id: challengeId },
      { $inc: { attempts: 1 } }
    );
  },

  async consumeChallenge(challengeId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const c = mockChallenges.get(challengeId);
      if (c) c.consumed = true;
      return;
    }
    await AuthChallengeModel.updateOne(
      { _id: challengeId },
      { $set: { consumed: true } }
    );
  },
};
