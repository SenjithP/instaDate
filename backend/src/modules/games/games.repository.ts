import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { ConflictError } from '../../utils/errors.js';
import { GameModel } from './game.model.js';
import { GameInvitationModel } from './gameInvitation.model.js';
import { GameSessionModel } from './gameSession.model.js';
import { GameParticipantModel } from './gameParticipant.model.js';
import { TowerBestModel } from './tower/towerBest.model.js';
import { generateDuelDelayMs } from './duel/duel.engine.js';

const mockSessions = new Map<string, any>();
const mockParticipants = new Map<string, any>();
const mockInvitations = new Map<string, any>();
const mockTowerBests = new Map<string, any>();
const invitationSessionLocks = new Map<string, Promise<unknown>>();

async function withInvitationSessionLock<T>(
  invitationId: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = invitationSessionLocks.get(invitationId) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const tracked = next.catch(() => undefined);
  invitationSessionLocks.set(invitationId, tracked);
  try {
    return await next;
  } finally {
    if (invitationSessionLocks.get(invitationId) === tracked) {
      invitationSessionLocks.delete(invitationId);
    }
  }
}

function mapInvitationDoc(doc: any): any {
  if (!doc) return null;
  return {
    id: doc._id ? doc._id.toString() : doc.id,
    gameId: doc.gameId,
    matchId: doc.matchId,
    inviterId: doc.inviterId,
    inviteeId: doc.inviteeId,
    mode: doc.mode ?? 'LIVE',
    status: doc.status,
    sessionId: doc.sessionId ?? null,
    idempotencyKey: doc.idempotencyKey ?? null,
    respondedAt: doc.respondedAt ?? null,
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapDoc(doc: any): any {
  if (!doc) return null;
  if ('userId' in doc && 'sessionId' in doc) {
    return {
      id: doc._id ? doc._id.toString() : doc.id,
      sessionId: doc.sessionId,
      userId: doc.userId,
      role: doc.role,
      status: doc.status,
      score: doc.score ?? 0,
      answersData: doc.answersData ?? {},
      joinedAt: doc.joinedAt,
      lastActiveAt: doc.lastActiveAt,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
  return {
    id: doc._id ? doc._id.toString() : doc.id,
    gameId: doc.gameId,
    matchId: doc.matchId,
    hostId: doc.hostId,
    invitationId: doc.invitationId ?? null,
    isRematch: Boolean(doc.isRematch),
    rematchFromSessionId: doc.rematchFromSessionId ?? null,
    mode: doc.mode ?? 'LIVE',
    status: doc.status,
    currentRound: doc.currentRound,
    maxRounds: doc.maxRounds,
    stateData: doc.stateData ? { ...doc.stateData } : {},
    treasureSnapshot: doc.treasureSnapshot ?? null,
    diceSnapshot: doc.diceSnapshot ?? null,
    disconnectedUserId: doc.disconnectedUserId ?? null,
    graceEndsAt: doc.graceEndsAt ?? null,
    rematchVotes: doc.rematchVotes ?? {},
    rematchSessionId: doc.rematchSessionId ?? null,
    highlightConsentByUser: doc.highlightConsentByUser ?? {},
    sharedHighlight: doc.sharedHighlight ?? null,
    finalSummary: doc.finalSummary ?? null,
    winnerId: doc.winnerId ?? null,
    startedAt: doc.startedAt,
    endedAt: doc.endedAt,
    lastActivityAt: doc.lastActivityAt ?? doc.updatedAt ?? doc.createdAt,
    expiresAt: doc.expiresAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const gamesRepository = {
  async listCatalogGames(): Promise<any[]> {
    if (!isDatabaseEnabled()) return [];
    const docs = await GameModel.find({ isActive: true })
      .sort({ gameId: 1 })
      .lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      gameId: d.gameId,
      title: d.title,
      category: d.category,
      description: d.description,
      minParticipants: d.minParticipants,
      maxParticipants: d.maxParticipants,
      estimatedDurationMinutes: d.estimatedDurationMinutes,
      isActive: d.isActive,
      config: d.config ?? {},
    }));
  },

  async getCatalogGameById(gameId: string): Promise<any | null> {
    if (!isDatabaseEnabled()) return null;
    const d = await GameModel.findOne({ gameId, isActive: true }).lean();
    if (!d) return null;
    return {
      id: d._id.toString(),
      gameId: d.gameId,
      title: d.title,
      category: d.category,
      description: d.description,
      minParticipants: d.minParticipants,
      maxParticipants: d.maxParticipants,
      estimatedDurationMinutes: d.estimatedDurationMinutes,
      isActive: d.isActive,
      config: d.config ?? {},
    };
  },

  async createSession(input: {
    gameId: string;
    matchId: string;
    hostId: string;
    invitationId?: string | null;
    isRematch?: boolean;
    rematchFromSessionId?: string | null;
    mode?: 'LIVE' | 'ASYNC';
    status: string;
    currentRound: number;
    maxRounds: number;
    stateData: Record<string, any>;
    expiresAt: Date | null;
  }): Promise<any> {
    const now = new Date();
    const sessionId = randomUUID();

    if (!isDatabaseEnabled()) {
      const record = {
        id: sessionId,
        gameId: input.gameId,
        matchId: input.matchId,
        hostId: input.hostId,
        invitationId: input.invitationId ?? null,
        isRematch: Boolean(input.isRematch),
        rematchFromSessionId: input.rematchFromSessionId ?? null,
        mode: input.mode ?? 'LIVE',
        status: input.status,
        currentRound: input.currentRound,
        maxRounds: input.maxRounds,
        stateData: { ...input.stateData },
        disconnectedUserId: null,
        graceEndsAt: null,
        rematchVotes: {},
        rematchSessionId: null,
        highlightConsentByUser: {},
        sharedHighlight: null,
        finalSummary: null,
        winnerId: null,
        startedAt: now,
        endedAt: new Date(0),
        lastActivityAt: now,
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
      ...(input.invitationId ? { invitationId: input.invitationId } : {}),
      isRematch: Boolean(input.isRematch),
      ...(input.rematchFromSessionId
        ? { rematchFromSessionId: input.rematchFromSessionId }
        : {}),
      mode: input.mode ?? 'LIVE',
      status: input.status as any,
      currentRound: input.currentRound,
      maxRounds: input.maxRounds,
      stateData: input.stateData,
      startedAt: now,
      endedAt: new Date(0),
      lastActivityAt: now,
      expiresAt: input.expiresAt,
    });
    return mapDoc(created);
  },

  async createOrGetInitialSessionForInvitation(input: {
    gameId: string;
    matchId: string;
    hostId: string;
    invitationId: string;
    mode: 'LIVE' | 'ASYNC';
    currentRound: number;
    maxRounds: number;
    stateData: Record<string, any>;
    expiresAt: Date | null;
  }): Promise<{ session: any; created: boolean }> {
    return withInvitationSessionLock(input.invitationId, async () => {
      const existing = await this.getSessionByInvitationId(input.invitationId);
      if (existing) {
        return { session: existing, created: false };
      }
      try {
        const session = await this.createSession({
          ...input,
          isRematch: false,
          status: 'WAITING',
        });
        return { session, created: true };
      } catch (err: any) {
        if (err?.code === 11000) {
          const raceExisting = await this.getSessionByInvitationId(
            input.invitationId
          );
          if (raceExisting) {
            return { session: raceExisting, created: false };
          }
        }
        throw err;
      }
    });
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

  async activateSessionIfWaiting(sessionId: string): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockSessions.get(sessionId);
      if (existing && existing.status === 'WAITING') {
        const updated = {
          ...existing,
          status: 'ACTIVE',
          startedAt: existing.startedAt ?? now,
          updatedAt: now,
        };
        mockSessions.set(sessionId, updated);
        return mapDoc(updated);
      }
      return existing ? mapDoc(existing) : null;
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, status: 'WAITING' },
      { $set: { status: 'ACTIVE', startedAt: now } },
      { new: true }
    );
    if (updated) return mapDoc(updated);
    return this.getSession(sessionId);
  },

  // Separate from Ready recovery: only the returning player may leave DISCONNECTED.
  async restoreFourParticipant(sessionId: string, userId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const [id, p] of mockParticipants) {
        if (p.sessionId === sessionId && p.userId === userId && p.status === 'DISCONNECTED') {
          mockParticipants.set(id, { ...p, status: 'PLAYING', lastActiveAt: now });
          break;
        }
      }
      return;
    }
    await GameParticipantModel.updateOne(
      { sessionId, userId, status: 'DISCONNECTED' },
      { $set: { status: 'PLAYING', lastActiveAt: now } }
    );
  },

  async activateParticipantsForSession(sessionId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const [id, p] of mockParticipants.entries()) {
        if (
          p.sessionId === sessionId &&
          (p.status === 'JOINED' || p.status === 'READY')
        ) {
          mockParticipants.set(id, {
            ...p,
            status: 'PLAYING',
            lastActiveAt: now,
          });
        }
      }
      return;
    }

    await GameParticipantModel.updateMany(
      { sessionId, status: { $in: ['JOINED', 'READY'] } },
      { $set: { status: 'PLAYING', lastActiveAt: now } }
    );
  },

  async initializeHockeyState(
    sessionId: string,
    hockeyState: Record<string, unknown>,
    options?: { overwrite?: boolean }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockSessions.get(sessionId);
      if (!existing) return null;
      const prevPublic = (existing.stateData?.publicState ?? {}) as Record<string, unknown>;
      if (!options?.overwrite && prevPublic.hockey) {
        return mapDoc(existing);
      }
      const updated = {
        ...existing,
        stateData: {
          ...(existing.stateData ?? {}),
          publicState: {
            ...prevPublic,
            hockey: hockeyState,
          },
        },
        hockeySnapshot: hockeyState,
        updatedAt: now,
      };
      mockSessions.set(sessionId, updated);
      return mapDoc(updated);
    }

    const filter: Record<string, unknown> = { _id: sessionId };
    if (!options?.overwrite) {
      filter['stateData.publicState.hockey'] = { $exists: false };
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      {
        $set: {
          'stateData.publicState.hockey': hockeyState,
          hockeySnapshot: hockeyState,
        },
      },
      { new: true }
    );
    if (updated) return mapDoc(updated);
    return this.getSession(sessionId);
  },

  async setHockeyPhaseIfPresent(
    sessionId: string,
    phase: 'PAUSED' | 'PLAYING' | 'FINISHED'
  ): Promise<any | null> {
    const now = new Date();
    const nowIso = now.toISOString();
    if (!isDatabaseEnabled()) {
      const existing = mockSessions.get(sessionId);
      if (!existing) return null;
      const prevPublic = (existing.stateData?.publicState ?? {}) as Record<string, any>;
      if (!prevPublic.hockey) return mapDoc(existing);
      const prevHockey = prevPublic.hockey;
      const nextHockey = { ...prevHockey, phase, updatedAt: nowIso };
      if (phase === 'PAUSED' && prevHockey.phase !== 'PAUSED' && prevHockey.phase !== 'FINISHED') {
        nextHockey.prePausePhase = prevHockey.phase;
        nextHockey.pausedCountdownRemainingMs =
          prevHockey.phase === 'READY_COUNTDOWN' && prevHockey.countdownEndsAt
            ? Math.max(500, new Date(prevHockey.countdownEndsAt).getTime() - now.getTime())
            : null;
      }
      const updated = {
        ...existing,
        stateData: {
          ...(existing.stateData ?? {}),
          publicState: {
            ...prevPublic,
            hockey: nextHockey,
          },
        },
        hockeySnapshot: nextHockey,
        updatedAt: now,
      };
      mockSessions.set(sessionId, updated);
      return mapDoc(updated);
    }

    const current = await GameSessionModel.findById(sessionId)
      .select('stateData.publicState.hockey')
      .lean();
    const prevHockey = (current?.stateData as Record<string, any> | undefined)
      ?.publicState?.hockey;
    if (!prevHockey) return this.getSession(sessionId);

    const setFields: Record<string, unknown> = {
      'stateData.publicState.hockey.phase': phase,
      'stateData.publicState.hockey.updatedAt': nowIso,
      'hockeySnapshot.phase': phase,
      'hockeySnapshot.updatedAt': nowIso,
    };
    if (
      phase === 'PAUSED' &&
      prevHockey.phase !== 'PAUSED' &&
      prevHockey.phase !== 'FINISHED'
    ) {
      const remainingMs =
        prevHockey.phase === 'READY_COUNTDOWN' && prevHockey.countdownEndsAt
          ? Math.max(500, new Date(prevHockey.countdownEndsAt).getTime() - now.getTime())
          : null;
      setFields['stateData.publicState.hockey.prePausePhase'] = prevHockey.phase;
      setFields['stateData.publicState.hockey.pausedCountdownRemainingMs'] =
        remainingMs;
      setFields['hockeySnapshot.prePausePhase'] = prevHockey.phase;
      setFields['hockeySnapshot.pausedCountdownRemainingMs'] = remainingMs;
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, 'stateData.publicState.hockey': { $exists: true } },
      { $set: setFields },
      { new: true }
    );
    return updated ? mapDoc(updated) : this.getSession(sessionId);
  },

  async recordPostMatchReaction(
    sessionId: string,
    reaction: {
      userId: string;
      reactionId: string;
      label: string;
      sentAt: string;
    }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockSessions.get(sessionId);
      if (!existing) return null;
      const prevPublic = (existing.stateData?.publicState ?? {}) as Record<string, any>;
      const prevList = Array.isArray(prevPublic.postMatchReactions)
        ? prevPublic.postMatchReactions
        : [];
      const nextList = [...prevList, reaction].slice(-20);
      const updated = {
        ...existing,
        stateData: {
          ...(existing.stateData ?? {}),
          publicState: {
            ...prevPublic,
            postMatchReactions: nextList,
          },
        },
        updatedAt: now,
      };
      mockSessions.set(sessionId, updated);
      return mapDoc(updated);
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, status: { $in: ['COMPLETED', 'ABANDONED'] } },
      {
        $push: {
          'stateData.publicState.postMatchReactions': {
            $each: [reaction],
            $slice: -20,
          },
        },
        $set: { lastActivityAt: now },
      },
      { new: true }
    );
    return updated ? mapDoc(updated) : null;
  },

  async syncParticipantScores(
    sessionId: string,
    scores: Record<string, number>
  ): Promise<void> {
    if (!isDatabaseEnabled()) {
      for (const [id, p] of mockParticipants.entries()) {
        if (p.sessionId === sessionId && typeof scores[p.userId] === 'number') {
          mockParticipants.set(id, { ...p, score: scores[p.userId]! });
        }
      }
      return;
    }

    await Promise.all(
      Object.entries(scores).map(([userId, score]) =>
        GameParticipantModel.updateOne(
          { sessionId, userId },
          { $set: { score } }
        )
      )
    );
  },

  async applyHockeyPaddleUpdateAtomic(
    sessionId: string,
    params: {
      userId: string;
      actionId: string;
      paddle: { x: number; y: number };
    }
  ): Promise<{ duplicate: boolean; session: any; seq: number }> {
    const now = new Date();
    const nowIso = now.toISOString();
    if (!isDatabaseEnabled()) {
      const existing = mockSessions.get(sessionId);
      if (!existing) {
        return { duplicate: false, session: null, seq: 0 };
      }
      const stateData = (existing.stateData ?? {}) as Record<string, any>;
      const processed = (stateData.processedActions ?? {}) as Record<string, any>;
      if (processed[params.actionId]) {
        return {
          duplicate: true,
          session: mapDoc(existing),
          seq: Number(stateData.seq ?? 0),
        };
      }
      if (existing.status !== 'ACTIVE') {
        throw new ConflictError('Game session is not active', 'STALE_STATE');
      }
      const prevPublic = (stateData.publicState ?? {}) as Record<string, any>;
      const prevHockey = prevPublic.hockey;
      if (
        prevHockey &&
        (prevHockey.phase === 'PAUSED' || prevHockey.phase === 'FINISHED')
      ) {
        throw new ConflictError('Hockey gameplay is paused or finished', 'STALE_STATE');
      }
      const nextHockey = prevHockey
        ? {
            ...prevHockey,
            paddles: {
              ...(prevHockey.paddles ?? {}),
              [params.userId]: params.paddle,
            },
            updatedAt: nowIso,
          }
        : undefined;
      const updated = {
        ...existing,
        stateData: {
          ...stateData,
          processedActions: {
            ...processed,
            [params.actionId]: { ok: true, moveType: 'HOCKEY_PADDLE', paddle: params.paddle },
          },
          publicState: {
            ...prevPublic,
            lastMoveBy: params.userId,
            lastMoveType: 'HOCKEY_PADDLE',
            ...(nextHockey ? { hockey: nextHockey } : {}),
          },
        },
        ...(nextHockey ? { hockeySnapshot: nextHockey } : {}),
        lastActivityAt: now,
        updatedAt: now,
      };
      mockSessions.set(sessionId, updated);
      return {
        duplicate: false,
        session: mapDoc(updated),
        seq: Number(stateData.seq ?? 0),
      };
    }

    const updatedDoc = await GameSessionModel.findOneAndUpdate(
      {
        _id: sessionId,
        status: 'ACTIVE',
        'stateData.publicState.hockey.phase': { $nin: ['PAUSED', 'FINISHED'] },
        [`stateData.processedActions.${params.actionId}`]: { $exists: false },
      },
      {
        $set: {
          [`stateData.publicState.hockey.paddles.${params.userId}`]: params.paddle,
          'stateData.publicState.hockey.updatedAt': nowIso,
          [`hockeySnapshot.paddles.${params.userId}`]: params.paddle,
          'hockeySnapshot.updatedAt': nowIso,
          'stateData.publicState.lastMoveBy': params.userId,
          'stateData.publicState.lastMoveType': 'HOCKEY_PADDLE',
          [`stateData.processedActions.${params.actionId}`]: {
            ok: true,
            moveType: 'HOCKEY_PADDLE',
            paddle: params.paddle,
          },
          lastActivityAt: now,
        },
      },
      { new: true }
    );
    if (updatedDoc) {
      const mapped = mapDoc(updatedDoc);
      return {
        duplicate: false,
        session: mapped,
        seq: Number(mapped.stateData?.seq ?? 0),
      };
    }

    const rechecked = await this.getSession(sessionId);
    if (!rechecked) {
      return { duplicate: false, session: null, seq: 0 };
    }
    const processed = (rechecked.stateData?.processedActions ?? {}) as Record<string, any>;
    if (processed[params.actionId]) {
      return {
        duplicate: true,
        session: rechecked,
        seq: Number(rechecked.stateData?.seq ?? 0),
      };
    }
    throw new ConflictError('Game session is not active', 'STALE_STATE');
  },

  async applyHockeyPhysicsTick(
    sessionId: string,
    hockeyState: Record<string, unknown>,
    finalize?: {
      winnerId: string | null;
      reason: 'COMPLETED' | 'TIME_UP';
      finalSummary: Record<string, unknown>;
    }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockSessions.get(sessionId);
      if (!existing || existing.status !== 'ACTIVE') return null;
      const prevPublic = (existing.stateData?.publicState ?? {}) as Record<string, any>;
      if (prevPublic.hockey?.phase === 'PAUSED' || prevPublic.hockey?.phase === 'FINISHED') {
        return null;
      }
      const nextPaddles = {
        ...((hockeyState.paddles as Record<string, unknown>) ?? {}),
        ...(prevPublic.hockey?.paddles ?? {}),
      };
      const mergedHockey = { ...hockeyState, paddles: nextPaddles };
      const updated = {
        ...existing,
        ...(finalize
          ? {
              status: 'COMPLETED',
              winnerId: finalize.winnerId,
              finalSummary: finalize.finalSummary,
              endedAt: now,
            }
          : {}),
        stateData: {
          ...(existing.stateData ?? {}),
          publicState: {
            ...prevPublic,
            hockey: mergedHockey,
            ...(finalize
              ? {
                  serverEnded: true,
                  completedByServer: true,
                  serverResult: {
                    winnerId: finalize.winnerId,
                    reason: finalize.reason,
                    scores: (finalize.finalSummary.scores ?? {}) as Record<string, number>,
                  },
                }
              : {}),
          },
        },
        hockeySnapshot: mergedHockey,
        updatedAt: now,
      };
      mockSessions.set(sessionId, updated);
      return mapDoc(updated);
    }

    const setFields: Record<string, unknown> = {
      'stateData.publicState.hockey.phase': hockeyState.phase,
      'stateData.publicState.hockey.countdownEndsAt': hockeyState.countdownEndsAt ?? null,
      'stateData.publicState.hockey.serveToUserId': hockeyState.serveToUserId ?? null,
      'stateData.publicState.hockey.scores': hockeyState.scores,
      'stateData.publicState.hockey.puck': hockeyState.puck,
      'stateData.publicState.hockey.lastScorerId': hockeyState.lastScorerId ?? null,
      'stateData.publicState.hockey.lastGoalSeq': hockeyState.lastGoalSeq ?? 0,
      'stateData.publicState.hockey.processedGoalIds': hockeyState.processedGoalIds ?? [],
      'stateData.publicState.hockey.stalledTicks': hockeyState.stalledTicks ?? 0,
      'stateData.publicState.hockey.serveCount': hockeyState.serveCount ?? 0,
      'stateData.publicState.hockey.lastPhysicsAt': hockeyState.lastPhysicsAt,
      'stateData.publicState.hockey.tick': hockeyState.tick,
      'stateData.publicState.hockey.updatedAt': hockeyState.updatedAt,
      'hockeySnapshot.phase': hockeyState.phase,
      'hockeySnapshot.scores': hockeyState.scores,
      'hockeySnapshot.puck': hockeyState.puck,
      'hockeySnapshot.lastPhysicsAt': hockeyState.lastPhysicsAt,
      'hockeySnapshot.tick': hockeyState.tick,
      'hockeySnapshot.updatedAt': hockeyState.updatedAt,
    };
    if (finalize) {
      setFields.status = 'COMPLETED';
      setFields.winnerId = finalize.winnerId;
      setFields.finalSummary = finalize.finalSummary;
      setFields.endedAt = now;
      setFields['stateData.publicState.serverEnded'] = true;
      setFields['stateData.publicState.completedByServer'] = true;
      setFields['stateData.publicState.serverResult'] = {
        winnerId: finalize.winnerId,
        reason: finalize.reason,
        scores: finalize.finalSummary.scores ?? {},
      };
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      {
        _id: sessionId,
        status: 'ACTIVE',
        'stateData.publicState.hockey.phase': { $nin: ['PAUSED', 'FINISHED'] },
      },
      { $set: setFields },
      { new: true }
    );
    return updated ? mapDoc(updated) : null;
  },

  async applyAtomicAction(
    sessionId: string,
    params: {
      actionId: string;
      expectedSeq: number;
      publicPatch?: Record<string, unknown>;
      finalize?: {
        winnerId: string | null;
        reason: 'COMPLETED' | 'TIME_UP';
        finalSummary: Record<string, unknown>;
      };
      resultFactory: (nextSeq: number) => Record<string, unknown>;
    }
  ): Promise<{
    duplicate: boolean;
    session: any;
    seq: number;
    result: Record<string, unknown>;
  }> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockSessions.get(sessionId);
      if (!existing) {
        return { duplicate: false, session: null, seq: 0, result: {} };
      }
      const stateData = (existing.stateData ?? {}) as Record<string, any>;
      const processed = (stateData.processedActions ?? {}) as Record<
        string,
        Record<string, unknown>
      >;
      if (processed[params.actionId]) {
        return {
          duplicate: true,
          session: mapDoc(existing),
          seq: Number(stateData.seq ?? 0),
          result: processed[params.actionId]!,
        };
      }
      const currentSeq = Number(stateData.seq ?? 0);
      if (currentSeq !== params.expectedSeq || existing.status !== 'ACTIVE') {
        throw new ConflictError(
          'Stale game sequence or inactive session',
          'STALE_STATE'
        );
      }
      const nextSeq = currentSeq + 1;
      const resultPayload = params.resultFactory(nextSeq);
      const nextProcessed = { ...processed, [params.actionId]: resultPayload };
      const nextStateData = {
        ...stateData,
        publicState: {
          ...(stateData.publicState ?? {}),
          ...(params.publicPatch ?? {}),
          ...(params.finalize
            ? {
                serverEnded: true,
                completedByServer: true,
                serverResult: {
                  winnerId: params.finalize.winnerId,
                  reason: params.finalize.reason,
                  scores: (params.finalize.finalSummary.scores ?? {}) as Record<
                    string,
                    number
                  >,
                },
              }
            : {}),
        },
        seq: nextSeq,
        processedActions: nextProcessed,
      };
      const updated = {
        ...existing,
        stateData: nextStateData,
        ...(params.finalize
          ? {
              status: 'COMPLETED',
              winnerId: params.finalize.winnerId,
              finalSummary: params.finalize.finalSummary,
              endedAt: now,
            }
          : {}),
        updatedAt: now,
      };
      mockSessions.set(sessionId, updated);
      return {
        duplicate: false,
        session: mapDoc(updated),
        seq: nextSeq,
        result: resultPayload,
      };
    }

    const current = await this.getSession(sessionId);
    if (!current) {
      return { duplicate: false, session: null, seq: 0, result: {} };
    }
    const currentState = (current.stateData ?? {}) as Record<string, any>;
    const existingProcessed = (currentState.processedActions ?? {}) as Record<
      string,
      Record<string, unknown>
    >;
    if (existingProcessed[params.actionId]) {
      return {
        duplicate: true,
        session: current,
        seq: Number(currentState.seq ?? 0),
        result: existingProcessed[params.actionId]!,
      };
    }
    const currentSeq = Number(currentState.seq ?? 0);
    if (currentSeq !== params.expectedSeq || current.status !== 'ACTIVE') {
      throw new ConflictError(
        'Stale game sequence or inactive session',
        'STALE_STATE'
      );
    }

    const nextSeq = currentSeq + 1;
    const resultPayload = params.resultFactory(nextSeq);
    const seqCondition =
      params.expectedSeq === 0
        ? { $or: [{ 'stateData.seq': 0 }, { 'stateData.seq': { $exists: false } }] }
        : { 'stateData.seq': params.expectedSeq };

    const setFields: Record<string, unknown> = {
      'stateData.seq': nextSeq,
      [`stateData.processedActions.${params.actionId}`]: resultPayload,
      lastActivityAt: now,
      ...(current.mode === 'ASYNC'
        ? { expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000) }
        : {}),
    };
    if (params.publicPatch) {
      for (const [k, v] of Object.entries(params.publicPatch)) {
        setFields[`stateData.publicState.${k}`] = v;
      }
    }
    if (params.finalize) {
      setFields.status = 'COMPLETED';
      setFields.winnerId = params.finalize.winnerId;
      setFields.finalSummary = params.finalize.finalSummary;
      setFields.endedAt = now;
      setFields['stateData.publicState.serverEnded'] = true;
      setFields['stateData.publicState.completedByServer'] = true;
      setFields['stateData.publicState.serverResult'] = {
        winnerId: params.finalize.winnerId,
        reason: params.finalize.reason,
        scores: params.finalize.finalSummary.scores ?? {},
      };
    }

    const updatedDoc = await GameSessionModel.findOneAndUpdate(
      {
        _id: sessionId,
        status: 'ACTIVE',
        ...seqCondition,
        [`stateData.processedActions.${params.actionId}`]: { $exists: false },
      },
      { $set: setFields },
      { new: true }
    );

    if (!updatedDoc) {
      const rechecked = await this.getSession(sessionId);
      const recheckedProcessed = (
        rechecked?.stateData?.processedActions ?? {}
      ) as Record<string, Record<string, unknown>>;
      if (recheckedProcessed[params.actionId]) {
        return {
          duplicate: true,
          session: rechecked,
          seq: Number(rechecked.stateData?.seq ?? nextSeq),
          result: recheckedProcessed[params.actionId]!,
        };
      }
      throw new ConflictError(
        'Stale game sequence or inactive session',
        'STALE_STATE'
      );
    }

    return {
      duplicate: false,
      session: mapDoc(updatedDoc),
      seq: nextSeq,
      result: resultPayload,
    };
  },

  async transitionSessionStatus(
    sessionId: string,
    allowedFrom: string[],
    nextStatus: string
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockSessions.get(sessionId);
      if (existing && allowedFrom.includes(existing.status)) {
        const updated = {
          ...existing,
          status: nextStatus,
          ...(nextStatus === 'ABANDONED' ? { endedAt: now } : {}),
          updatedAt: now,
        };
        if (
          nextStatus === 'ABANDONED' &&
          updated.gameId === 'G69' &&
          updated.stateData?.publicState?.treasure
        ) {
          updated.stateData.publicState.treasure.phase = 'ABANDONED';
          updated.stateData.publicState.treasure.endReason = 'ABANDONED';
          updated.stateData.publicState.treasure.currentTurnUserId = null;
          updated.stateData.publicState.treasure.lastNotifiedTurnKey = null;
          updated.stateData.publicState.treasure.updatedAt = now.toISOString();
          if (updated.treasureSnapshot && typeof updated.treasureSnapshot === 'object') {
            updated.treasureSnapshot.phase = 'ABANDONED';
            updated.treasureSnapshot.endReason = 'ABANDONED';
            updated.treasureSnapshot.currentTurnUserId = null;
            updated.treasureSnapshot.lastNotifiedTurnKey = null;
            updated.treasureSnapshot.updatedAt = now.toISOString();
          }
        }
        if (
          nextStatus === 'ABANDONED' &&
          updated.gameId === 'G70' &&
          updated.stateData?.publicState?.dice &&
          ['ROLLING', 'BIDDING'].includes(updated.stateData.publicState.dice.phase)
        ) {
          updated.stateData.publicState.dice.phase = 'ABANDONED';
          updated.stateData.publicState.dice.currentTurnUserId = null;
          updated.stateData.publicState.dice.revealedRollsByUser = null;
          updated.stateData.publicState.dice.updatedAt = now.toISOString();
          if (updated.diceSnapshot && typeof updated.diceSnapshot === 'object') {
            updated.diceSnapshot.phase = 'ABANDONED';
            updated.diceSnapshot.currentTurnUserId = null;
            updated.diceSnapshot.revealedRollsByUser = null;
            updated.diceSnapshot.updatedAt = now.toISOString();
          }
        }
        mockSessions.set(sessionId, updated);
        return mapDoc(updated);
      }
      return null;
    }

    const setFields: Record<string, unknown> = { status: nextStatus as any };
    if (nextStatus === 'ABANDONED') {
      setFields.endedAt = now;
    }
    const iso = now.toISOString();
    const g70NonTerminal = ['ROLLING', 'BIDDING'];
    const g70AbandonStage = {
      $set: {
        status: 'ABANDONED',
        endedAt: { $ifNull: ['$endedAt', now] },
        'stateData.publicState.dice': {
          $cond: [
            {
              $and: [
                { $eq: [{ $type: '$stateData.publicState.dice' }, 'object'] },
                { $in: ['$stateData.publicState.dice.phase', g70NonTerminal] },
              ],
            },
            {
              $mergeObjects: [
                '$stateData.publicState.dice',
                {
                  phase: 'ABANDONED',
                  currentTurnUserId: null,
                  revealedRollsByUser: null,
                  updatedAt: iso,
                },
              ],
            },
            '$stateData.publicState.dice',
          ],
        },
        diceSnapshot: {
          $cond: [
            {
              $and: [
                { $eq: [{ $type: '$diceSnapshot' }, 'object'] },
                { $in: ['$diceSnapshot.phase', g70NonTerminal] },
              ],
            },
            {
              $mergeObjects: [
                '$diceSnapshot',
                {
                  phase: 'ABANDONED',
                  currentTurnUserId: null,
                  revealedRollsByUser: null,
                  updatedAt: iso,
                },
              ],
            },
            '$diceSnapshot',
          ],
        },
      },
    };
    const isG70Abandon =
      nextStatus === 'ABANDONED' &&
      (await GameSessionModel.findById(sessionId).select('gameId').lean())?.gameId === 'G70';
    const doc = isG70Abandon
      ? await GameSessionModel.findOneAndUpdate(
          {
            _id: sessionId,
            $or: [
              { status: { $in: allowedFrom as any } },
              {
                status: 'ABANDONED',
                gameId: 'G70',
                $or: [
                  { 'stateData.publicState.dice.phase': { $in: g70NonTerminal } },
                  { 'diceSnapshot.phase': { $in: g70NonTerminal } },
                ],
              },
            ],
          },
          [g70AbandonStage],
          { new: true, updatePipeline: true }
        )
      : await GameSessionModel.findOneAndUpdate(
          { _id: sessionId, status: { $in: allowedFrom as any } },
          { $set: setFields },
          { new: true }
        );
    const targetDoc =
      doc ??
      (nextStatus === 'ABANDONED'
        ? await GameSessionModel.findOne({ _id: sessionId, status: 'ABANDONED' })
        : null);
    if (targetDoc && nextStatus === 'ABANDONED' && targetDoc.gameId === 'G69') {
      const iso = now.toISOString();
      const nonTerminalPhases = ['HIDING', 'SEARCHING'];
      await GameSessionModel.updateOne(
        {
          _id: sessionId,
          'stateData.publicState.treasure.phase': { $in: nonTerminalPhases },
        },
        {
          $set: {
            'stateData.publicState.treasure.phase': 'ABANDONED',
            'stateData.publicState.treasure.endReason': 'ABANDONED',
            'stateData.publicState.treasure.currentTurnUserId': null,
            'stateData.publicState.treasure.lastNotifiedTurnKey': null,
            'stateData.publicState.treasure.updatedAt': iso,
          },
        }
      );
      await GameSessionModel.updateOne(
        {
          _id: sessionId,
          'treasureSnapshot.phase': { $in: nonTerminalPhases },
        },
        {
          $set: {
            'treasureSnapshot.phase': 'ABANDONED',
            'treasureSnapshot.endReason': 'ABANDONED',
            'treasureSnapshot.currentTurnUserId': null,
            'treasureSnapshot.lastNotifiedTurnKey': null,
            'treasureSnapshot.updatedAt': iso,
          },
        }
      );
      const refreshed = await GameSessionModel.findById(sessionId).lean();
      return refreshed ? mapDoc(refreshed) : mapDoc(targetDoc);
    }
    if (targetDoc && nextStatus === 'ABANDONED' && targetDoc.gameId === 'G70') {
      const iso = now.toISOString();
      const nonTerminalPhases = ['ROLLING', 'BIDDING'];
      await GameSessionModel.updateOne(
        {
          _id: sessionId,
          'stateData.publicState.dice.phase': { $in: nonTerminalPhases },
        },
        {
          $set: {
            'stateData.publicState.dice.phase': 'ABANDONED',
            'stateData.publicState.dice.currentTurnUserId': null,
            'stateData.publicState.dice.revealedRollsByUser': null,
            'stateData.publicState.dice.updatedAt': iso,
          },
        }
      );
      await GameSessionModel.updateOne(
        {
          _id: sessionId,
          'diceSnapshot.phase': { $in: nonTerminalPhases },
        },
        {
          $set: {
            'diceSnapshot.phase': 'ABANDONED',
            'diceSnapshot.currentTurnUserId': null,
            'diceSnapshot.revealedRollsByUser': null,
            'diceSnapshot.updatedAt': iso,
          },
        }
      );
      const refreshed = await GameSessionModel.findById(sessionId).lean();
      return refreshed ? mapDoc(refreshed) : mapDoc(targetDoc);
    }
    return doc ? mapDoc(doc) : null;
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
  }): Promise<{ participant: any; created: boolean }> {
    const now = new Date();
    const participantId = randomUUID();

    if (!isDatabaseEnabled()) {
      const existing = await this.getParticipantByUserId(
        participantData.sessionId,
        participantData.userId
      );
      if (existing) {
        if (existing.status === 'LEFT' || existing.status === 'DISCONNECTED') {
          const restored = await this.updateParticipantStatus(
            existing.id,
            participantData.status
          );
          return { participant: restored ?? existing, created: false };
        }
        return { participant: existing, created: false };
      }

      const record = {
        id: participantId,
        sessionId: participantData.sessionId,
        userId: participantData.userId,
        role: participantData.role,
        status: participantData.status,
        score: 0,
        answersData: {},
        joinedAt: now,
        lastActiveAt: now,
      };
      mockParticipants.set(participantId, record);
      return { participant: record, created: true };
    }

    const result = await GameParticipantModel.findOneAndUpdate(
      {
        sessionId: participantData.sessionId,
        userId: participantData.userId,
      },
      {
        $setOnInsert: {
          sessionId: participantData.sessionId,
          userId: participantData.userId,
          role: participantData.role as any,
          status: participantData.status as any,
          joinedAt: now,
        },
        $set: { lastActiveAt: now },
      },
      { upsert: true, new: true, includeResultMetadata: true }
    );

    const updatedExisting = Boolean(result.lastErrorObject?.updatedExisting);
    let participant = mapDoc(result.value);
    if (
      updatedExisting &&
      (participant.status === 'LEFT' || participant.status === 'DISCONNECTED')
    ) {
      participant =
        (await this.updateParticipantStatus(
          participant.id,
          participantData.status
        )) ?? participant;
    }

    return { participant, created: !updatedExisting };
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

  async createOrGetPendingInvitation(input: {
    gameId: string;
    matchId: string;
    inviterId: string;
    inviteeId: string;
    mode: 'LIVE' | 'ASYNC';
    expiresAt: Date;
    idempotencyKey?: string;
  }): Promise<{ invitation: any; created: boolean }> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const inv of mockInvitations.values()) {
        if (
          inv.status === 'PENDING' &&
          inv.matchId === input.matchId &&
          new Date(inv.expiresAt) <= now
        ) {
          inv.status = 'EXPIRED';
          inv.respondedAt = now;
        }
      }
      if (input.idempotencyKey) {
        for (const inv of mockInvitations.values()) {
          if (
            inv.inviterId === input.inviterId &&
            inv.idempotencyKey === input.idempotencyKey
          ) {
            return { invitation: mapInvitationDoc(inv), created: false };
          }
        }
      }
      for (const inv of mockInvitations.values()) {
        if (inv.matchId === input.matchId && inv.status === 'PENDING') {
          if (inv.inviterId === input.inviterId && inv.gameId === input.gameId) {
            return { invitation: mapInvitationDoc(inv), created: false };
          }
          throw new ConflictError(
            'A pending game invitation already exists for this match',
            'INVITE_ALREADY_PENDING'
          );
        }
      }
      const record = {
        id: randomUUID(),
        gameId: input.gameId,
        matchId: input.matchId,
        inviterId: input.inviterId,
        inviteeId: input.inviteeId,
        mode: input.mode,
        status: 'PENDING',
        sessionId: null,
        idempotencyKey: input.idempotencyKey ?? null,
        respondedAt: null,
        expiresAt: input.expiresAt,
        createdAt: now,
        updatedAt: now,
      };
      mockInvitations.set(record.id, record);
      return { invitation: mapInvitationDoc(record), created: true };
    }

    // Expire any stale PENDING invitations for this match first
    await GameInvitationModel.updateMany(
      { matchId: input.matchId, status: 'PENDING', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED', respondedAt: now } }
    );

    if (input.idempotencyKey) {
      const byKey = await GameInvitationModel.findOne({
        inviterId: input.inviterId,
        idempotencyKey: input.idempotencyKey,
      }).lean();
      if (byKey) {
        return { invitation: mapInvitationDoc(byKey), created: false };
      }
    }

    const existingPending = await GameInvitationModel.findOne({
      matchId: input.matchId,
      status: 'PENDING',
    }).lean();
    if (existingPending) {
      if (
        existingPending.inviterId === input.inviterId &&
        existingPending.gameId === input.gameId
      ) {
        return { invitation: mapInvitationDoc(existingPending), created: false };
      }
      throw new ConflictError(
        'A pending game invitation already exists for this match',
        'INVITE_ALREADY_PENDING'
      );
    }

    try {
      const created = await GameInvitationModel.create({
        gameId: input.gameId,
        matchId: input.matchId,
        inviterId: input.inviterId,
        inviteeId: input.inviteeId,
        mode: input.mode,
        status: 'PENDING',
        expiresAt: input.expiresAt,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      });
      return { invitation: mapInvitationDoc(created), created: true };
    } catch (err: any) {
      if (err?.code === 11000) {
        const retryExisting =
          (input.idempotencyKey
            ? await GameInvitationModel.findOne({
                inviterId: input.inviterId,
                idempotencyKey: input.idempotencyKey,
              }).lean()
            : null) ??
          (await GameInvitationModel.findOne({
            matchId: input.matchId,
            status: 'PENDING',
          }).lean());
        if (
          retryExisting &&
          retryExisting.inviterId === input.inviterId &&
          retryExisting.gameId === input.gameId
        ) {
          return { invitation: mapInvitationDoc(retryExisting), created: false };
        }
        throw new ConflictError(
          'A pending game invitation already exists for this match',
          'INVITE_ALREADY_PENDING'
        );
      }
      throw err;
    }
  },

  async getInvitation(invitationId: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const inv = mockInvitations.get(invitationId);
      if (!inv) return null;
      if (inv.status === 'PENDING' && new Date(inv.expiresAt) <= new Date()) {
        inv.status = 'EXPIRED';
        inv.respondedAt = new Date();
      }
      return mapInvitationDoc(inv);
    }
    const doc = await GameInvitationModel.findById(invitationId).lean();
    if (!doc) return null;
    if (doc.status === 'PENDING' && new Date(doc.expiresAt) <= new Date()) {
      const expired = await GameInvitationModel.findOneAndUpdate(
        { _id: invitationId, status: 'PENDING', expiresAt: { $lte: new Date() } },
        { $set: { status: 'EXPIRED', respondedAt: new Date() } },
        { new: true }
      ).lean();
      return mapInvitationDoc(expired ?? doc);
    }
    return mapInvitationDoc(doc);
  },

  async respondInvitationAtomically(
    invitationId: string,
    targetStatus: 'ACCEPTED' | 'DECLINED' | 'CANCELLED'
  ): Promise<{ invitation: any; transitioned: boolean }> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const inv = mockInvitations.get(invitationId);
      if (!inv) {
        return { invitation: null, transitioned: false };
      }
      if (inv.status === 'PENDING' && new Date(inv.expiresAt) <= now) {
        inv.status = 'EXPIRED';
        inv.respondedAt = now;
        throw new ConflictError('Invitation has expired', 'INVITE_EXPIRED');
      }
      if (inv.status !== 'PENDING') {
        if (inv.status === targetStatus) {
          return { invitation: mapInvitationDoc(inv), transitioned: false };
        }
        throw new ConflictError(
          `Invitation already ${inv.status.toLowerCase()}`,
          inv.status === 'EXPIRED' ? 'INVITE_EXPIRED' : 'CONFLICT'
        );
      }
      inv.status = targetStatus;
      inv.respondedAt = now;
      inv.updatedAt = now;
      return { invitation: mapInvitationDoc(inv), transitioned: true };
    }

    await GameInvitationModel.updateOne(
      { _id: invitationId, status: 'PENDING', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED', respondedAt: now } }
    );

    const updated = await GameInvitationModel.findOneAndUpdate(
      { _id: invitationId, status: 'PENDING', expiresAt: { $gt: now } },
      { $set: { status: targetStatus, respondedAt: now } },
      { new: true }
    ).lean();

    if (updated) {
      return { invitation: mapInvitationDoc(updated), transitioned: true };
    }

    const current = await GameInvitationModel.findById(invitationId).lean();
    if (!current) return { invitation: null, transitioned: false };
    if (current.status === targetStatus) {
      return { invitation: mapInvitationDoc(current), transitioned: false };
    }
    if (current.status === 'EXPIRED') {
      throw new ConflictError('Invitation has expired', 'INVITE_EXPIRED');
    }
    throw new ConflictError(
      `Invitation already ${current.status.toLowerCase()}`,
      'CONFLICT'
    );
  },

  async setInvitationSessionId(
    invitationId: string,
    sessionId: string
  ): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const inv = mockInvitations.get(invitationId);
      if (!inv) return null;
      inv.sessionId = sessionId;
      inv.updatedAt = new Date();
      return mapInvitationDoc(inv);
    }
    const updated = await GameInvitationModel.findByIdAndUpdate(
      invitationId,
      { $set: { sessionId } },
      { new: true }
    ).lean();
    return updated ? mapInvitationDoc(updated) : null;
  },

  async getSessionByInvitationId(invitationId: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      for (const s of mockSessions.values()) {
        if (s.invitationId === invitationId && !s.isRematch) return mapDoc(s);
      }
      return null;
    }
    const doc = await GameSessionModel.findOne({
      invitationId,
      isRematch: { $ne: true },
    }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async expireAllDueInvitations(): Promise<any[]> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const expired: any[] = [];
      for (const inv of mockInvitations.values()) {
        if (inv.status === 'PENDING' && new Date(inv.expiresAt) <= now) {
          inv.status = 'EXPIRED';
          inv.respondedAt = now;
          expired.push(mapInvitationDoc(inv));
        }
      }
      return expired;
    }
    const due = await GameInvitationModel.find({
      status: 'PENDING',
      expiresAt: { $lte: now },
    }).lean();
    if (due.length === 0) return [];
    const ids = due.map((d) => d._id);
    await GameInvitationModel.updateMany(
      { _id: { $in: ids }, status: 'PENDING' },
      { $set: { status: 'EXPIRED', respondedAt: now } }
    );
    return due.map((d) =>
      mapInvitationDoc({ ...d, status: 'EXPIRED', respondedAt: now })
    );
  },

  async listActiveForUser(userId: string): Promise<{
    sessions: any[];
    invitations: any[];
  }> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const participantSessionIds = new Set(
        [...mockParticipants.values()]
          .filter((p) => p.userId === userId && p.status !== 'LEFT')
          .map((p) => p.sessionId)
      );
      const sessions = [...mockSessions.values()]
        .filter(
          (s) =>
            (s.hostId === userId || participantSessionIds.has(s.id)) &&
            ['WAITING', 'ACTIVE', 'PAUSED'].includes(s.status)
        )
        .map(mapDoc);
      const invitations = [...mockInvitations.values()]
        .filter(
          (i) =>
            (i.inviterId === userId || i.inviteeId === userId) &&
            i.status === 'PENDING' &&
            new Date(i.expiresAt) > now
        )
        .map(mapInvitationDoc);
      return { sessions, invitations };
    }

    await GameInvitationModel.updateMany(
      { status: 'PENDING', expiresAt: { $lte: now } },
      { $set: { status: 'EXPIRED', respondedAt: now } }
    );

    const participantRows = await GameParticipantModel.find({
      userId,
      status: { $ne: 'LEFT' },
    })
      .select({ sessionId: 1 })
      .lean();
    const sessionIds = participantRows.map((p) => p.sessionId);

    const [sessionDocs, invitationDocs] = await Promise.all([
      GameSessionModel.find({
        _id: { $in: sessionIds },
        status: { $in: ['WAITING', 'ACTIVE', 'PAUSED'] },
      })
        .sort({ updatedAt: -1 })
        .lean(),
      GameInvitationModel.find({
        $or: [{ inviterId: userId }, { inviteeId: userId }],
        status: 'PENDING',
        expiresAt: { $gt: now },
      })
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    return {
      sessions: sessionDocs.map(mapDoc),
      invitations: invitationDocs.map(mapInvitationDoc),
    };
  },

  async pauseSessionForDisconnect(
    sessionId: string,
    disconnectedUserId: string,
    graceEndsAt: Date
  ): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || s.status !== 'ACTIVE' || s.mode !== 'LIVE') return null;
      s.status = 'PAUSED';
      s.disconnectedUserId = disconnectedUserId;
      s.graceEndsAt = graceEndsAt;
      s.updatedAt = new Date();
      return mapDoc(s);
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, status: 'ACTIVE', mode: 'LIVE' },
      {
        $set: {
          status: 'PAUSED',
          disconnectedUserId,
          graceEndsAt,
        },
      },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async pauseSessionManually(
    sessionId: string,
    pausedByUserId: string
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || s.status !== 'ACTIVE') return null;
      s.status = 'PAUSED';
      s.disconnectedUserId = null;
      s.graceEndsAt = null;
      s.stateData = {
        ...(s.stateData ?? {}),
        publicState: {
          ...((s.stateData?.publicState as Record<string, unknown>) ?? {}),
          pausedBy: pausedByUserId,
        },
      };
      s.updatedAt = now;
      return mapDoc(s);
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, status: 'ACTIVE' },
      {
        $set: {
          status: 'PAUSED',
          disconnectedUserId: null,
          graceEndsAt: null,
          'stateData.publicState.pausedBy': pausedByUserId,
        },
      },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async resumePausedSession(
    sessionId: string,
    resumingUserId: string
  ): Promise<{ session: any | null; expired: boolean; wrongPlayer: boolean }> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || s.status !== 'PAUSED') {
        return { session: s ? mapDoc(s) : null, expired: false, wrongPlayer: false };
      }
      if (s.graceEndsAt && new Date(s.graceEndsAt) <= now) {
        s.status = 'ABANDONED';
        s.endedAt = now;
        s.updatedAt = now;
        if (
          s.gameId === 'G70' &&
          s.stateData?.publicState?.dice &&
          ['ROLLING', 'BIDDING'].includes(s.stateData.publicState.dice.phase)
        ) {
          s.stateData.publicState.dice.phase = 'ABANDONED';
          s.stateData.publicState.dice.currentTurnUserId = null;
          s.stateData.publicState.dice.revealedRollsByUser = null;
          s.stateData.publicState.dice.updatedAt = now.toISOString();
          if (s.diceSnapshot && typeof s.diceSnapshot === 'object') {
            s.diceSnapshot.phase = 'ABANDONED';
            s.diceSnapshot.currentTurnUserId = null;
            s.diceSnapshot.revealedRollsByUser = null;
            s.diceSnapshot.updatedAt = now.toISOString();
          }
        }
        return { session: mapDoc(s), expired: true, wrongPlayer: false };
      }
      if (s.disconnectedUserId && s.disconnectedUserId !== resumingUserId) {
        return { session: mapDoc(s), expired: false, wrongPlayer: true };
      }
      s.status = 'ACTIVE';
      s.disconnectedUserId = null;
      s.graceEndsAt = null;
      if (s.stateData?.publicState?.hockey && s.stateData.publicState.hockey.phase === 'PAUSED') {
        const h = s.stateData.publicState.hockey;
        const restoreCountdown = h.prePausePhase === 'READY_COUNTDOWN';
        const nextPhase = restoreCountdown ? 'READY_COUNTDOWN' : 'PLAYING';
        const nextCountdownEndsAt = restoreCountdown
          ? new Date(now.getTime() + Math.max(500, Number(h.pausedCountdownRemainingMs ?? 1500))).toISOString()
          : null;
        h.phase = nextPhase;
        h.countdownEndsAt = nextCountdownEndsAt;
        h.prePausePhase = null;
        h.pausedCountdownRemainingMs = null;
        h.lastPhysicsAt = now.toISOString();
        h.updatedAt = now.toISOString();
        if (s.hockeySnapshot) {
          s.hockeySnapshot.phase = nextPhase;
          s.hockeySnapshot.countdownEndsAt = nextCountdownEndsAt;
          s.hockeySnapshot.prePausePhase = null;
          s.hockeySnapshot.pausedCountdownRemainingMs = null;
          s.hockeySnapshot.lastPhysicsAt = now.toISOString();
          s.hockeySnapshot.updatedAt = now.toISOString();
        }
      }
      if (s.stateData?.publicState?.tower && s.stateData.publicState.tower.phase === 'PAUSED') {
        s.stateData.publicState.tower.phase = 'PLAYING';
        s.stateData.publicState.tower.prePausePhase = null;
        s.stateData.publicState.tower.lastTickAt = now.toISOString();
        if (s.towerSnapshot) {
          s.towerSnapshot.phase = 'PLAYING';
          s.towerSnapshot.prePausePhase = null;
          s.towerSnapshot.lastTickAt = now.toISOString();
        }
      }
      if (s.stateData?.publicState?.duel && s.stateData.publicState.duel.phase === 'PAUSED') {
        const d = s.stateData.publicState.duel;
        d.phase = 'WAITING_GO';
        d.prePausePhase = null;
        d.cueIssuedAt = null;
        d.cueIssuedAtMs = null;
        d.cueAcks = {};
        d.taps = {};
        d.roundId = `duel-r${d.roundNumber ?? 1}-${randomUUID().slice(0, 8)}`;
        d.updatedAt = now.toISOString();
        s.stateData.privateDuel = { scheduledGoAtMs: now.getTime() + generateDuelDelayMs() };
        if (s.duelSnapshot) {
          s.duelSnapshot = { ...d };
        }
      }
      if (s.stateData?.publicState?.draw && s.stateData.publicState.draw.phase === 'PAUSED') {
        const dr = s.stateData.publicState.draw;
        const restorePhase =
          dr.prePausePhase === 'TURN_RESULT' ? 'TURN_RESULT' : 'DRAWING';
        const remainingMs = Math.max(0, Number(dr.pausedRemainingMs ?? 0));
        dr.phase = restorePhase;
        dr.prePausePhase = null;
        dr.pausedRemainingMs = null;
        if (restorePhase === 'DRAWING') {
          dr.turnEndsAtMs = now.getTime() + remainingMs;
          dr.turnEndsAt = new Date(dr.turnEndsAtMs).toISOString();
        }
        dr.updatedAt = now.toISOString();
        if (s.drawSnapshot) {
          s.drawSnapshot = { ...dr };
        }
      }
      s.lastActivityAt = now;
      s.updatedAt = now;
      return { session: mapDoc(s), expired: false, wrongPlayer: false };
    }

    // Atomically abandon (and repair partially abandoned G70) if grace deadline already expired
    const g70LateIso = now.toISOString();
    const g70LateNonTerminal = ['ROLLING', 'BIDDING'];
    const abandonedDue = await GameSessionModel.findOneAndUpdate(
      {
        _id: sessionId,
        $or: [
          {
            status: 'PAUSED',
            graceEndsAt: { $ne: null, $lte: now },
          },
          {
            status: 'ABANDONED',
            gameId: 'G70',
            graceEndsAt: { $ne: null, $lte: now },
            $or: [
              { 'stateData.publicState.dice.phase': { $in: g70LateNonTerminal } },
              { 'diceSnapshot.phase': { $in: g70LateNonTerminal } },
            ],
          },
        ],
      },
      [
        {
          $set: {
            status: 'ABANDONED',
            endedAt: { $ifNull: ['$endedAt', now] },
            'stateData.publicState.dice': {
              $cond: [
                {
                  $and: [
                    { $eq: ['$gameId', 'G70'] },
                    { $eq: [{ $type: '$stateData.publicState.dice' }, 'object'] },
                    { $in: ['$stateData.publicState.dice.phase', g70LateNonTerminal] },
                  ],
                },
                {
                  $mergeObjects: [
                    '$stateData.publicState.dice',
                    {
                      phase: 'ABANDONED',
                      currentTurnUserId: null,
                      revealedRollsByUser: null,
                      updatedAt: g70LateIso,
                    },
                  ],
                },
                '$stateData.publicState.dice',
              ],
            },
            diceSnapshot: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$gameId', 'G70'] },
                    { $eq: [{ $type: '$diceSnapshot' }, 'object'] },
                    { $in: ['$diceSnapshot.phase', g70LateNonTerminal] },
                  ],
                },
                {
                  $mergeObjects: [
                    '$diceSnapshot',
                    {
                      phase: 'ABANDONED',
                      currentTurnUserId: null,
                      revealedRollsByUser: null,
                      updatedAt: g70LateIso,
                    },
                  ],
                },
                '$diceSnapshot',
              ],
            },
          },
        },
      ],
      { new: true, updatePipeline: true }
    ).lean();
    if (abandonedDue) {
      return { session: mapDoc(abandonedDue), expired: true, wrongPlayer: false };
    }

    // Read whether session has hockey/tower/duel/draw state & prePausePhase so status and phase flip atomically together
    const preCheck = await GameSessionModel.findById(sessionId)
      .select('stateData.publicState.hockey stateData.publicState.tower stateData.publicState.duel stateData.publicState.draw')
      .lean();
    const prevPublic = (preCheck?.stateData as Record<string, any> | undefined)
      ?.publicState;
    const prevHockey = prevPublic?.hockey;
    const hasHockey = Boolean(prevHockey);
    const hasTower = Boolean(prevPublic?.tower);
    const prevDuel = prevPublic?.duel;
    const hasDuel = Boolean(prevDuel);
    const prevDraw = prevPublic?.draw;
    const hasDraw = Boolean(prevDraw);
    const restoreCountdown =
      hasHockey && prevHockey.prePausePhase === 'READY_COUNTDOWN';
    const restoredPhase = restoreCountdown ? 'READY_COUNTDOWN' : 'PLAYING';
    const restoredCountdownEndsAt = restoreCountdown
      ? new Date(
          now.getTime() +
            Math.max(500, Number(prevHockey.pausedCountdownRemainingMs ?? 1500))
        ).toISOString()
      : null;
    const nowIso = now.toISOString();
    const freshDuelRoundId = hasDuel
      ? `duel-r${Number(prevDuel.roundNumber ?? 1)}-${randomUUID().slice(0, 8)}`
      : null;
    const freshDuelScheduledAt = now.getTime() + generateDuelDelayMs();
    const drawRestorePhase =
      hasDraw && prevDraw.prePausePhase === 'TURN_RESULT'
        ? 'TURN_RESULT'
        : 'DRAWING';
    const drawRemainingMs = hasDraw
      ? Math.max(0, Number(prevDraw.pausedRemainingMs ?? 0))
      : 0;
    const drawResumedEndsAtMs =
      hasDraw && drawRestorePhase === 'DRAWING'
        ? now.getTime() + drawRemainingMs
        : null;
    const drawResumedEndsAt = drawResumedEndsAtMs
      ? new Date(drawResumedEndsAtMs).toISOString()
      : null;

    // Atomically resume only if grace is valid and disconnectedUserId (when set) matches resumingUserId
    const updated = await GameSessionModel.findOneAndUpdate(
      {
        _id: sessionId,
        status: 'PAUSED',
        $and: [
          { $or: [{ graceEndsAt: null }, { graceEndsAt: { $gt: now } }] },
          {
            $or: [
              { disconnectedUserId: null },
              { disconnectedUserId: resumingUserId },
            ],
          },
        ],
      },
      {
        $set: {
          status: 'ACTIVE',
          disconnectedUserId: null,
          graceEndsAt: null,
          lastActivityAt: now,
          ...(hasHockey
            ? {
                'stateData.publicState.hockey.phase': restoredPhase,
                'stateData.publicState.hockey.countdownEndsAt':
                  restoredCountdownEndsAt,
                'stateData.publicState.hockey.prePausePhase': null,
                'stateData.publicState.hockey.pausedCountdownRemainingMs': null,
                'stateData.publicState.hockey.lastPhysicsAt': nowIso,
                'stateData.publicState.hockey.updatedAt': nowIso,
                'hockeySnapshot.phase': restoredPhase,
                'hockeySnapshot.countdownEndsAt': restoredCountdownEndsAt,
                'hockeySnapshot.prePausePhase': null,
                'hockeySnapshot.pausedCountdownRemainingMs': null,
                'hockeySnapshot.lastPhysicsAt': nowIso,
                'hockeySnapshot.updatedAt': nowIso,
              }
            : {}),
          ...(hasTower
            ? {
                'stateData.publicState.tower.phase': 'PLAYING',
                'stateData.publicState.tower.prePausePhase': null,
                'stateData.publicState.tower.lastTickAt': nowIso,
                'towerSnapshot.phase': 'PLAYING',
                'towerSnapshot.prePausePhase': null,
                'towerSnapshot.lastTickAt': nowIso,
              }
            : {}),
          ...(hasDuel && freshDuelRoundId
            ? {
                'stateData.publicState.duel.phase': 'WAITING_GO',
                'stateData.publicState.duel.prePausePhase': null,
                'stateData.publicState.duel.roundId': freshDuelRoundId,
                'stateData.publicState.duel.cueIssuedAt': null,
                'stateData.publicState.duel.cueIssuedAtMs': null,
                'stateData.publicState.duel.cueAcks': {},
                'stateData.publicState.duel.taps': {},
                'stateData.publicState.duel.updatedAt': nowIso,
                'stateData.privateDuel': { scheduledGoAtMs: freshDuelScheduledAt },
                'duelSnapshot.phase': 'WAITING_GO',
                'duelSnapshot.roundId': freshDuelRoundId,
                'duelSnapshot.updatedAt': nowIso,
              }
            : {}),
          ...(hasDraw
            ? {
                'stateData.publicState.draw.phase': drawRestorePhase,
                'stateData.publicState.draw.prePausePhase': null,
                'stateData.publicState.draw.pausedRemainingMs': null,
                'stateData.publicState.draw.updatedAt': nowIso,
                'drawSnapshot.phase': drawRestorePhase,
                'drawSnapshot.updatedAt': nowIso,
                ...(drawRestorePhase === 'DRAWING' && drawResumedEndsAtMs && drawResumedEndsAt
                  ? {
                      'stateData.publicState.draw.turnEndsAtMs': drawResumedEndsAtMs,
                      'stateData.publicState.draw.turnEndsAt': drawResumedEndsAt,
                      'drawSnapshot.turnEndsAtMs': drawResumedEndsAtMs,
                      'drawSnapshot.turnEndsAt': drawResumedEndsAt,
                    }
                  : {}),
              }
            : {}),
        },
      },
      { new: true }
    ).lean();
    if (updated) {
      return { session: mapDoc(updated), expired: false, wrongPlayer: false };
    }

    const current = await GameSessionModel.findById(sessionId).lean();
    if (!current) {
      return { session: null, expired: false, wrongPlayer: false };
    }
    const wrongPlayer = Boolean(
      current.status === 'PAUSED' &&
        current.disconnectedUserId &&
        current.disconnectedUserId !== resumingUserId
    );
    return { session: mapDoc(current), expired: false, wrongPlayer };
  },

  async abandonDueGraceAndInactiveSessions(): Promise<any[]> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const abandoned: any[] = [];
      for (const s of mockSessions.values()) {
        const graceExpired =
          s.status === 'PAUSED' && s.graceEndsAt && new Date(s.graceEndsAt) <= now;
        const asyncExpired =
          s.mode === 'ASYNC' &&
          ['WAITING', 'ACTIVE'].includes(s.status) &&
          s.expiresAt &&
          new Date(s.expiresAt) <= now;
        if (graceExpired || asyncExpired) {
          s.status = 'ABANDONED';
          s.endedAt = now;
          s.updatedAt = now;
          if (s.gameId === 'G67' && s.stateData?.publicState?.canvas) {
            s.stateData.publicState.canvas.phase = 'EXPIRED';
            s.stateData.publicState.canvas.revealedTopStrokes = null;
            s.stateData.publicState.canvas.revealedBottomStrokes = null;
            s.stateData.publicState.canvas.updatedAt = now.toISOString();
            s.canvasSnapshot = { ...s.stateData.publicState.canvas };
          }
          if (
            s.gameId === 'G70' &&
            s.stateData?.publicState?.dice &&
            ['ROLLING', 'BIDDING'].includes(s.stateData.publicState.dice.phase)
          ) {
            s.stateData.publicState.dice.phase = 'ABANDONED';
            s.stateData.publicState.dice.currentTurnUserId = null;
            s.stateData.publicState.dice.revealedRollsByUser = null;
            s.stateData.publicState.dice.updatedAt = now.toISOString();
            if (s.diceSnapshot && typeof s.diceSnapshot === 'object') {
              s.diceSnapshot.phase = 'ABANDONED';
              s.diceSnapshot.currentTurnUserId = null;
              s.diceSnapshot.revealedRollsByUser = null;
              s.diceSnapshot.updatedAt = now.toISOString();
            }
          }
          abandoned.push(mapDoc(s));
        }
      }
      return abandoned;
    }

    const due = await GameSessionModel.find({
      $or: [
        { status: 'PAUSED', graceEndsAt: { $ne: null, $lte: now } },
        {
          mode: 'ASYNC',
          status: { $in: ['WAITING', 'ACTIVE'] },
          expiresAt: { $ne: null, $lte: now },
        },
      ],
    }).lean();
    if (due.length === 0) return [];

    const ids = due.map((d) => d._id);
    const abandoned: any[] = [];
    for (const d of due) {
      const filter: Record<string, unknown> =
        d.mode === 'ASYNC'
          ? {
              _id: d._id,
              mode: 'ASYNC',
              status: { $in: ['WAITING', 'ACTIVE'] },
              expiresAt: { $ne: null, $lte: now },
            }
          : {
              _id: d._id,
              status: 'PAUSED',
              graceEndsAt: { $ne: null, $lte: now },
            };
      const setFields: Record<string, unknown> = { status: 'ABANDONED', endedAt: now };
      if (d.gameId === 'G67' && d.stateData?.publicState?.canvas) {
        setFields['stateData.publicState.canvas.phase'] = 'EXPIRED';
        setFields['stateData.publicState.canvas.revealedTopStrokes'] = null;
        setFields['stateData.publicState.canvas.revealedBottomStrokes'] = null;
        setFields['stateData.publicState.canvas.updatedAt'] = now.toISOString();
        if (d.canvasSnapshot && typeof d.canvasSnapshot === 'object') {
          setFields['canvasSnapshot.phase'] = 'EXPIRED';
          setFields['canvasSnapshot.revealedTopStrokes'] = null;
          setFields['canvasSnapshot.revealedBottomStrokes'] = null;
          setFields['canvasSnapshot.updatedAt'] = now.toISOString();
        }
      }
      if (d.gameId === 'G69' && d.stateData?.publicState?.treasure) {
        setFields['stateData.publicState.treasure.phase'] = 'EXPIRED';
        setFields['stateData.publicState.treasure.endReason'] = 'EXPIRED';
        setFields['stateData.publicState.treasure.currentTurnUserId'] = null;
        setFields['stateData.publicState.treasure.lastNotifiedTurnKey'] = null;
        setFields['stateData.publicState.treasure.updatedAt'] = now.toISOString();
        if (d.treasureSnapshot && typeof d.treasureSnapshot === 'object') {
          setFields['treasureSnapshot.phase'] = 'EXPIRED';
          setFields['treasureSnapshot.endReason'] = 'EXPIRED';
          setFields['treasureSnapshot.currentTurnUserId'] = null;
          setFields['treasureSnapshot.lastNotifiedTurnKey'] = null;
          setFields['treasureSnapshot.updatedAt'] = now.toISOString();
        }
      }
      if (
        d.gameId === 'G70' &&
        d.stateData?.publicState?.dice &&
        ['ROLLING', 'BIDDING'].includes(d.stateData.publicState.dice.phase)
      ) {
        setFields['stateData.publicState.dice.phase'] = 'ABANDONED';
        setFields['stateData.publicState.dice.currentTurnUserId'] = null;
        setFields['stateData.publicState.dice.revealedRollsByUser'] = null;
        setFields['stateData.publicState.dice.updatedAt'] = now.toISOString();
        if (d.diceSnapshot && typeof d.diceSnapshot === 'object') {
          setFields['diceSnapshot.phase'] = 'ABANDONED';
          setFields['diceSnapshot.currentTurnUserId'] = null;
          setFields['diceSnapshot.revealedRollsByUser'] = null;
          setFields['diceSnapshot.updatedAt'] = now.toISOString();
        }
      }
      const updated = await GameSessionModel.findOneAndUpdate(
        filter,
        { $set: setFields },
        { new: true }
      ).lean();
      if (updated) abandoned.push(mapDoc(updated));
    }
    return abandoned;
  },

  async abandonActiveSessionsForMatch(matchId: string): Promise<any[]> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const abandoned: any[] = [];
      for (const s of mockSessions.values()) {
        if (
          s.matchId === matchId &&
          ['WAITING', 'ACTIVE', 'PAUSED'].includes(s.status)
        ) {
          s.status = 'ABANDONED';
          s.endedAt = now;
          s.updatedAt = now;
          if (s.gameId === 'G69' && s.stateData?.publicState?.treasure) {
            s.stateData.publicState.treasure.phase = 'ABANDONED';
            s.stateData.publicState.treasure.endReason = 'ABANDONED';
            s.stateData.publicState.treasure.currentTurnUserId = null;
            s.stateData.publicState.treasure.lastNotifiedTurnKey = null;
            s.stateData.publicState.treasure.updatedAt = now.toISOString();
          }
          abandoned.push(mapDoc(s));
        }
      }
      for (const inv of mockInvitations.values()) {
        if (inv.matchId === matchId && inv.status === 'PENDING') {
          inv.status = 'CANCELLED';
          inv.respondedAt = now;
        }
      }
      return abandoned;
    }

    const activeStatuses: Array<'WAITING' | 'ACTIVE' | 'PAUSED'> = ['WAITING', 'ACTIVE', 'PAUSED'];
    const active = await GameSessionModel.find({ matchId, status: { $in: activeStatuses } })
      .select('_id gameId')
      .lean();

    // Evaluate both views at write time, including when the grid was locked during cleanup.
    const playing = ['HIDING', 'SEARCHING'];
    const endGrid = (path: string) => ({
      $cond: [
        { $in: [`$${path}.phase`, playing] },
        { $mergeObjects: [`$${path}`, {
          phase: 'ABANDONED',
          endReason: 'ABANDONED',
          currentTurnUserId: null,
          lastNotifiedTurnKey: null,
          updatedAt: now.toISOString(),
        }] },
        `$${path}`,
      ],
    });
    const grids = {
      'stateData.publicState.treasure': endGrid('stateData.publicState.treasure'),
      treasureSnapshot: endGrid('treasureSnapshot'),
    };

    // Repair interrupted older writes without sending a second game:ended event.
    await GameSessionModel.updateMany(
      {
        matchId, gameId: 'G69', status: 'ABANDONED',
        $or: [
          { 'stateData.publicState.treasure.phase': { $in: playing } },
          { 'treasureSnapshot.phase': { $in: playing } },
        ],
      },
      [{ $set: grids }],
      { updatePipeline: true }
    );
    await GameInvitationModel.updateMany(
      { matchId, status: 'PENDING' },
      { $set: { status: 'CANCELLED', respondedAt: now } }
    );

    // Only the writer that actually transitions a session may announce its end.
    const changed = await Promise.all(active.map(({ _id, gameId }) => {
      const end = { status: 'ABANDONED', endedAt: now };
      const treasure = gameId === 'G69';
      const dice = gameId === 'G70';
      const diceCleanup = {
        'stateData.publicState.dice.phase': { $literal: 'ABANDONED' },
        'stateData.publicState.dice.currentTurnUserId': { $literal: null },
        'stateData.publicState.dice.revealedRollsByUser': { $literal: null },
        'diceSnapshot.phase': { $literal: 'ABANDONED' },
        'diceSnapshot.currentTurnUserId': { $literal: null },
        'diceSnapshot.revealedRollsByUser': { $literal: null },
      };
      if (treasure) {
        return GameSessionModel.findOneAndUpdate(
          { _id, matchId, status: { $in: activeStatuses } },
          [{ $set: { ...end, ...grids } }],
          { new: true, updatePipeline: true }
        ).lean();
      }
      if (dice) {
        return GameSessionModel.findOneAndUpdate(
          { _id, matchId, status: { $in: activeStatuses } },
          [
            {
              $set: {
                ...end,
                ...diceCleanup,
              },
            },
          ],
          { new: true, updatePipeline: true }
        ).lean();
      }
      return GameSessionModel.findOneAndUpdate(
        { _id, matchId, status: { $in: activeStatuses } },
        { $set: end },
        { new: true }
      ).lean();
    }));
    return changed.flatMap((doc) => doc ? [mapDoc(doc)] : []);
  },

  async markSessionServerEnded(
    sessionId: string,
    payload: {
      winnerId?: string | null;
      reason?: string;
      scores?: Record<string, number>;
      finalSummary?: Record<string, unknown>;
    }
  ): Promise<any> {
    const now = new Date();
    const serverResult = {
      winnerId: payload.winnerId ?? null,
      reason: payload.reason ?? 'COMPLETED',
      scores: payload.scores ?? {},
      ...(payload.finalSummary ?? {}),
    };
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      if (s.status === 'COMPLETED') {
        return mapDoc(s);
      }
      if (s.status !== 'ACTIVE') return null;
      const stateData = (s.stateData ?? {}) as Record<string, any>;
      s.stateData = {
        ...stateData,
        publicState: {
          ...(stateData.publicState ?? {}),
          serverEnded: true,
          completedByServer: true,
          serverResult,
        },
      };
      s.updatedAt = now;
      return mapDoc(s);
    }

    const existing = await this.getSession(sessionId);
    if (!existing) return null;
    if (existing.status === 'COMPLETED') {
      return existing;
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, status: 'ACTIVE' },
      {
        $set: {
          'stateData.publicState.serverEnded': true,
          'stateData.publicState.completedByServer': true,
          'stateData.publicState.serverResult': serverResult,
          updatedAt: now,
        },
      },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async completeSessionAtomically(
    sessionId: string,
    payload: {
      winnerId: string | null;
      finalSummary: Record<string, unknown>;
    }
  ): Promise<{ session: any; transitioned: boolean }> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return { session: null, transitioned: false };
      if (s.status === 'COMPLETED') {
        return { session: mapDoc(s), transitioned: false };
      }
      if (s.status !== 'ACTIVE') {
        throw new ConflictError(
          `Only an active session can be completed (current: ${s.status})`,
          'GAME_NOT_ACTIVE'
        );
      }
      s.status = 'COMPLETED';
      s.winnerId = payload.winnerId;
      s.finalSummary = payload.finalSummary;
      s.endedAt = now;
      s.updatedAt = now;
      return { session: mapDoc(s), transitioned: true };
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, status: 'ACTIVE' },
      {
        $set: {
          status: 'COMPLETED',
          winnerId: payload.winnerId,
          finalSummary: payload.finalSummary,
          endedAt: now,
        },
      },
      { new: true }
    ).lean();

    if (updated) {
      return { session: mapDoc(updated), transitioned: true };
    }

    const current = await GameSessionModel.findById(sessionId).lean();
    if (!current) return { session: null, transitioned: false };
    if (current.status === 'COMPLETED') {
      return { session: mapDoc(current), transitioned: false };
    }
    throw new ConflictError(
      `Only an active session can be completed (current: ${current.status})`,
      'GAME_NOT_ACTIVE'
    );
  },

  async recordRematchVote(
    sessionId: string,
    userId: string,
    accept: boolean
  ): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      s.rematchVotes = { ...(s.rematchVotes ?? {}), [userId]: accept };
      s.updatedAt = new Date();
      return mapDoc(s);
    }
    const updated = await GameSessionModel.findByIdAndUpdate(
      sessionId,
      { $set: { [`rematchVotes.${userId}`]: accept } },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async setRematchSessionIdIfUnset(
    sessionId: string,
    rematchSessionId: string
  ): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      if (!s.rematchSessionId) {
        s.rematchSessionId = rematchSessionId;
        s.updatedAt = new Date();
      }
      return mapDoc(s);
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, rematchSessionId: null },
      { $set: { rematchSessionId } },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : this.getSession(sessionId);
  },

  async createOrGetRematchSession(
    rematchFromSessionId: string,
    input: {
      gameId: string;
      matchId: string;
      hostId: string;
      invitationId?: string | null;
      mode: 'LIVE' | 'ASYNC';
      maxRounds: number;
      expiresAt: Date | null;
    }
  ): Promise<{ session: any; created: boolean }> {
    return withInvitationSessionLock(`rematch:${rematchFromSessionId}`, async () => {
      if (!isDatabaseEnabled()) {
        for (const s of mockSessions.values()) {
          if (s.rematchFromSessionId === rematchFromSessionId && s.isRematch) {
            return { session: mapDoc(s), created: false };
          }
        }
        const created = await this.createSession({
          ...input,
          isRematch: true,
          rematchFromSessionId,
          status: 'WAITING',
          currentRound: 1,
          stateData: {
            seq: 0,
            publicState: {},
            privateByUser: {},
            processedActions: {},
          },
        });
        await this.setRematchSessionIdIfUnset(rematchFromSessionId, created.id);
        return { session: created, created: true };
      }

      const existing = await GameSessionModel.findOne({
        rematchFromSessionId,
        isRematch: true,
      }).lean();
      if (existing) {
        return { session: mapDoc(existing), created: false };
      }

      try {
        const created = await this.createSession({
          ...input,
          isRematch: true,
          rematchFromSessionId,
          status: 'WAITING',
          currentRound: 1,
          stateData: {
            seq: 0,
            publicState: {},
            privateByUser: {},
            processedActions: {},
          },
        });
        await this.setRematchSessionIdIfUnset(rematchFromSessionId, created.id);
        return { session: created, created: true };
      } catch (err: any) {
        if (err?.code === 11000) {
          const raceExisting = await GameSessionModel.findOne({
            rematchFromSessionId,
            isRematch: true,
          }).lean();
          if (raceExisting) {
            return { session: mapDoc(raceExisting), created: false };
          }
        }
        throw err;
      }
    });
  },

  async recordHighlightConsent(
    sessionId: string,
    userId: string,
    consent: boolean,
    highlightText?: string
  ): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      s.highlightConsentByUser = {
        ...(s.highlightConsentByUser ?? {}),
        [userId]: consent,
      };
      if (highlightText) {
        s.stateData = {
          ...(s.stateData ?? {}),
          pendingHighlightText: highlightText,
        };
      }
      s.updatedAt = new Date();
      return mapDoc(s);
    }
    const setFields: Record<string, unknown> = {
      [`highlightConsentByUser.${userId}`]: consent,
    };
    if (highlightText) {
      setFields['stateData.pendingHighlightText'] = highlightText;
    }
    const updated = await GameSessionModel.findByIdAndUpdate(
      sessionId,
      { $set: setFields },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async getTowerBest(matchId: string): Promise<{ bestHeight: number; achievedBySessionId: string | null }> {
    if (!isDatabaseEnabled()) {
      const existing = mockTowerBests.get(matchId);
      return existing
        ? { bestHeight: Number(existing.bestHeight ?? 0), achievedBySessionId: existing.achievedBySessionId ?? null }
        : { bestHeight: 0, achievedBySessionId: null };
    }
    const doc = await TowerBestModel.findOne({ matchId }).lean();
    return doc
      ? { bestHeight: Number(doc.bestHeight ?? 0), achievedBySessionId: doc.achievedBySessionId ?? null }
      : { bestHeight: 0, achievedBySessionId: null };
  },

  async recordTowerBestIfHigher(
    matchId: string,
    height: number,
    sessionId: string,
    participantIds: string[],
    options?: { confirmedPreviousBest?: number }
  ): Promise<{ bestHeight: number; isNewRecord: boolean }> {
    const safeHeight = Math.max(0, Math.floor(height));
    const previous = Math.max(0, Math.floor(options?.confirmedPreviousBest ?? 0));
    const database = isDatabaseEnabled();

    // A prior result can be committed even when its best-record write failed.
    // Recover the earliest run at the highest completed height, never a later tie.
    const run = database
      ? await GameSessionModel.findOne({
          matchId,
          gameId: 'G64',
          status: 'COMPLETED',
          'finalSummary.endReason': 'MISS',
          'finalSummary.height': { $gt: 0 },
        })
          .sort({ 'finalSummary.height': -1, endedAt: 1, _id: 1 })
          .select('_id endedAt finalSummary.height')
          .lean()
      : [...mockSessions.values()]
          .filter((s) =>
            s.matchId === matchId && s.gameId === 'G64' &&
            s.status === 'COMPLETED' && s.finalSummary?.endReason === 'MISS' &&
            s.finalSummary.height > 0
          )
          .sort((a, b) =>
            b.finalSummary.height - a.finalSummary.height ||
            Number(a.endedAt) - Number(b.endedAt)
          )[0];

    const historicalHeight = Number(run?.finalSummary?.height ?? 0);
    const bestHeight = Math.max(previous, safeHeight, historicalHeight);
    if (bestHeight === 0) return { bestHeight: 0, isNewRecord: false };

    const fromHistory = historicalHeight === bestHeight;
    const owner = fromHistory
      ? String(run._id ?? run.id)
      : safeHeight > previous ? sessionId : null;
    const record = {
      bestHeight,
      achievedBySessionId: owner,
      participantIds,
      achievedAt: fromHistory ? run.endedAt : new Date(),
    };
    const outcome = (saved: { bestHeight: number; achievedBySessionId?: string | null }) => ({
      bestHeight: saved.bestHeight,
      isNewRecord: safeHeight > previous && safeHeight === saved.bestHeight &&
        saved.achievedBySessionId === sessionId,
    });

    const current = database
      ? await TowerBestModel.findOne({ matchId }).lean()
      : mockTowerBests.get(matchId);
    // Only completed run history can correct an existing owner on an equal score.
    const repairOwner = current?.bestHeight === bestHeight && owner !== null &&
      current.achievedBySessionId !== owner &&
      (fromHistory || !current.achievedBySessionId);
    if (current && (current.bestHeight > bestHeight ||
        (current.bestHeight === bestHeight && !repairOwner))) {
      return outcome(current);
    }
    if (!database) {
      mockTowerBests.set(matchId, { matchId, ...record });
      return outcome(record);
    }

    // Check the observed owner so a concurrent repair cannot be overwritten.
    const filter = {
      matchId,
      $or: [
        { bestHeight: { $lt: bestHeight } },
        { bestHeight: { $exists: false } },
        ...(repairOwner ? [{ bestHeight, achievedBySessionId: current.achievedBySessionId ?? null }] : []),
      ],
    };
    const updated = await TowerBestModel.findOneAndUpdate(
      filter, { $set: record }, { upsert: !current, new: true }
    ).lean().catch(async (err: any) => {
      if (err?.code !== 11000) throw err;
      return TowerBestModel.findOneAndUpdate(filter, { $set: record }, { new: true }).lean();
    });
    const saved = updated ?? await TowerBestModel.findOne({ matchId }).lean();
    if (!saved || saved.bestHeight < bestHeight) {
      throw new Error('Tower best synchronization incomplete');
    }
    return outcome(saved);
  },

  async initializeTowerState(
    sessionId: string,
    towerState: Record<string, unknown>,
    options?: { overwrite?: boolean }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      const existing = s.stateData?.publicState?.tower;
      if (existing && !options?.overwrite) return mapDoc(s);
      s.stateData = {
        ...(s.stateData ?? {}),
        seq: Number(s.stateData?.seq ?? 0),
        publicState: {
          ...((s.stateData?.publicState as Record<string, unknown>) ?? {}),
          tower: towerState,
        },
      };
      s.towerSnapshot = towerState;
      s.updatedAt = now;
      return mapDoc(s);
    }

    const filter: Record<string, unknown> = { _id: sessionId };
    if (!options?.overwrite) {
      filter['stateData.publicState.tower'] = { $exists: false };
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      {
        $set: {
          'stateData.publicState.tower': towerState,
          towerSnapshot: towerState,
          lastActivityAt: now,
        },
      },
      { new: true }
    ).lean();
    if (updated) return mapDoc(updated);
    const current = await GameSessionModel.findById(sessionId).lean();
    return current ? mapDoc(current) : null;
  },

  async setTowerPhaseIfPresent(
    sessionId: string,
    phase: 'PLAYING' | 'PAUSED' | 'FINISHED'
  ): Promise<any | null> {
    const nowIso = new Date().toISOString();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || !s.stateData?.publicState?.tower) return s ? mapDoc(s) : null;
      const t = s.stateData.publicState.tower;
      if (phase === 'PAUSED' && t.phase !== 'PAUSED') {
        t.prePausePhase = t.phase === 'PLAYING' ? 'PLAYING' : null;
      } else if (phase === 'PLAYING') {
        t.prePausePhase = null;
      }
      t.phase = phase;
      t.lastTickAt = nowIso;
      if (s.towerSnapshot) {
        s.towerSnapshot.phase = phase;
        s.towerSnapshot.prePausePhase = t.prePausePhase ?? null;
        s.towerSnapshot.lastTickAt = nowIso;
      }
      s.updatedAt = new Date();
      return mapDoc(s);
    }

    const pre = await GameSessionModel.findById(sessionId)
      .select('stateData.publicState.tower')
      .lean();
    const t = (pre?.stateData as Record<string, any> | undefined)?.publicState?.tower;
    if (!t) return null;
    const prePausePhase =
      phase === 'PAUSED' && t.phase !== 'PAUSED'
        ? t.phase === 'PLAYING'
          ? 'PLAYING'
          : null
        : phase === 'PLAYING'
          ? null
          : t.prePausePhase ?? null;

    const updated = await GameSessionModel.findByIdAndUpdate(
      sessionId,
      {
        $set: {
          'stateData.publicState.tower.phase': phase,
          'stateData.publicState.tower.prePausePhase': prePausePhase,
          'stateData.publicState.tower.lastTickAt': nowIso,
          'towerSnapshot.phase': phase,
          'towerSnapshot.prePausePhase': prePausePhase,
          'towerSnapshot.lastTickAt': nowIso,
        },
      },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async applyTowerMovementTick(
    sessionId: string,
    expectedTurnVersion: number,
    movingBlock: Record<string, unknown>,
    lastTickAt: string
  ): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      const t = s?.stateData?.publicState?.tower;
      if (!s || s.status !== 'ACTIVE' || !t || t.phase !== 'PLAYING') return null;
      if (Number(t.turnVersion ?? 0) !== expectedTurnVersion) return null;
      t.movingBlock = movingBlock;
      t.lastTickAt = lastTickAt;
      if (s.towerSnapshot) {
        s.towerSnapshot.movingBlock = movingBlock;
        s.towerSnapshot.lastTickAt = lastTickAt;
      }
      return mapDoc(s);
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      {
        _id: sessionId,
        status: 'ACTIVE',
        'stateData.publicState.tower.phase': 'PLAYING',
        'stateData.publicState.tower.turnVersion': expectedTurnVersion,
      },
      {
        $set: {
          'stateData.publicState.tower.movingBlock': movingBlock,
          'stateData.publicState.tower.lastTickAt': lastTickAt,
          'towerSnapshot.movingBlock': movingBlock,
          'towerSnapshot.lastTickAt': lastTickAt,
        },
      },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async applyTowerDropAtomic(
    sessionId: string,
    payload: {
      actionId: string;
      expectedTurnVersion: number;
      nextTower: Record<string, unknown>;
      finalize?: {
        reason: 'COMPLETED';
        finalSummary: Record<string, unknown>;
      };
    }
  ): Promise<{ session: any | null; duplicate: boolean; stale: boolean }> {
    const now = new Date();
    const actionKey = payload.actionId;

    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return { session: null, duplicate: false, stale: false };
      const processed = (s.stateData?.processedActions ?? {}) as Record<string, unknown>;
      if (processed[actionKey]) {
        return { session: mapDoc(s), duplicate: true, stale: false };
      }
      const t = s.stateData?.publicState?.tower;
      if (
        s.status !== 'ACTIVE' ||
        !t ||
        t.phase !== 'PLAYING' ||
        Number(t.turnVersion ?? 0) !== payload.expectedTurnVersion
      ) {
        return { session: mapDoc(s), duplicate: false, stale: true };
      }
      const nextSeq = Number(s.stateData?.seq ?? 0) + 1;
      s.stateData = {
        ...(s.stateData ?? {}),
        seq: nextSeq,
        publicState: {
          ...((s.stateData?.publicState as Record<string, unknown>) ?? {}),
          tower: payload.nextTower,
          lastMoveType: 'TOWER_DROP',
          ...(payload.finalize ? { serverEnded: true, completedByServer: true } : {}),
        },
        processedActions: {
          ...processed,
          [actionKey]: { at: now.toISOString(), seq: nextSeq },
        },
      };
      s.towerSnapshot = payload.nextTower;
      s.lastActivityAt = now;
      if (payload.finalize) {
        s.status = 'COMPLETED';
        s.winnerId = null;
        s.finalSummary = payload.finalize.finalSummary;
        s.endedAt = now;
      }
      s.updatedAt = now;
      return { session: mapDoc(s), duplicate: false, stale: false };
    }

    const filter: Record<string, unknown> = {
      _id: sessionId,
      status: 'ACTIVE',
      'stateData.publicState.tower.phase': 'PLAYING',
      'stateData.publicState.tower.turnVersion': payload.expectedTurnVersion,
      [`stateData.processedActions.${actionKey}`]: { $exists: false },
    };

    const setFields: Record<string, unknown> = {
      'stateData.publicState.tower': payload.nextTower,
      'stateData.publicState.lastMoveType': 'TOWER_DROP',
      towerSnapshot: payload.nextTower,
      [`stateData.processedActions.${actionKey}`]: { at: now.toISOString() },
      lastActivityAt: now,
    };
    if (payload.finalize) {
      setFields.status = 'COMPLETED';
      setFields.winnerId = null;
      setFields.finalSummary = payload.finalize.finalSummary;
      setFields.endedAt = now;
      setFields['stateData.publicState.serverEnded'] = true;
      setFields['stateData.publicState.completedByServer'] = true;
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      {
        $set: setFields,
        $inc: { 'stateData.seq': 1 },
      },
      { new: true }
    ).lean();

    if (updated) {
      return { session: mapDoc(updated), duplicate: false, stale: false };
    }

    const current = await GameSessionModel.findById(sessionId).lean();
    if (!current) {
      return { session: null, duplicate: false, stale: false };
    }
    const processed = ((current.stateData as Record<string, any> | undefined)
      ?.processedActions ?? {}) as Record<string, unknown>;
    if (processed[actionKey]) {
      return { session: mapDoc(current), duplicate: true, stale: false };
    }
    return { session: mapDoc(current), duplicate: false, stale: true };
  },

  async markTowerBestSynced(
    sessionId: string,
    payload: { bestHeight: number; isNewRecord: boolean }
  ): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      s.finalSummary = {
        ...(s.finalSummary ?? {}),
        bestHeight: payload.bestHeight,
        isNewRecord: payload.isNewRecord,
        bestSynced: true,
      };
      if (s.stateData?.publicState?.tower) {
        s.stateData.publicState.tower.isNewRecord = payload.isNewRecord;
      }
      s.updatedAt = new Date();
      return mapDoc(s);
    }

    const updated = await GameSessionModel.findByIdAndUpdate(
      sessionId,
      {
        $set: {
          'finalSummary.bestHeight': payload.bestHeight,
          'finalSummary.isNewRecord': payload.isNewRecord,
          'finalSummary.bestSynced': true,
          'stateData.publicState.tower.isNewRecord': payload.isNewRecord,
        },
      },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async initializeDuelState(
    sessionId: string,
    duelState: Record<string, unknown>,
    privateDuel: { scheduledGoAtMs: number },
    options?: { overwrite?: boolean }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      const existing = s.stateData?.publicState?.duel;
      if (existing && !options?.overwrite) return mapDoc(s);
      s.stateData = {
        ...(s.stateData ?? {}),
        seq: Number(s.stateData?.seq ?? 0),
        privateDuel,
        publicState: {
          ...((s.stateData?.publicState as Record<string, unknown>) ?? {}),
          duel: duelState,
        },
      };
      s.duelSnapshot = duelState;
      s.updatedAt = now;
      return mapDoc(s);
    }

    const filter: Record<string, unknown> = { _id: sessionId };
    if (!options?.overwrite) {
      filter['stateData.publicState.duel'] = { $exists: false };
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      {
        $set: {
          'stateData.publicState.duel': duelState,
          'stateData.privateDuel': privateDuel,
          duelSnapshot: duelState,
          lastActivityAt: now,
        },
      },
      { new: true }
    ).lean();
    if (updated) return mapDoc(updated);
    const current = await GameSessionModel.findById(sessionId).lean();
    return current ? mapDoc(current) : null;
  },

  async setDuelPhaseIfPresent(
    sessionId: string,
    phase: 'WAITING_GO' | 'PAUSED' | 'FINISHED'
  ): Promise<any | null> {
    const nowIso = new Date().toISOString();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || !s.stateData?.publicState?.duel) return s ? mapDoc(s) : null;
      const d = s.stateData.publicState.duel;
      if (phase === 'PAUSED' && d.phase !== 'PAUSED') {
        d.prePausePhase = d.phase === 'FINISHED' ? null : d.phase;
      }
      d.phase = phase;
      d.updatedAt = nowIso;
      if (s.duelSnapshot) {
        s.duelSnapshot.phase = phase;
        s.duelSnapshot.updatedAt = nowIso;
      }
      s.updatedAt = new Date();
      return mapDoc(s);
    }

    const pre = await GameSessionModel.findById(sessionId)
      .select('stateData.publicState.duel')
      .lean();
    const d = (pre?.stateData as Record<string, any> | undefined)?.publicState?.duel;
    if (!d) return null;
    const prePausePhase =
      phase === 'PAUSED' && d.phase !== 'PAUSED'
        ? d.phase === 'FINISHED'
          ? null
          : d.phase
        : null;

    const updated = await GameSessionModel.findByIdAndUpdate(
      sessionId,
      {
        $set: {
          'stateData.publicState.duel.phase': phase,
          'stateData.publicState.duel.prePausePhase': prePausePhase,
          'stateData.publicState.duel.updatedAt': nowIso,
          'duelSnapshot.phase': phase,
          'duelSnapshot.updatedAt': nowIso,
        },
      },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async listActiveDuelSessions(): Promise<any[]> {
    if (!isDatabaseEnabled()) {
      return [...mockSessions.values()]
        .filter((s) => s.gameId === 'G65' && s.status === 'ACTIVE')
        .map(mapDoc);
    }
    const docs = await GameSessionModel.find({
      gameId: 'G65',
      status: 'ACTIVE',
    }).lean();
    return docs.map(mapDoc);
  },

  async applyDuelStateAtomic(
    sessionId: string,
    payload: {
      expectedRoundId: string;
      expectedSeq?: number;
      expectedPhase?: string;
      expectedStatus?: string;
      nextDuel: Record<string, unknown>;
      privateDuel?: { scheduledGoAtMs: number };
      currentRound?: number;
      actionId?: string;
      finalize?: {
        winnerId: string | null;
        finalSummary: Record<string, unknown>;
      };
    }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      const d = s?.stateData?.publicState?.duel;
      if (!s || !d || d.roundId !== payload.expectedRoundId) return null;
      if (payload.expectedStatus && s.status !== payload.expectedStatus) return null;
      if (payload.expectedPhase && d.phase !== payload.expectedPhase) return null;
      if (
        typeof payload.expectedSeq === 'number' &&
        Number(s.stateData?.seq ?? 0) !== payload.expectedSeq
      ) {
        return null;
      }
      if (payload.actionId && s.stateData?.processedActions?.[payload.actionId]) {
        return mapDoc(s);
      }
      const nextSeq = Number(s.stateData?.seq ?? 0) + 1;
      s.stateData = {
        ...(s.stateData ?? {}),
        seq: nextSeq,
        ...(payload.privateDuel ? { privateDuel: payload.privateDuel } : {}),
        publicState: {
          ...((s.stateData?.publicState as Record<string, unknown>) ?? {}),
          duel: payload.nextDuel,
          ...(payload.finalize ? { serverEnded: true, completedByServer: true } : {}),
        },
        processedActions: {
          ...((s.stateData?.processedActions as Record<string, unknown>) ?? {}),
          ...(payload.actionId ? { [payload.actionId]: { at: now.toISOString(), seq: nextSeq } } : {}),
        },
      };
      s.duelSnapshot = payload.nextDuel;
      if (typeof payload.currentRound === 'number') {
        s.currentRound = payload.currentRound;
      }
      if (payload.finalize) {
        s.status = 'COMPLETED';
        s.winnerId = payload.finalize.winnerId;
        s.finalSummary = payload.finalize.finalSummary;
        s.endedAt = now;
      }
      s.lastActivityAt = now;
      s.updatedAt = now;
      return mapDoc(s);
    }

    const filter: Record<string, unknown> = {
      _id: sessionId,
      'stateData.publicState.duel.roundId': payload.expectedRoundId,
    };
    if (payload.expectedStatus) {
      filter.status = payload.expectedStatus;
    }
    if (payload.expectedPhase) {
      filter['stateData.publicState.duel.phase'] = payload.expectedPhase;
    }
    if (typeof payload.expectedSeq === 'number') {
      filter['stateData.seq'] = payload.expectedSeq;
    }
    if (payload.actionId) {
      filter[`stateData.processedActions.${payload.actionId}`] = { $exists: false };
    }
    const setFields: Record<string, unknown> = {
      'stateData.publicState.duel': payload.nextDuel,
      duelSnapshot: payload.nextDuel,
      lastActivityAt: now,
    };
    if (payload.privateDuel) {
      setFields['stateData.privateDuel'] = payload.privateDuel;
    }
    if (typeof payload.currentRound === 'number') {
      setFields.currentRound = payload.currentRound;
    }
    if (payload.actionId) {
      setFields[`stateData.processedActions.${payload.actionId}`] = {
        at: now.toISOString(),
      };
    }
    if (payload.finalize) {
      setFields.status = 'COMPLETED';
      setFields.winnerId = payload.finalize.winnerId;
      setFields.finalSummary = payload.finalize.finalSummary;
      setFields.endedAt = now;
      setFields['stateData.publicState.serverEnded'] = true;
      setFields['stateData.publicState.completedByServer'] = true;
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      { $set: setFields, $inc: { 'stateData.seq': 1 } },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async setDuelScheduledGoAt(
    sessionId: string,
    roundId: string,
    scheduledGoAtMs: number
  ): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      const d = s?.stateData?.publicState?.duel;
      if (!s || !d || d.roundId !== roundId || d.phase !== 'WAITING_GO') {
        return false;
      }
      s.stateData.privateDuel = { scheduledGoAtMs };
      return true;
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      {
        _id: sessionId,
        'stateData.publicState.duel.roundId': roundId,
        'stateData.publicState.duel.phase': 'WAITING_GO',
      },
      { $set: { 'stateData.privateDuel.scheduledGoAtMs': scheduledGoAtMs } },
      { new: true }
    ).lean();
    return Boolean(updated);
  },

  async initializeDrawState(
    sessionId: string,
    drawState: Record<string, unknown>,
    privateDraw: Record<string, unknown>,
    privateByUser: Record<string, Record<string, unknown>>,
    options?: { overwrite?: boolean }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      const existing = s.stateData?.publicState?.draw;
      if (existing && !options?.overwrite) return mapDoc(s);
      s.stateData = {
        ...(s.stateData ?? {}),
        seq: Number(s.stateData?.seq ?? 0),
        privateDraw,
        privateByUser,
        publicState: {
          ...((s.stateData?.publicState as Record<string, unknown>) ?? {}),
          draw: drawState,
        },
      };
      s.drawSnapshot = drawState;
      s.updatedAt = now;
      return mapDoc(s);
    }

    const filter: Record<string, unknown> = { _id: sessionId };
    if (!options?.overwrite) {
      filter['stateData.publicState.draw'] = { $exists: false };
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      {
        $set: {
          'stateData.publicState.draw': drawState,
          'stateData.privateDraw': privateDraw,
          'stateData.privateByUser': privateByUser,
          drawSnapshot: drawState,
          lastActivityAt: now,
        },
      },
      { new: true }
    ).lean();
    if (updated) return mapDoc(updated);
    const current = await GameSessionModel.findById(sessionId).lean();
    return current ? mapDoc(current) : null;
  },

  async setDrawPhaseIfPresent(
    sessionId: string,
    phase: 'DRAWING' | 'PAUSED' | 'FINISHED'
  ): Promise<any | null> {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      const dr = s?.stateData?.publicState?.draw;
      if (!s || !dr) return s ? mapDoc(s) : null;
      if (phase === 'PAUSED' && dr.phase !== 'PAUSED') {
        dr.prePausePhase =
          dr.phase === 'TURN_RESULT'
            ? 'TURN_RESULT'
            : dr.phase === 'DRAWING'
              ? 'DRAWING'
              : null;
        if (dr.phase === 'DRAWING') {
          dr.pausedRemainingMs = Math.max(0, Number(dr.turnEndsAtMs ?? nowMs) - nowMs);
        }
      }
      dr.phase = phase;
      dr.updatedAt = nowIso;
      if (s.drawSnapshot) {
        s.drawSnapshot = { ...dr };
      }
      s.updatedAt = new Date(nowMs);
      return mapDoc(s);
    }

    const pre = await GameSessionModel.findById(sessionId)
      .select('stateData.publicState.draw')
      .lean();
    const dr = (pre?.stateData as Record<string, any> | undefined)?.publicState?.draw;
    if (!dr) return null;
    const prePausePhase =
      phase === 'PAUSED' && dr.phase !== 'PAUSED'
        ? dr.phase === 'TURN_RESULT'
          ? 'TURN_RESULT'
          : dr.phase === 'DRAWING'
            ? 'DRAWING'
            : null
        : dr.prePausePhase ?? null;
    const pausedRemainingMs =
      phase === 'PAUSED' && dr.phase === 'DRAWING'
        ? Math.max(0, Number(dr.turnEndsAtMs ?? nowMs) - nowMs)
        : dr.pausedRemainingMs ?? null;

    const updated = await GameSessionModel.findByIdAndUpdate(
      sessionId,
      {
        $set: {
          'stateData.publicState.draw.phase': phase,
          'stateData.publicState.draw.prePausePhase': prePausePhase,
          'stateData.publicState.draw.pausedRemainingMs': pausedRemainingMs,
          'stateData.publicState.draw.updatedAt': nowIso,
          'drawSnapshot.phase': phase,
          'drawSnapshot.prePausePhase': prePausePhase,
          'drawSnapshot.pausedRemainingMs': pausedRemainingMs,
          'drawSnapshot.updatedAt': nowIso,
        },
      },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async setDrawTurnDeadline(
    sessionId: string,
    turnId: string,
    turnEndsAtMs: number
  ): Promise<boolean> {
    const turnEndsAt = new Date(turnEndsAtMs).toISOString();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      const dr = s?.stateData?.publicState?.draw;
      if (!s || !dr || dr.turnId !== turnId || dr.phase !== 'DRAWING') {
        return false;
      }
      dr.turnEndsAtMs = turnEndsAtMs;
      dr.turnEndsAt = turnEndsAt;
      if (s.drawSnapshot) {
        s.drawSnapshot.turnEndsAtMs = turnEndsAtMs;
        s.drawSnapshot.turnEndsAt = turnEndsAt;
      }
      return true;
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      {
        _id: sessionId,
        'stateData.publicState.draw.turnId': turnId,
        'stateData.publicState.draw.phase': 'DRAWING',
      },
      {
        $set: {
          'stateData.publicState.draw.turnEndsAtMs': turnEndsAtMs,
          'stateData.publicState.draw.turnEndsAt': turnEndsAt,
          'drawSnapshot.turnEndsAtMs': turnEndsAtMs,
          'drawSnapshot.turnEndsAt': turnEndsAt,
        },
      },
      { new: true }
    ).lean();
    return Boolean(updated);
  },

  async listActiveDrawSessions(): Promise<any[]> {
    if (!isDatabaseEnabled()) {
      return [...mockSessions.values()]
        .filter((s) => s.gameId === 'G66' && s.status === 'ACTIVE')
        .map(mapDoc);
    }
    const docs = await GameSessionModel.find({
      gameId: 'G66',
      status: 'ACTIVE',
    }).lean();
    return docs.map(mapDoc);
  },

  async applyDrawStateAtomic(
    sessionId: string,
    payload: {
      expectedTurnId: string;
      expectedStatus?: string;
      expectedPhase?: string;
      expectedSeq?: number;
      nextDraw: Record<string, unknown>;
      privateDraw?: unknown;
      privateByUser?: Record<string, Record<string, unknown>>;
      currentRound?: number;
      actionId?: string;
      finalize?: {
        winnerId: string | null;
        finalSummary: Record<string, unknown>;
      };
    }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      const dr = s?.stateData?.publicState?.draw;
      if (!s || !dr || dr.turnId !== payload.expectedTurnId) return null;
      if (payload.expectedStatus && s.status !== payload.expectedStatus) return null;
      if (payload.expectedPhase && dr.phase !== payload.expectedPhase) return null;
      if (
        typeof payload.expectedSeq === 'number' &&
        Number(s.stateData?.seq ?? 0) !== payload.expectedSeq
      ) {
        return null;
      }
      if (payload.actionId && s.stateData?.processedActions?.[payload.actionId]) {
        return mapDoc(s);
      }
      const nextSeq = Number(s.stateData?.seq ?? 0) + 1;
      s.stateData = {
        ...(s.stateData ?? {}),
        seq: nextSeq,
        ...(payload.privateDraw ? { privateDraw: payload.privateDraw } : {}),
        ...(payload.privateByUser ? { privateByUser: payload.privateByUser } : {}),
        publicState: {
          ...((s.stateData?.publicState as Record<string, unknown>) ?? {}),
          draw: payload.nextDraw,
          ...(payload.finalize ? { serverEnded: true, completedByServer: true } : {}),
        },
        processedActions: {
          ...((s.stateData?.processedActions as Record<string, unknown>) ?? {}),
          ...(payload.actionId ? { [payload.actionId]: { at: now.toISOString(), seq: nextSeq } } : {}),
        },
      };
      s.drawSnapshot = payload.nextDraw;
      if (typeof payload.currentRound === 'number') {
        s.currentRound = payload.currentRound;
      }
      if (payload.finalize) {
        s.status = 'COMPLETED';
        s.winnerId = payload.finalize.winnerId;
        s.finalSummary = payload.finalize.finalSummary;
        s.endedAt = now;
      }
      s.lastActivityAt = now;
      s.updatedAt = now;
      return mapDoc(s);
    }

    const filter: Record<string, unknown> = {
      _id: sessionId,
      'stateData.publicState.draw.turnId': payload.expectedTurnId,
    };
    if (payload.expectedStatus) filter.status = payload.expectedStatus;
    if (payload.expectedPhase) filter['stateData.publicState.draw.phase'] = payload.expectedPhase;
    if (typeof payload.expectedSeq === 'number') filter['stateData.seq'] = payload.expectedSeq;
    if (payload.actionId) filter[`stateData.processedActions.${payload.actionId}`] = { $exists: false };

    const setFields: Record<string, unknown> = {
      'stateData.publicState.draw': payload.nextDraw,
      drawSnapshot: payload.nextDraw,
      lastActivityAt: now,
    };
    if (payload.privateDraw) setFields['stateData.privateDraw'] = payload.privateDraw;
    if (payload.privateByUser) setFields['stateData.privateByUser'] = payload.privateByUser;
    if (typeof payload.currentRound === 'number') setFields.currentRound = payload.currentRound;
    if (payload.actionId) {
      setFields[`stateData.processedActions.${payload.actionId}`] = { at: now.toISOString() };
    }
    if (payload.finalize) {
      setFields.status = 'COMPLETED';
      setFields.winnerId = payload.finalize.winnerId;
      setFields.finalSummary = payload.finalize.finalSummary;
      setFields.endedAt = now;
      setFields['stateData.publicState.serverEnded'] = true;
      setFields['stateData.publicState.completedByServer'] = true;
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      { $set: setFields, $inc: { 'stateData.seq': 1 } },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async initializeCanvasState(
    sessionId: string,
    canvasState: Record<string, unknown>,
    privateCanvas: Record<string, unknown>,
    privateByUser: Record<string, Record<string, unknown>>
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      s.stateData = s.stateData ?? { seq: 0, publicState: {}, privateByUser: {}, processedActions: {} };
      if (!s.stateData.publicState?.canvas) {
        s.stateData.publicState = { ...(s.stateData.publicState ?? {}), canvas: canvasState };
        s.stateData.privateCanvas = privateCanvas;
        s.stateData.privateByUser = privateByUser;
        s.canvasSnapshot = canvasState;
        s.lastActivityAt = now;
        s.updatedAt = now;
      }
      return mapDoc(s);
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, 'stateData.publicState.canvas': { $exists: false } },
      {
        $set: {
          'stateData.publicState.canvas': canvasState,
          'stateData.privateCanvas': privateCanvas,
          'stateData.privateByUser': privateByUser,
          canvasSnapshot: canvasState,
          lastActivityAt: now,
        },
      },
      { new: true }
    ).lean();
    if (updated) return mapDoc(updated);
    const existing = await GameSessionModel.findById(sessionId).lean();
    return existing ? mapDoc(existing) : null;
  },

  async persistCanvasTransition(
    sessionId: string,
    payload: {
      expectedSeq?: number;
      expectedPhase?: string;
      requireTopUnlocked?: boolean;
      requireBottomUnlocked?: boolean;
      actionId?: string;
      nextCanvas: Record<string, unknown>;
      privateCanvas?: Record<string, unknown>;
      privateByUser?: Record<string, Record<string, unknown>>;
      expiresAt?: Date;
      finalize?: {
        status: 'COMPLETED' | 'ABANDONED';
        winnerId: string | null;
        finalSummary: Record<string, unknown>;
      };
    }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      const cur = s.stateData?.publicState?.canvas;
      if (payload.expectedPhase === 'SAVED_TO_CHAT' &&
          (s.status !== 'COMPLETED' || cur?.artworkPublished === true)) return null;
      if (payload.expectedPhase && cur?.phase !== payload.expectedPhase) return null;
      if (payload.requireTopUnlocked && cur?.topLocked === true) return null;
      if (payload.requireBottomUnlocked && cur?.bottomLocked === true) return null;
      if (
        typeof payload.expectedSeq === 'number' &&
        Number(s.stateData?.seq ?? 0) !== payload.expectedSeq
      ) {
        return null;
      }
      if (payload.actionId && s.stateData?.processedActions?.[payload.actionId]) {
        return null;
      }
      s.stateData.publicState = { ...(s.stateData.publicState ?? {}), canvas: payload.nextCanvas };
      s.canvasSnapshot = payload.nextCanvas;
      if (payload.privateCanvas) s.stateData.privateCanvas = payload.privateCanvas;
      if (payload.privateByUser) s.stateData.privateByUser = payload.privateByUser;
      s.stateData.seq = Number(s.stateData.seq ?? 0) + 1;
      if (payload.actionId) {
        s.stateData.processedActions = {
          ...(s.stateData.processedActions ?? {}),
          [payload.actionId]: { at: now.toISOString() },
        };
      }
      if (payload.expiresAt) s.expiresAt = payload.expiresAt;
      if (payload.finalize) {
        s.status = payload.finalize.status;
        s.winnerId = payload.finalize.winnerId;
        s.finalSummary = payload.finalize.finalSummary;
        s.endedAt = now;
        s.stateData.publicState.serverEnded = true;
        s.stateData.publicState.completedByServer = true;
      }
      s.lastActivityAt = now;
      s.updatedAt = now;
      return mapDoc(s);
    }

    const filter: Record<string, unknown> = {
      _id: sessionId,
      status: { $in: ['ACTIVE', 'WAITING'] },
    };
    if (payload.expectedPhase === 'SAVED_TO_CHAT') {
      filter.status = 'COMPLETED';
      filter['stateData.publicState.canvas.artworkPublished'] = { $ne: true };
    }
    if (payload.expectedPhase) filter['stateData.publicState.canvas.phase'] = payload.expectedPhase;
    if (payload.requireTopUnlocked) {
      filter['stateData.publicState.canvas.topLocked'] = false;
    }
    if (payload.requireBottomUnlocked) {
      filter['stateData.publicState.canvas.bottomLocked'] = false;
    }
    if (typeof payload.expectedSeq === 'number') filter['stateData.seq'] = payload.expectedSeq;
    if (payload.actionId) {
      filter[`stateData.processedActions.${payload.actionId}`] = { $exists: false };
    }

    const setFields: Record<string, unknown> = {
      'stateData.publicState.canvas': payload.nextCanvas,
      canvasSnapshot: payload.nextCanvas,
      lastActivityAt: now,
    };
    if (payload.privateCanvas) setFields['stateData.privateCanvas'] = payload.privateCanvas;
    if (payload.privateByUser) setFields['stateData.privateByUser'] = payload.privateByUser;
    if (payload.expiresAt) setFields.expiresAt = payload.expiresAt;
    if (payload.actionId) {
      setFields[`stateData.processedActions.${payload.actionId}`] = { at: now.toISOString() };
    }
    if (payload.finalize) {
      setFields.status = payload.finalize.status;
      setFields.winnerId = payload.finalize.winnerId;
      setFields.finalSummary = payload.finalize.finalSummary;
      setFields.endedAt = now;
      setFields['stateData.publicState.serverEnded'] = true;
      setFields['stateData.publicState.completedByServer'] = true;
    }

    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      { $set: setFields, $inc: { 'stateData.seq': 1 } },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async saveFourSelectedPower(
    sessionId: string,
    userId: string,
    power: 'REMOVE_PIECE' | 'BLOCK_COLUMN'
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || s.status !== 'WAITING') return s ? mapDoc(s) : null;
      s.stateData = s.stateData ?? { seq: 0, publicState: {}, privateByUser: {}, processedActions: {} };
      s.stateData.fourSelectedPowers = {
        ...(s.stateData.fourSelectedPowers ?? {}),
        [userId]: power,
      };
      s.updatedAt = now;
      return mapDoc(s);
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, status: 'WAITING' },
      {
        $set: {
          [`stateData.fourSelectedPowers.${userId}`]: power,
          lastActivityAt: now,
        },
      },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async initializeFourState(
    sessionId: string,
    fourState: Record<string, unknown>
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      s.stateData = s.stateData ?? { seq: 0, publicState: {}, privateByUser: {}, processedActions: {} };
      if (!s.stateData.publicState?.four) {
        s.stateData.publicState = { ...(s.stateData.publicState ?? {}), four: fourState };
        s.fourSnapshot = fourState;
        s.lastActivityAt = now;
        s.updatedAt = now;
      }
      return mapDoc(s);
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, 'stateData.publicState.four': { $exists: false } },
      {
        $set: {
          'stateData.publicState.four': fourState,
          fourSnapshot: fourState,
          lastActivityAt: now,
        },
      },
      { new: true }
    ).lean();
    if (updated) return mapDoc(updated);
    const existing = await GameSessionModel.findById(sessionId).lean();
    return existing ? mapDoc(existing) : null;
  },

  async persistFourTransition(
    sessionId: string,
    payload: {
      expectedSeq?: number;
      actionId?: string;
      nextFour: Record<string, unknown>;
      finalize?: {
        winnerId: string | null;
        finalSummary: Record<string, unknown>;
      };
    }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || s.status !== 'ACTIVE') return null;
      if (
        typeof payload.expectedSeq === 'number' &&
        Number(s.stateData?.seq ?? 0) !== payload.expectedSeq
      ) {
        return null;
      }
      if (payload.actionId && s.stateData?.processedActions?.[payload.actionId]) {
        return null;
      }
      s.stateData.publicState = { ...(s.stateData.publicState ?? {}), four: payload.nextFour };
      s.fourSnapshot = payload.nextFour;
      s.stateData.seq = Number(s.stateData?.seq ?? 0) + 1;
      if (payload.actionId) {
        s.stateData.processedActions = {
          ...(s.stateData.processedActions ?? {}),
          [payload.actionId]: { at: now.toISOString() },
        };
      }
      if (payload.finalize) {
        s.status = 'COMPLETED';
        s.winnerId = payload.finalize.winnerId;
        s.finalSummary = payload.finalize.finalSummary;
        s.endedAt = now;
        s.stateData.publicState.serverEnded = true;
        s.stateData.publicState.completedByServer = true;
      }
      s.lastActivityAt = now;
      s.updatedAt = now;
      return mapDoc(s);
    }

    const filter: Record<string, unknown> = {
      _id: sessionId,
      status: 'ACTIVE',
      'stateData.publicState.four.phase': 'PLAYING',
    };
    if (typeof payload.expectedSeq === 'number') filter['stateData.seq'] = payload.expectedSeq;
    if (payload.actionId) {
      filter[`stateData.processedActions.${payload.actionId}`] = { $exists: false };
    }
    const setFields: Record<string, unknown> = {
      'stateData.publicState.four': payload.nextFour,
      fourSnapshot: payload.nextFour,
      lastActivityAt: now,
    };
    if (payload.actionId) {
      setFields[`stateData.processedActions.${payload.actionId}`] = { at: now.toISOString() };
    }
    if (payload.finalize) {
      setFields.status = 'COMPLETED';
      setFields.winnerId = payload.finalize.winnerId;
      setFields.finalSummary = payload.finalize.finalSummary;
      setFields.endedAt = now;
      setFields['stateData.publicState.serverEnded'] = true;
      setFields['stateData.publicState.completedByServer'] = true;
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      { $set: setFields, $inc: { 'stateData.seq': 1 } },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async initializeTreasureState(
    sessionId: string,
    treasureState: Record<string, unknown>,
    privateTreasure: Record<string, unknown>,
    privateByUser: Record<string, Record<string, unknown>>
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      s.stateData = s.stateData ?? { seq: 0, publicState: {}, privateByUser: {}, processedActions: {} };
      if (!s.stateData.publicState?.treasure) {
        s.stateData.publicState = { ...(s.stateData.publicState ?? {}), treasure: treasureState };
        s.stateData.privateTreasure = privateTreasure;
        s.stateData.privateByUser = privateByUser;
        s.treasureSnapshot = treasureState;
        s.lastActivityAt = now;
        s.updatedAt = now;
      }
      return mapDoc(s);
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, 'stateData.publicState.treasure': { $exists: false } },
      {
        $set: {
          'stateData.publicState.treasure': treasureState,
          'stateData.privateTreasure': privateTreasure,
          'stateData.privateByUser': privateByUser,
          treasureSnapshot: treasureState,
          lastActivityAt: now,
        },
      },
      { new: true }
    ).lean();
    if (updated) return mapDoc(updated);
    const existing = await GameSessionModel.findById(sessionId).lean();
    return existing ? mapDoc(existing) : null;
  },

  async persistTreasureTransition(
    sessionId: string,
    payload: {
      expectedSeq?: number;
      actionId?: string;
      nextTreasure: Record<string, unknown>;
      privateTreasure?: Record<string, unknown>;
      privateByUser?: Record<string, Record<string, unknown>>;
      expiresAt?: Date;
      finalize?: {
        winnerId: string | null;
        finalSummary: Record<string, unknown>;
      };
    }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || s.status !== 'ACTIVE') return null;
      if (
        typeof payload.expectedSeq === 'number' &&
        Number(s.stateData?.seq ?? 0) !== payload.expectedSeq
      ) {
        return null;
      }
      if (payload.actionId && s.stateData?.processedActions?.[payload.actionId]) {
        return null;
      }
      s.stateData.publicState = { ...(s.stateData.publicState ?? {}), treasure: payload.nextTreasure };
      s.treasureSnapshot = payload.nextTreasure;
      if (payload.privateTreasure) s.stateData.privateTreasure = payload.privateTreasure;
      if (payload.privateByUser) s.stateData.privateByUser = payload.privateByUser;
      s.stateData.seq = Number(s.stateData?.seq ?? 0) + 1;
      if (payload.actionId) {
        s.stateData.processedActions = {
          ...(s.stateData.processedActions ?? {}),
          [payload.actionId]: { at: now.toISOString() },
        };
      }
      if (payload.expiresAt) s.expiresAt = payload.expiresAt;
      if (payload.finalize) {
        s.status = 'COMPLETED';
        s.winnerId = payload.finalize.winnerId;
        s.finalSummary = payload.finalize.finalSummary;
        s.endedAt = now;
        s.stateData.publicState.serverEnded = true;
        s.stateData.publicState.completedByServer = true;
      }
      s.lastActivityAt = now;
      s.updatedAt = now;
      return mapDoc(s);
    }

    const filter: Record<string, unknown> = {
      _id: sessionId,
      status: 'ACTIVE',
    };
    if (typeof payload.expectedSeq === 'number') filter['stateData.seq'] = payload.expectedSeq;
    if (payload.actionId) {
      filter[`stateData.processedActions.${payload.actionId}`] = { $exists: false };
    }
    const setFields: Record<string, unknown> = {
      'stateData.publicState.treasure': payload.nextTreasure,
      treasureSnapshot: payload.nextTreasure,
      lastActivityAt: now,
    };
    if (payload.privateTreasure) setFields['stateData.privateTreasure'] = payload.privateTreasure;
    if (payload.privateByUser) setFields['stateData.privateByUser'] = payload.privateByUser;
    if (payload.expiresAt) setFields.expiresAt = payload.expiresAt;
    if (payload.actionId) {
      setFields[`stateData.processedActions.${payload.actionId}`] = { at: now.toISOString() };
    }
    if (payload.finalize) {
      setFields.status = 'COMPLETED';
      setFields.winnerId = payload.finalize.winnerId;
      setFields.finalSummary = payload.finalize.finalSummary;
      setFields.endedAt = now;
      setFields['stateData.publicState.serverEnded'] = true;
      setFields['stateData.publicState.completedByServer'] = true;
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      { $set: setFields, $inc: { 'stateData.seq': 1 } },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },

  async initializeDiceState(
    sessionId: string,
    diceState: Record<string, unknown>,
    privateDice: Record<string, unknown>,
    privateByUser: Record<string, Record<string, unknown>>
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s) return null;
      s.stateData = s.stateData ?? { seq: 0, publicState: {}, privateByUser: {}, processedActions: {} };
      if (!s.stateData.publicState?.dice) {
        s.stateData.publicState = { ...(s.stateData.publicState ?? {}), dice: diceState };
        s.stateData.privateDice = privateDice;
        s.stateData.privateByUser = privateByUser;
        s.diceSnapshot = diceState;
        s.lastActivityAt = now;
        s.updatedAt = now;
      }
      return mapDoc(s);
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      { _id: sessionId, 'stateData.publicState.dice': { $exists: false } },
      {
        $set: {
          'stateData.publicState.dice': diceState,
          'stateData.privateDice': privateDice,
          'stateData.privateByUser': privateByUser,
          diceSnapshot: diceState,
          lastActivityAt: now,
        },
      },
      { new: true }
    ).lean();
    if (updated) return mapDoc(updated);
    const existing = await GameSessionModel.findById(sessionId).lean();
    return existing ? mapDoc(existing) : null;
  },

  async persistDiceTransition(
    sessionId: string,
    payload: {
      expectedSeq?: number;
      actionId?: string;
      nextDice: Record<string, unknown>;
      privateDice?: Record<string, unknown>;
      privateByUser?: Record<string, Record<string, unknown>>;
      finalize?: {
        winnerId: string | null;
        finalSummary: Record<string, unknown>;
      };
    }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const s = mockSessions.get(sessionId);
      if (!s || s.status !== 'ACTIVE') return null;
      if (
        typeof payload.expectedSeq === 'number' &&
        Number(s.stateData?.seq ?? 0) !== payload.expectedSeq
      ) {
        return null;
      }
      if (payload.actionId && s.stateData?.processedActions?.[payload.actionId]) {
        return null;
      }
      s.stateData.publicState = { ...(s.stateData.publicState ?? {}), dice: payload.nextDice };
      s.diceSnapshot = payload.nextDice;
      if (payload.privateDice) s.stateData.privateDice = payload.privateDice;
      if (payload.privateByUser) s.stateData.privateByUser = payload.privateByUser;
      s.stateData.seq = Number(s.stateData?.seq ?? 0) + 1;
      if (payload.actionId) {
        s.stateData.processedActions = {
          ...(s.stateData.processedActions ?? {}),
          [payload.actionId]: { at: now.toISOString() },
        };
      }
      if (payload.finalize) {
        s.status = 'COMPLETED';
        s.winnerId = payload.finalize.winnerId;
        s.finalSummary = payload.finalize.finalSummary;
        s.endedAt = now;
        s.stateData.publicState.serverEnded = true;
        s.stateData.publicState.completedByServer = true;
      }
      s.lastActivityAt = now;
      s.updatedAt = now;
      return mapDoc(s);
    }

    const filter: Record<string, unknown> = {
      _id: sessionId,
      status: 'ACTIVE',
      'stateData.publicState.dice.phase': { $in: ['ROLLING', 'BIDDING'] },
    };
    if (typeof payload.expectedSeq === 'number') filter['stateData.seq'] = payload.expectedSeq;
    if (payload.actionId) {
      filter[`stateData.processedActions.${payload.actionId}`] = { $exists: false };
    }
    const setFields: Record<string, unknown> = {
      'stateData.publicState.dice': payload.nextDice,
      diceSnapshot: payload.nextDice,
      lastActivityAt: now,
    };
    if (payload.privateDice) setFields['stateData.privateDice'] = payload.privateDice;
    if (payload.privateByUser) setFields['stateData.privateByUser'] = payload.privateByUser;
    if (payload.actionId) {
      setFields[`stateData.processedActions.${payload.actionId}`] = { at: now.toISOString() };
    }
    if (payload.finalize) {
      setFields.status = 'COMPLETED';
      setFields.winnerId = payload.finalize.winnerId;
      setFields.finalSummary = payload.finalize.finalSummary;
      setFields.endedAt = now;
      setFields['stateData.publicState.serverEnded'] = true;
      setFields['stateData.publicState.completedByServer'] = true;
    }
    const updated = await GameSessionModel.findOneAndUpdate(
      filter,
      { $set: setFields, $inc: { 'stateData.seq': 1 } },
      { new: true }
    ).lean();
    return updated ? mapDoc(updated) : null;
  },
};
