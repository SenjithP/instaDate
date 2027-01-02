import { logger } from '../../../config/logger.js';
import { emitToGameRoom, emitToUser } from '../../../realtime/socket.js';
import { gamesRepository } from '../games.repository.js';
import {
  generateDuelDelayMs,
  issueDuelGoCue,
  prepareNextDuelRound,
  resolveDuelVoid,
  type DuelState,
} from './duel.engine.js';

const DEFAULT_ACK_TIMEOUT_MS = 6000;
const DEFAULT_NEXT_ROUND_DELAY_MS = 1600;
export const MAX_DUEL_TIMER_RETRIES = 3;

const goTimers = new Map<string, NodeJS.Timeout>();
const ackTimers = new Map<string, NodeJS.Timeout>();
const nextRoundTimers = new Map<string, NodeJS.Timeout>();

function clearMapTimer(map: Map<string, NodeJS.Timeout>, sessionId: string) {
  const existing = map.get(sessionId);
  if (existing) {
    clearTimeout(existing);
    map.delete(sessionId);
  }
}

export function cancelDuelTimers(sessionId: string): void {
  clearMapTimer(goTimers, sessionId);
  clearMapTimer(ackTimers, sessionId);
  clearMapTimer(nextRoundTimers, sessionId);
}

export function cancelAllDuelTimers(): void {
  for (const t of goTimers.values()) clearTimeout(t);
  for (const t of ackTimers.values()) clearTimeout(t);
  for (const t of nextRoundTimers.values()) clearTimeout(t);
  goTimers.clear();
  ackTimers.clear();
  nextRoundTimers.clear();
}

export function hasPendingDuelGoTimer(sessionId: string): boolean {
  return goTimers.has(sessionId);
}

export function hasPendingDuelNextRoundTimer(sessionId: string): boolean {
  return nextRoundTimers.has(sessionId);
}

export async function recoverActiveDuelTimers(): Promise<number> {
  const sessions = await gamesRepository.listActiveDuelSessions();
  let recovered = 0;
  for (const s of sessions) {
    const duel = s.stateData?.publicState?.duel as DuelState | undefined;
    if (!duel || duel.phase === 'FINISHED' || duel.phase === 'PAUSED') continue;

    if (duel.phase === 'WAITING_GO' && !goTimers.has(s.id)) {
      const scheduled = Number(s.stateData?.privateDuel?.scheduledGoAtMs ?? 0);
      const nextAt =
        scheduled > Date.now() ? scheduled : Date.now() + generateDuelDelayMs();
      scheduleDuelGo(s.id, duel.roundId, nextAt);
      recovered++;
    } else if (duel.phase === 'GO' && !ackTimers.has(s.id)) {
      const cueMs = duel.cueIssuedAtMs ?? 0;
      if (cueMs && Date.now() - cueMs > DEFAULT_ACK_TIMEOUT_MS) {
        const voidRes = resolveDuelVoid(duel, 'SERVER_RESTART_RECOVERY');
        if (voidRes.roundResolved) {
          const saved = await gamesRepository.applyDuelStateAtomic(s.id, {
            expectedRoundId: duel.roundId,
            expectedStatus: 'ACTIVE',
            expectedPhase: 'GO',
            expectedSeq: Number(s.stateData?.seq ?? 0),
            nextDuel: voidRes.state as unknown as Record<string, unknown>,
          });
          if (saved) {
            broadcastDuelSync(saved, [duel.hostId, duel.guestId]);
            scheduleDuelNextRound(s.id, duel.roundId, false);
            recovered++;
          }
        }
      } else {
        scheduleDuelAckTimeout(s.id, duel.roundId);
        recovered++;
      }
    } else if (duel.phase === 'ROUND_RESULT' && !nextRoundTimers.has(s.id)) {
      const last = duel.lastRoundOutcome;
      const incrementScoredRound = Boolean(
        last && (last.outcome === 'WIN' || last.outcome === 'FALSE_START')
      );
      scheduleDuelNextRound(s.id, duel.roundId, incrementScoredRound, 400);
      recovered++;
    }
  }
  return recovered;
}

