import { createHash, randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { AuthChallengeModel, OtpIssuanceModel } from './authChallenge.model.js';
import { RefreshSessionModel } from './refreshSession.model.js';

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  userAgent?: string;
  ipAddress?: string;
  revoked: boolean;
  rotated?: boolean;
  revokedAt?: Date;
  expiresAt: Date;
  createdAt?: Date;
  lastActiveAt?: Date;
}

export interface ChallengeRecord {
  id: string;
  channel: 'whatsapp' | 'email' | 'phone_sms' | 'password_reset';
  target: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  consumed: boolean;
  expiresAt: Date;
  createdAt?: Date;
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
      const now = new Date();
      const record: SessionRecord = {
        id: randomUUID(),
        userId: input.userId,
        tokenHash: input.tokenHash,
        familyId: input.familyId,
        ...(input.userAgent ? { userAgent: input.userAgent } : {}),
        ...(input.ipAddress ? { ipAddress: input.ipAddress } : {}),
        revoked: false,
        expiresAt: input.expiresAt,
        createdAt: now,
        lastActiveAt: now,
      };
      mockSessions.set(record.id, record);
      return record;
    }

    const doc = await RefreshSessionModel.create({ ...input, lastActiveAt: new Date() });
    const createdAt = (doc as any).createdAt as Date | undefined;
    const recordedLastActiveAt = (doc as any).lastActiveAt as Date | undefined;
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
      ...(createdAt ? { createdAt } : {}),
      ...(recordedLastActiveAt ? { lastActiveAt: recordedLastActiveAt } : {}),
    };
  },

  async findSessionById(sessionId: string): Promise<SessionRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockSessions.get(sessionId) ?? null;
    }
    try {
      const doc = await RefreshSessionModel.findById(sessionId).lean();
      if (!doc) return null;
      const createdAt = (doc as any).createdAt as Date | undefined;
      const recordedLastActiveAt = (doc as any).lastActiveAt as Date | undefined;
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
        ...(createdAt ? { createdAt } : {}),
        ...(recordedLastActiveAt ? { lastActiveAt: recordedLastActiveAt } : {}),
      };
    } catch {
      return null;
    }
  },

  async revokeOtherUserSessions(
    userId: string,
    exceptSessionId: string
  ): Promise<number> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      let count = 0;
      for (const s of mockSessions.values()) {
        if (s.userId === userId && s.id !== exceptSessionId && !s.revoked) {
          s.revoked = true;
          s.revokedAt = now;
          count += 1;
        }
      }
      return count;
    }
    const res = await RefreshSessionModel.updateMany(
      { userId, _id: { $ne: exceptSessionId }, revoked: false },
      { $set: { revoked: true, revokedAt: now } }
    );
    return res.modifiedCount;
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
    const createdAt = (doc as any).createdAt as Date | undefined;
    const recordedLastActiveAt = (doc as any).lastActiveAt as Date | undefined;
    return {
      id: doc._id.toString(),
      userId: doc.userId.toString(),
      tokenHash: doc.tokenHash,
      familyId: doc.familyId,
      ...(doc.userAgent ? { userAgent: doc.userAgent } : {}),
      ...(doc.ipAddress ? { ipAddress: doc.ipAddress } : {}),
      revoked: doc.revoked,
      rotated: doc.rotated === true,
      ...(doc.revokedAt ? { revokedAt: doc.revokedAt } : {}),
      expiresAt: doc.expiresAt,
      ...(createdAt ? { createdAt } : {}),
      ...(recordedLastActiveAt ? { lastActiveAt: recordedLastActiveAt } : {}),
    };
  },

  async consumeSessionIfActive(sessionId: string): Promise<boolean> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || s.revoked) return false;
      s.revoked = true;
      s.rotated = true;
      s.revokedAt = now;
      return true;
    }
    const updated = await RefreshSessionModel.findOneAndUpdate(
      { _id: sessionId, revoked: false },
      { $set: { revoked: true, revokedAt: now, rotated: true } }
    ).lean();
    return Boolean(updated);
  },

  async restoreConsumedSession(sessionId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (s?.rotated) {
        s.revoked = false;
        s.rotated = false;
        delete s.revokedAt;
      }
      return;
    }
    await RefreshSessionModel.updateOne(
      { _id: sessionId, revoked: true, rotated: true },
      { $set: { revoked: false, rotated: false }, $unset: { revokedAt: 1 } }
    );
  },

  async revokeSessionById(sessionId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (s) {
        s.revoked = true;
        s.rotated = false;
        s.revokedAt = now;
      }
      return;
    }
    await RefreshSessionModel.updateOne(
      { _id: sessionId },
      { $set: { revoked: true, revokedAt: now, rotated: false } }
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

  async getUserSessions(userId: string): Promise<SessionRecord[]> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      return Array.from(mockSessions.values())
        .filter(s => s.userId === userId && !s.revoked && s.expiresAt > now)
        .sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime());
    }
    const docs = await RefreshSessionModel.find({
      userId,
      revoked: false,
      expiresAt: { $gt: now },
    })
      .sort({ expiresAt: -1 })
      .lean();
    return docs.map(doc => {
      const createdAt = (doc as any).createdAt as Date | undefined;
      const recordedLastActiveAt = (doc as any).lastActiveAt as Date | undefined;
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
        ...(createdAt ? { createdAt } : {}),
        ...(recordedLastActiveAt ? { lastActiveAt: recordedLastActiveAt } : {}),
      };
    });
  },

  async revokeSessionByIdForUser(sessionId: string, userId: string): Promise<boolean> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (s && s.userId === userId && !s.revoked) {
        s.revoked = true;
        s.revokedAt = now;
        return true;
      }
      return false;
    }
    const result = await RefreshSessionModel.updateOne(
      { _id: sessionId, userId, revoked: false },
      { $set: { revoked: true, revokedAt: now } }
    );
    return result.modifiedCount > 0;
  },

  async createChallenge(input: {
    channel: 'whatsapp' | 'email' | 'phone_sms' | 'password_reset';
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
        createdAt: new Date(),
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
    channel: 'whatsapp' | 'email' | 'phone_sms' | 'password_reset',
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

  async reserveIssuance(channel: string, target: string, cooldownMs: number) {
    if (!isDatabaseEnabled()) return true;
    const key = createHash('sha256').update(channel + ':' + target).digest('hex');
    const now = new Date();
    try {
      await OtpIssuanceModel.updateOne(
        { _id: key, until: { $lte: now } },
        { $set: { until: new Date(now.getTime() + cooldownMs) } },
        { upsert: true }
      );
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return false;
      throw error;
    }
  },

  async findLatestChallengeCreatedAt(
    channel: 'whatsapp' | 'email' | 'phone_sms' | 'password_reset',
    target: string
  ): Promise<Date | null> {
    if (!isDatabaseEnabled()) {
      let latest: Date | null = null;
      for (const c of mockChallenges.values()) {
        if (c.channel === channel && c.target === target && c.createdAt) {
          if (!latest || c.createdAt > latest) latest = c.createdAt;
        }
      }
      return latest;
    }
    const doc = await AuthChallengeModel.findOne({ channel, target })
      .sort({ createdAt: -1 })
      .select('createdAt')
      .lean();
    return (doc as any)?.createdAt ?? null;
  },

  async consumeChallengeAtomically(
    challengeId: string,
    expectedCodeHash: string,
    now = new Date()
  ): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      // Synchronous check-and-mutate with no await gap ensures exactly one concurrent winner
      const c = mockChallenges.get(challengeId);
      if (!c) return false;
      if (c.consumed) return false;
      if (c.expiresAt <= now) return false;
      if (c.attempts >= c.maxAttempts) return false;
      if (c.codeHash !== expectedCodeHash) return false;
      c.consumed = true;
      return true;
    }
    const updated = await AuthChallengeModel.findOneAndUpdate(
      {
        _id: challengeId,
        codeHash: expectedCodeHash,
        consumed: false,
        expiresAt: { $gt: now },
        $expr: { $lt: ['$attempts', '$maxAttempts'] },
      },
      { $set: { consumed: true } },
      { returnDocument: 'after' }
    ).lean();
    return Boolean(updated);
  },

  async incrementChallengeAttemptsAtomically(
    challengeId: string,
    now = new Date()
  ): Promise<ChallengeRecord | null> {
    if (!isDatabaseEnabled()) {
      const c = mockChallenges.get(challengeId);
      if (!c || c.consumed || c.attempts >= c.maxAttempts) return null;
      c.attempts += 1;
      if (c.attempts >= c.maxAttempts) c.consumed = true;
      return { ...c };
    }
    const doc = await AuthChallengeModel.findOneAndUpdate(
      {
        _id: challengeId,
        consumed: false,
        expiresAt: { $gt: now },
        $expr: { $lt: ['$attempts', '$maxAttempts'] },
      },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    ).lean();
    if (!doc) return null;
    if (doc.attempts >= doc.maxAttempts) {
      await AuthChallengeModel.updateOne(
        { _id: challengeId },
        { $set: { consumed: true } }
      );
    }
    return {
      id: doc._id.toString(),
      channel: doc.channel,
      target: doc.target,
      codeHash: doc.codeHash,
      attempts: doc.attempts,
      maxAttempts: doc.maxAttempts,
      consumed: doc.consumed || doc.attempts >= doc.maxAttempts,
      expiresAt: doc.expiresAt,
    };
  },
  async touchSessionLastActive(
    sessionId: string,
    minIntervalMs = 5 * 60_000
  ): Promise<boolean> {
    const now = new Date();
    const threshold = new Date(now.getTime() - minIntervalMs);
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || s.revoked || s.expiresAt <= now) return false;
      if (s.lastActiveAt && s.lastActiveAt >= threshold) return false;
      s.lastActiveAt = now;
      return true;
    }
    const res = await RefreshSessionModel.updateOne(
      {
        _id: sessionId,
        revoked: false,
        expiresAt: { $gt: now },
        $or: [
          { lastActiveAt: { $exists: false } },
          { lastActiveAt: null },
          { lastActiveAt: { $lt: threshold } },
        ],
      },
      { $set: { lastActiveAt: now } }
    );
    return res.modifiedCount > 0;
  },

  async findActivePasswordResetByHash(
    expectedCodeHash: string,
    now = new Date()
  ): Promise<{ id: string; target: string; expiresAt: Date } | null> {
    if (!isDatabaseEnabled()) {
      for (const c of mockChallenges.values()) {
        if (
          c.channel === 'password_reset' &&
          c.codeHash === expectedCodeHash &&
          !c.consumed &&
          c.expiresAt > now &&
          c.attempts < c.maxAttempts
        ) {
          return { id: c.id, target: c.target, expiresAt: c.expiresAt };
        }
      }
      return null;
    }
    const doc = await AuthChallengeModel.findOne({
      channel: 'password_reset',
      codeHash: expectedCodeHash,
      consumed: false,
      expiresAt: { $gt: now },
      $expr: { $lt: ['$attempts', '$maxAttempts'] },
    }).lean();
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      target: doc.target,
      expiresAt: doc.expiresAt,
    };
  },

  async supersedeActiveChallenges(
    channel: 'whatsapp' | 'email' | 'phone_sms' | 'password_reset',
    target: string
  ): Promise<void> {
    if (!isDatabaseEnabled()) {
      for (const c of mockChallenges.values()) {
        if (c.channel === channel && c.target === target && !c.consumed) {
          c.consumed = true;
        }
      }
      return;
    }
    await AuthChallengeModel.updateMany(
      { channel, target, consumed: false },
      { $set: { consumed: true } }
    );
  },

  async consumePasswordResetByHashAtomically(
    expectedCodeHash: string,
    now = new Date()
  ): Promise<{ target: string } | null> {
    if (!isDatabaseEnabled()) {
      for (const c of mockChallenges.values()) {
        if (
          c.channel === 'password_reset' &&
          c.codeHash === expectedCodeHash &&
          !c.consumed &&
          c.expiresAt > now &&
          c.attempts < c.maxAttempts
        ) {
          c.consumed = true;
          return { target: c.target };
        }
      }
      return null;
    }
    const updated = await AuthChallengeModel.findOneAndUpdate(
      {
        channel: 'password_reset',
        codeHash: expectedCodeHash,
        consumed: false,
        expiresAt: { $gt: now },
        $expr: { $lt: ['$attempts', '$maxAttempts'] },
      },
      { $set: { consumed: true } },
      { returnDocument: 'after' }
    ).lean();
    if (!updated) return null;
    return { target: updated.target };
  },
};
