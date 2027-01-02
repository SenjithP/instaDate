import { logger } from '../../../config/logger.js';
import { emitToGameRoom, emitToUser } from '../../../realtime/socket.js';
import { gamesRepository } from '../games.repository.js';
import {
  prepareNextDrawTurn,
  resolveDrawTimeout,
  type DrawPrivateState,
  type DrawPublicState,
} from './draw.engine.js';

const DEFAULT_NEXT_TURN_DELAY_MS = 20_000; // Gives players time to click Switch Roles explicitly
const turnTimers = new Map<string, NodeJS.Timeout>();
const nextTurnTimers = new Map<string, NodeJS.Timeout>();

function clearMapTimer(map: Map<string, NodeJS.Timeout>, sessionId: string) {
  const t = map.get(sessionId);
  if (t) {
    clearTimeout(t);
    map.delete(sessionId);
  }
}

export function cancelDrawTimers(sessionId: string): void {
  clearMapTimer(turnTimers, sessionId);
  clearMapTimer(nextTurnTimers, sessionId);
}

export function cancelAllDrawTimers(): void {
  for (const t of turnTimers.values()) clearTimeout(t);
  for (const t of nextTurnTimers.values()) clearTimeout(t);
  turnTimers.clear();
  nextTurnTimers.clear();
}

export function hasPendingDrawTimer(sessionId: string): boolean {
  return turnTimers.has(sessionId) || nextTurnTimers.has(sessionId);
}

function projectSessionForDrawEmit(session: any, userId?: string) {
  const rawState = (session.stateData ?? {}) as Record<string, any>;
  const {
    privateByUser,
    answerKey: _k,
    processedActions: _a,
    privateDuel: _d,
    privateDraw: _dr,
    ...safeState
  } = rawState;
  const publicState = (rawState.publicState ?? safeState) as Record<string, unknown>;
  const perUserPrivate =
    userId && privateByUser && typeof privateByUser === 'object'
      ? (privateByUser[userId] ?? {})
      : {};
  return {
    session: {
      id: session.id,
      gameId: session.gameId,
      matchId: session.matchId,
      hostId: session.hostId,
      invitationId: session.invitationId ?? null,
      mode: session.mode ?? 'LIVE',
      status: session.status,
      currentRound: session.currentRound,
      maxRounds: session.maxRounds,
      seq: Number(rawState.seq ?? 0),
      publicState,
      disconnectedUserId: session.disconnectedUserId ?? null,
      graceEndsAt: session.graceEndsAt ?? null,
      winnerId: session.winnerId ?? null,
      finalSummary: session.finalSummary ?? null,
      rematchSessionId: session.rematchSessionId ?? null,
      rematchVotes: session.rematchVotes ?? {},
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      expiresAt: session.expiresAt,
    },
    publicState,
    privateState: perUserPrivate,
  };
}

export function broadcastDrawSync(session: any, userIds: string[]): void {
  // Never leak artist secretWord to room-wide event!
  const roomPayload = projectSessionForDrawEmit(session);
  emitToGameRoom(session.id, 'game:state_sync', roomPayload);
  for (const uid of new Set(userIds.filter(Boolean))) {
    emitToUser(uid, 'game:state_sync', projectSessionForDrawEmit(session, uid));
  }
}

