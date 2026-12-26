import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { GameSessionModel } from './gameSession.model.js';
import { GameParticipantModel } from './gameParticipant.model.js';

const mockSessions = new Map<string, any>();
const mockParticipants = new Map<string, any>();

function mapDoc(doc: any): any {
  if (!doc) return null;
  return {
    id: doc._id ? doc._id.toString() : doc.id,
    gameId: doc.gameId,
    matchId: doc.matchId,
    hostId: doc.hostId,
    status: doc.status,
    currentRound: doc.currentRound,
    maxRounds: doc.maxRounds,
    stateData: doc.stateData ? { ...doc.stateData } : {},
    startedAt: doc.startedAt,
    endedAt: doc.endedAt,
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const gamesRepository = {
  async createSession(input: {
    gameId: string;
    matchId: string;
    hostId: string;
    status: string;
    currentRound: number;
    maxRounds: number;
    stateData: Record<string, any>;
    expiresAt: Date;
  }): Promise<any> {
    const now = new Date();
    const sessionId = randomUUID();

    if (!isDatabaseEnabled()) {
      const record = {
        id: sessionId,
        gameId: input.gameId,
        matchId: input.matchId,
        hostId: input.hostId,
        status: input.status,
        currentRound: input.currentRound,
        maxRounds: input.maxRounds,
        stateData: { ...input.stateData },
        startedAt: now,
        endedAt: new Date(0),
        expiresAt: input.expiresAt,
        createdAt: now,
        updatedAt: now,
      };
      mockSessions.set(sessionId, record);
      return record;
    }

    const created = await GameSessionModel.create({
      gameId: input.gameId,
      matchId: input.matchId,
      hostId: input.hostId,
      status: input.status as any,
      currentRound: input.currentRound,
      maxRounds: input.maxRounds,
      stateData: input.stateData,
      startedAt: now,
      endedAt: new Date(0),
      expiresAt: input.expiresAt,
    });
    return mapDoc(created);
  },

  async getSession(sessionId: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      return mockSessions.get(sessionId) || null;
    }
    const doc = await GameSessionModel.findById(sessionId);
    return doc ? mapDoc(doc) : null;
  },

  async updateSession(sessionId: string, updates: any): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockSessions.get(sessionId);
      if (existing) {
        const updated = { ...existing, ...updates, updatedAt: new Date() };
        mockSessions.set(sessionId, updated);
        return mapDoc(updated);
      }
      return null;
    }

    const session = await GameSessionModel.findByIdAndUpdate(
      sessionId,
      { $set: updates },
      { new: true }
    );
    return session ? mapDoc(session) : null;
  },

  async deleteSession(sessionId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      mockSessions.delete(sessionId);
      return;
    }
    await GameSessionModel.deleteOne({ _id: sessionId });
  },

  async getActiveSessionsByMatch(matchId: string): Promise<any[]> {
    if (!isDatabaseEnabled()) {
      return [...mockSessions.values()].filter(
        (s) => s.matchId === matchId && s.status !== 'ABANDONED' && s.status !== 'COMPLETED'
      );
    }
    const docs = await GameSessionModel.find({
      matchId,
      status: { $nin: ['ABANDONED', 'COMPLETED'] },
    }).lean();
    return docs.map(mapDoc);
  },

  async getSessionParticipants(sessionId: string): Promise<any[]> {
    if (!isDatabaseEnabled()) {
      return [...mockParticipants.values()].filter((p) => p.sessionId === sessionId);
    }
    const docs = await GameParticipantModel.find({ sessionId }).lean();
    return docs.map(mapDoc);
  },

  async getParticipantByUserId(sessionId: string, userId: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      for (const participant of mockParticipants.values()) {
        if (participant.sessionId === sessionId && participant.userId === userId) {
          return participant;
        }
      }
      return null;
    }
    const doc = await GameParticipantModel.findOne({ sessionId, userId });
    return doc ? mapDoc(doc) : null;
  },

  async updateParticipantStatus(participantId: string, status: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockParticipants.get(participantId);
      if (existing) {
        const updated = { ...existing, status, lastActiveAt: new Date() };
        mockParticipants.set(participantId, updated);
        return mapDoc(updated);
      }
      return null;
    }

    const participant = await GameParticipantModel.findByIdAndUpdate(
      participantId,
      { $set: { status, lastActiveAt: new Date() } },
      { new: true }
    );
    return participant ? mapDoc(participant) : null;
  },

  async updateParticipantStatusByUser(sessionId: string, userId: string, status: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const existing = await this.getParticipantByUserId(sessionId, userId);
      if (existing) {
        const updated = { ...existing, status, lastActiveAt: new Date() };
        mockParticipants.set(updated.id, updated);
        return mapDoc(updated);
      }
      return null;
    }

    const participant = await GameParticipantModel.findOneAndUpdate(
      { sessionId, userId },
      { $set: { status, lastActiveAt: new Date() } },
      { new: true }
    );
    return participant ? mapDoc(participant) : null;
  },

  async addParticipant(participantData: {
    sessionId: string;
    userId: string;
    role: string;
    status: string;
  }): Promise<any> {
    const now = new Date();
    const participantId = randomUUID();

    if (!isDatabaseEnabled()) {
      const record = {
        id: participantId,
        sessionId: participantData.sessionId,
        userId: participantData.userId,
        role: participantData.role,
        status: participantData.status,
        score: 0,
        answersData: [],
        joinedAt: now,
        lastActiveAt: now,
      };
      mockParticipants.set(participantId, record);
      return record;
    }

    const created = await GameParticipantModel.create({
      sessionId: participantData.sessionId,
      userId: participantData.userId,
      role: participantData.role as any,
      status: participantData.status as any,
    });
    return mapDoc(created);
  },

  async getParticipant(participantId: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      return mockParticipants.get(participantId) || null;
    }
    const doc = await GameParticipantModel.findById(participantId);
    return doc ? mapDoc(doc) : null;
  },

  async removeParticipant(participantId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      mockParticipants.delete(participantId);
      return;
    }
    await GameParticipantModel.deleteOne({ _id: participantId });
  },

  async findActiveParticipantsBySession(sessionId: string): Promise<any[]> {
    if (!isDatabaseEnabled()) {
      return [...mockParticipants.values()].filter(
        (p) => p.sessionId === sessionId && p.status !== 'LEFT'
      );
    }
    const docs = await GameParticipantModel.find({
      sessionId,
      status: { $ne: 'LEFT' },
    }).lean();
    return docs.map(mapDoc);
  },

  async findSessionByMatch(matchId: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      for (const [, session] of mockSessions.entries()) {
        if (session.matchId === matchId && session.status !== 'ABANDONED' && session.status !== 'COMPLETED') {
          return session;
        }
      }
      return null;
    }
    const doc = await GameSessionModel.findOne({
      matchId,
      status: { $nin: ['ABANDONED', 'COMPLETED'] },
    }).lean();
    return doc ? mapDoc(doc) : null;
  },
};