function projectDuelSession(session: any) {
  if (!session) return null;
  const rawState = (session.stateData ?? {}) as Record<string, unknown>;
  const {
    privateByUser: _p,
    answerKey: _k,
    processedActions: _a,
    privateDuel: _d,
    ...safeState
  } = rawState;
  return {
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
    publicState: (rawState.publicState as Record<string, unknown>) ?? safeState,
    disconnectedUserId: session.disconnectedUserId ?? null,
    graceEndsAt: session.graceEndsAt ?? null,
    winnerId: session.winnerId ?? null,
    finalSummary: session.finalSummary ?? null,
    rematchSessionId: session.rematchSessionId ?? null,
    rematchVotes: session.rematchVotes ?? {},
    sharedHighlight: session.sharedHighlight ?? null,
    highlightConsentByUser: session.highlightConsentByUser ?? {},
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    expiresAt: session.expiresAt,
  };
}

function broadcastDuelSync(session: any, userIds: string[]) {
  const projected = projectDuelSession(session);
  const publicState = (projected?.publicState ?? {}) as Record<string, unknown>;
  const payload = { session: projected, publicState, privateState: {} };
  emitToGameRoom(session.id, 'game:state_sync', payload);
  for (const uid of new Set(userIds.filter(Boolean))) {
    emitToUser(uid, 'game:state_sync', payload);
  }
}

export function scheduleDuelAckTimeout(
  sessionId: string,
  roundId: string,
  timeoutMs = DEFAULT_ACK_TIMEOUT_MS
): void {
  clearMapTimer(ackTimers, sessionId);
  const timer = setTimeout(() => {
    ackTimers.delete(sessionId);
    void (async () => {
      try {
        const session = await gamesRepository.getSession(sessionId);
        if (!session || session.gameId !== 'G65' || session.status !== 'ACTIVE') {
          return;
        }
        const duel = session.stateData?.publicState?.duel as DuelState | undefined;
        if (!duel || duel.phase !== 'GO' || duel.roundId !== roundId) {
          return;
        }
        const hostDone = Boolean(duel.taps[duel.hostId]);
        const guestDone = Boolean(duel.taps[duel.guestId]);
        if (hostDone && guestDone) return;

        // If a player missed the GO signal / timed out, void round (0 points) and replay safely
        const voidRes = resolveDuelVoid(duel, 'SIGNAL_TIMEOUT');
        if (!voidRes.roundResolved) return;
        const saved = await gamesRepository.applyDuelStateAtomic(sessionId, {
          expectedRoundId: roundId,
          expectedStatus: 'ACTIVE',
          expectedPhase: 'GO',
          expectedSeq: Number(session.stateData?.seq ?? 0),
          nextDuel: voidRes.state as unknown as Record<string, unknown>,
        });
        if (!saved) return;
        broadcastDuelSync(saved, [duel.hostId, duel.guestId]);
        scheduleDuelNextRound(sessionId, roundId, false);
      } catch (err) {
        logger.warn({ err, sessionId, roundId }, 'Duel ack timeout handler failed; will retry on recovery sweep');
      }
    })();
  }, timeoutMs);
  timer.unref?.();
  ackTimers.set(sessionId, timer);
}