export function scheduleDrawTimeout(
  sessionId: string,
  turnId: string,
  turnEndsAtMs: number
): void {
  clearMapTimer(turnTimers, sessionId);
  const delayMs = Math.max(50, turnEndsAtMs - Date.now());
  const timer = setTimeout(() => {
    turnTimers.delete(sessionId);
    void (async () => {
      try {
        const session = await gamesRepository.getSession(sessionId);
        if (!session || session.gameId !== 'G66' || session.status !== 'ACTIVE') {
          return;
        }
        const draw = session.stateData?.publicState?.draw as DrawPublicState | undefined;
        const priv = session.stateData?.privateDraw as DrawPrivateState | undefined;
        if (!draw || !priv || draw.phase !== 'DRAWING' || draw.turnId !== turnId) {
          return;
        }
        const nowMs = Date.now();
        if (draw.turnEndsAtMs && nowMs < draw.turnEndsAtMs) {
          scheduleDrawTimeout(sessionId, turnId, draw.turnEndsAtMs);
          return;
        }
        const resolved = resolveDrawTimeout(draw, priv.secretWord, nowMs);
        if (!resolved.turnResolved) return;

        const finalize = resolved.matchEnded
          ? {
              winnerId: resolved.winnerId,
              finalSummary: {
                reason: 'COMPLETED',
                mode: 'COMPETITIVE',
                completedAt: new Date().toISOString(),
                scores: resolved.state.scores,
                history: resolved.state.history,
              },
            }
          : undefined;

        const saved = await gamesRepository.applyDrawStateAtomic(sessionId, {
          expectedTurnId: turnId,
          expectedStatus: 'ACTIVE',
          expectedPhase: 'DRAWING',
          expectedSeq: Number(session.stateData?.seq ?? 0),
          nextDraw: resolved.state as unknown as Record<string, unknown>,
          ...(finalize ? { finalize } : {}),
        });
        if (!saved) return;

        await gamesRepository.syncParticipantScores(sessionId, resolved.state.scores);
        broadcastDrawSync(saved, [draw.hostId, draw.guestId]);

        if (resolved.matchEnded) {
          const endPayload = {
            sessionId,
            reason: 'COMPLETED',
            winnerId: resolved.winnerId ?? undefined,
            finalSummary: saved.finalSummary ?? finalize?.finalSummary,
          };
          emitToGameRoom(sessionId, 'game:ended', endPayload);
          emitToUser(draw.hostId, 'game:ended', endPayload);
          if (draw.guestId && draw.guestId !== draw.hostId) {
            emitToUser(draw.guestId, 'game:ended', endPayload);
          }
        }
        // Story 2.144: Players explicitly choose Switch Roles or return to chat after TURN_RESULT
      } catch (err) {
        logger.warn({ err, sessionId, turnId }, 'Draw timeout handler failed; recovery worker will retry');
      }
    })();
  }, delayMs);
  timer.unref?.();
  turnTimers.set(sessionId, timer);
}

export function scheduleDrawNextTurn(
  sessionId: string,
  previousTurnId: string,
  delayMs = DEFAULT_NEXT_TURN_DELAY_MS
): void {
  clearMapTimer(turnTimers, sessionId);
  clearMapTimer(nextTurnTimers, sessionId);
  const timer = setTimeout(() => {
    nextTurnTimers.delete(sessionId);
    void (async () => {
      try {
        const session = await gamesRepository.getSession(sessionId);
        if (!session || session.gameId !== 'G66' || session.status !== 'ACTIVE') {
          return;
        }
        const draw = session.stateData?.publicState?.draw as DrawPublicState | undefined;
        const priv = session.stateData?.privateDraw as DrawPrivateState | undefined;
        if (!draw || !priv || draw.phase !== 'TURN_RESULT' || draw.turnId !== previousTurnId) {
          return;
        }
        const { state: nextDraw, privateDraw: nextPriv } = prepareNextDrawTurn(draw, priv);
        const saved = await gamesRepository.applyDrawStateAtomic(sessionId, {
          expectedTurnId: previousTurnId,
          expectedStatus: 'ACTIVE',
          expectedPhase: 'TURN_RESULT',
          expectedSeq: Number(session.stateData?.seq ?? 0),
          nextDraw: nextDraw as unknown as Record<string, unknown>,
          privateDraw: nextPriv,
          privateByUser: {
            [nextDraw.artistId]: { secretWord: nextPriv.secretWord },
            ...(nextDraw.guesserId !== nextDraw.artistId
              ? { [nextDraw.guesserId]: {} }
              : {}),
          },
          currentRound: nextDraw.turnNumber,
        });
        if (!saved) return;
        broadcastDrawSync(saved, [nextDraw.hostId, nextDraw.guestId]);
        if (nextDraw.turnEndsAtMs) {
          scheduleDrawTimeout(sessionId, nextDraw.turnId, nextDraw.turnEndsAtMs);
        }
      } catch (err) {
        logger.warn({ err, sessionId, previousTurnId }, 'Draw next-turn handler failed; recovery worker will retry');
      }
    })();
  }, delayMs);
  timer.unref?.();
  nextTurnTimers.set(sessionId, timer);
}

export async function recoverActiveDrawTimers(): Promise<number> {
  const sessions = await gamesRepository.listActiveDrawSessions();
  let recovered = 0;
  for (const s of sessions) {
    const draw = s.stateData?.publicState?.draw as DrawPublicState | undefined;
    if (!draw || draw.phase === 'FINISHED' || draw.phase === 'PAUSED') continue;
    if (draw.phase === 'DRAWING' && !turnTimers.has(s.id)) {
      const endsAt = draw.turnEndsAtMs ?? Date.now();
      scheduleDrawTimeout(s.id, draw.turnId, endsAt);
      recovered++;
    }
    // TURN_RESULT waits explicitly for player-triggered SWITCH_ROLES (Story 2.144)
  }
  return recovered;
}