export function scheduleDuelGo(
  sessionId: string,
  roundId: string,
  scheduledGoAtMs: number,
  attempt = 0
): void {
  clearMapTimer(goTimers, sessionId);
  const delayMs = Math.max(50, scheduledGoAtMs - Date.now());
  const timer = setTimeout(() => {
    goTimers.delete(sessionId);
    void (async () => {
      try {
        const session = await gamesRepository.getSession(sessionId);
        if (!session || session.gameId !== 'G65' || session.status !== 'ACTIVE') {
          return;
        }
        const duel = session.stateData?.publicState?.duel as DuelState | undefined;
        if (!duel || duel.phase !== 'WAITING_GO' || duel.roundId !== roundId) {
          return;
        }
        const issued = issueDuelGoCue(duel, Date.now());
        if (!issued.issued) return;
        const saved = await gamesRepository.applyDuelStateAtomic(sessionId, {
          expectedRoundId: roundId,
          expectedStatus: 'ACTIVE',
          expectedPhase: 'WAITING_GO',
          expectedSeq: Number(session.stateData?.seq ?? 0),
          nextDuel: issued.state as unknown as Record<string, unknown>,
        });
        if (!saved) return;
        broadcastDuelSync(saved, [duel.hostId, duel.guestId]);
        emitToGameRoom(sessionId, 'duel:go', {
          sessionId,
          roundId,
          cueIssuedAt: issued.state.cueIssuedAt,
        });
        scheduleDuelAckTimeout(sessionId, roundId);
      } catch (err) {
        if (attempt < MAX_DUEL_TIMER_RETRIES) {
          const backoffMs = 250 * 2 ** attempt;
          logger.warn(
            { err, sessionId, roundId, attempt: attempt + 1, backoffMs },
            'Duel GO timer handler failed; scheduling bounded retry'
          );
          scheduleDuelGo(sessionId, roundId, Date.now() + backoffMs, attempt + 1);
        } else {
          logger.error(
            { err, sessionId, roundId, attempts: attempt + 1 },
            'Duel GO timer retries exhausted; handing over to periodic recovery worker'
          );
        }
      }
    })();
  }, delayMs);
  timer.unref?.();
  goTimers.set(sessionId, timer);
}

export function scheduleDuelNextRound(
  sessionId: string,
  previousRoundId: string,
  incrementScoredRound: boolean,
  delayMs = DEFAULT_NEXT_ROUND_DELAY_MS,
  attempt = 0
): void {
  clearMapTimer(ackTimers, sessionId);
  clearMapTimer(nextRoundTimers, sessionId);
  const timer = setTimeout(() => {
    nextRoundTimers.delete(sessionId);
    void (async () => {
      try {
        const session = await gamesRepository.getSession(sessionId);
        if (!session || session.gameId !== 'G65' || session.status !== 'ACTIVE') {
          return;
        }
        const duel = session.stateData?.publicState?.duel as DuelState | undefined;
        if (
          !duel ||
          duel.phase !== 'ROUND_RESULT' ||
          duel.roundId !== previousRoundId
        ) {
          return;
        }
        const { state: nextDuel, scheduledGoAtMs } = prepareNextDuelRound(duel, {
          incrementScoredRound,
        });
        const saved = await gamesRepository.applyDuelStateAtomic(sessionId, {
          expectedRoundId: previousRoundId,
          expectedStatus: 'ACTIVE',
          expectedPhase: 'ROUND_RESULT',
          expectedSeq: Number(session.stateData?.seq ?? 0),
          nextDuel: nextDuel as unknown as Record<string, unknown>,
          privateDuel: { scheduledGoAtMs },
          currentRound: nextDuel.roundNumber,
        });
        if (!saved) return;
        broadcastDuelSync(saved, [duel.hostId, duel.guestId]);
        scheduleDuelGo(sessionId, nextDuel.roundId, scheduledGoAtMs);
      } catch (err) {
        if (attempt < MAX_DUEL_TIMER_RETRIES) {
          const backoffMs = 350 * 2 ** attempt;
          logger.warn(
            { err, sessionId, previousRoundId, attempt: attempt + 1, backoffMs },
            'Duel next-round timer handler failed; scheduling bounded retry'
          );
          scheduleDuelNextRound(
            sessionId,
            previousRoundId,
            incrementScoredRound,
            backoffMs,
            attempt + 1
          );
        } else {
          logger.error(
            { err, sessionId, previousRoundId, attempts: attempt + 1 },
            'Duel next-round timer retries exhausted; handing over to periodic recovery worker'
          );
        }
      }
    })();
  }, delayMs);
  timer.unref?.();
  nextRoundTimers.set(sessionId, timer);
}
