import { randomInt, randomUUID } from 'node:crypto';
import {
  BadRequestError,
  ConflictError,
} from '../../../utils/errors.js';

export const DUEL_TARGET_WINS = 3;
export const DUEL_MAX_SCORED_ROUNDS = 5;
export const DUEL_MIN_WAIT_MS = 1800;
export const DUEL_MAX_WAIT_MS = 4800;
export const DUEL_TIE_TOLERANCE_MS = 15;
export const DUEL_MAX_ACK_SKEW_MS = 1200;

export type DuelPhase =
  | 'WAITING_GO'
  | 'GO'
  | 'ROUND_RESULT'
  | 'PAUSED'
  | 'FINISHED';

export type DuelRoundOutcomeType = 'WIN' | 'FALSE_START' | 'TIE' | 'VOID';

export interface DuelTapEntry {
  userId: string;
  tappedAt: string;
  reactionMs: number | null;
  falseStart: boolean;
}

export interface DuelCueAckEntry {
  ackedAt: string;
  ackedAtMs: number;
}

export interface DuelRoundHistoryEntry {
  roundNumber: number;
  roundId: string;
  outcome: DuelRoundOutcomeType;
  winnerId: string | null;
  reason: string;
  taps: Record<string, DuelTapEntry>;
  resolvedAt: string;
}

export interface DuelState {
  phase: DuelPhase;
  hostId: string;
  guestId: string;
  roundNumber: number;
  roundId: string;
  targetWins: number;
  maxScoredRounds: number;
  scores: Record<string, number>;
  cueIssuedAt: string | null;
  cueIssuedAtMs: number | null;
  cueAcks: Record<string, DuelCueAckEntry>;
  taps: Record<string, DuelTapEntry>;
  lastRoundOutcome: DuelRoundHistoryEntry | null;
  history: DuelRoundHistoryEntry[];
  prePausePhase: 'WAITING_GO' | 'GO' | 'ROUND_RESULT' | null;
  winnerId: string | null;
  updatedAt: string;
}

export function generateDuelDelayMs(
  minMs = DUEL_MIN_WAIT_MS,
  maxMs = DUEL_MAX_WAIT_MS
): number {
  const safeMin = Math.max(100, Math.floor(minMs));
  const safeMax = Math.max(safeMin, Math.floor(maxMs));
  return randomInt(safeMin, safeMax + 1);
}

export function generateDuelRoundId(roundNumber: number): string {
  return `duel-r${roundNumber}-${randomUUID().slice(0, 8)}`;
}

export function createInitialDuelState(
  hostId: string,
  guestId: string,
  options?: { nowMs?: number; minWaitMs?: number; maxWaitMs?: number }
): { state: DuelState; scheduledGoAtMs: number } {
  const nowMs = options?.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const delayMs = generateDuelDelayMs(options?.minWaitMs, options?.maxWaitMs);
  const scores: Record<string, number> = {
    [hostId]: 0,
    ...(guestId && guestId !== hostId ? { [guestId]: 0 } : {}),
  };

  return {
    state: {
      phase: 'WAITING_GO',
      hostId,
      guestId,
      roundNumber: 1,
      roundId: generateDuelRoundId(1),
      targetWins: DUEL_TARGET_WINS,
      maxScoredRounds: DUEL_MAX_SCORED_ROUNDS,
      scores,
      cueIssuedAt: null,
      cueIssuedAtMs: null,
      cueAcks: {},
      taps: {},
      lastRoundOutcome: null,
      history: [],
      prePausePhase: null,
      winnerId: null,
      updatedAt: nowIso,
    },
    scheduledGoAtMs: nowMs + delayMs,
  };
}

export function cloneDuelState(state: DuelState): DuelState {
  return {
    ...state,
    scores: { ...state.scores },
    cueAcks: Object.fromEntries(
      Object.entries(state.cueAcks ?? {}).map(([k, v]) => [k, { ...v }])
    ),
    taps: Object.fromEntries(
      Object.entries(state.taps ?? {}).map(([k, v]) => [k, { ...v }])
    ),
    lastRoundOutcome: state.lastRoundOutcome
      ? {
          ...state.lastRoundOutcome,
          taps: Object.fromEntries(
            Object.entries(state.lastRoundOutcome.taps ?? {}).map(([k, v]) => [
              k,
              { ...v },
            ])
          ),
        }
      : null,
    history: (state.history ?? []).map((h) => ({
      ...h,
      taps: Object.fromEntries(
        Object.entries(h.taps ?? {}).map(([k, v]) => [k, { ...v }])
      ),
    })),
  };
}

export function prepareNextDuelRound(
  current: DuelState,
  options?: {
    incrementScoredRound: boolean;
    nowMs?: number;
    minWaitMs?: number;
    maxWaitMs?: number;
  }
): { state: DuelState; scheduledGoAtMs: number } {
  const nowMs = options?.nowMs ?? Date.now();
  const next = cloneDuelState(current);
  const nextRoundNumber = options?.incrementScoredRound
    ? next.roundNumber + 1
    : next.roundNumber;
  const delayMs = generateDuelDelayMs(options?.minWaitMs, options?.maxWaitMs);

  next.phase = 'WAITING_GO';
  next.roundNumber = nextRoundNumber;
  next.roundId = generateDuelRoundId(nextRoundNumber);
  next.cueIssuedAt = null;
  next.cueIssuedAtMs = null;
  next.cueAcks = {};
  next.taps = {};
  next.prePausePhase = null;
  next.updatedAt = new Date(nowMs).toISOString();

  return { state: next, scheduledGoAtMs: nowMs + delayMs };
}

export function issueDuelGoCue(
  current: DuelState,
  nowMs = Date.now()
): { state: DuelState; issued: boolean } {
  if (current.phase !== 'WAITING_GO') {
    return { state: current, issued: false };
  }
  const next = cloneDuelState(current);
  const nowIso = new Date(nowMs).toISOString();
  next.phase = 'GO';
  next.cueIssuedAt = nowIso;
  next.cueIssuedAtMs = nowMs;
  next.updatedAt = nowIso;
  return { state: next, issued: true };
}

export function recordDuelCueAck(
  current: DuelState,
  input: { userId: string; roundId: string; nowMs?: number }
): { state: DuelState; recorded: boolean } {
  if (current.roundId !== input.roundId || current.phase !== 'GO') {
    return { state: current, recorded: false };
  }
  if (current.cueAcks[input.userId]) {
    return { state: current, recorded: false };
  }
  const nowMs = input.nowMs ?? Date.now();
  const next = cloneDuelState(current);
  next.cueAcks[input.userId] = {
    ackedAt: new Date(nowMs).toISOString(),
    ackedAtMs: nowMs,
  };
  next.updatedAt = new Date(nowMs).toISOString();
  return { state: next, recorded: true };
}

export interface ResolveDuelResult {
  state: DuelState;
  ignoredDuplicate: boolean;
  roundResolved: boolean;
  matchEnded: boolean;
  winnerId: string | null;
  outcome: DuelRoundOutcomeType | null;
  incrementScoredRound: boolean;
}

export function resolveDuelVoid(
  current: DuelState,
  reason: string,
  nowMs = Date.now()
): ResolveDuelResult {
  if (current.phase === 'FINISHED' || current.phase === 'ROUND_RESULT') {
    return {
      state: current,
      ignoredDuplicate: true,
      roundResolved: false,
      matchEnded: false,
      winnerId: current.winnerId,
      outcome: null,
      incrementScoredRound: false,
    };
  }
  const nowIso = new Date(nowMs).toISOString();
  const next = cloneDuelState(current);
  const entry: DuelRoundHistoryEntry = {
    roundNumber: next.roundNumber,
    roundId: next.roundId,
    outcome: 'VOID',
    winnerId: null,
    reason,
    taps: next.taps,
    resolvedAt: nowIso,
  };
  next.phase = 'ROUND_RESULT';
  next.lastRoundOutcome = entry;
  next.history.push(entry);
  next.updatedAt = nowIso;

  return {
    state: next,
    ignoredDuplicate: false,
    roundResolved: true,
    matchEnded: false,
    winnerId: null,
    outcome: 'VOID',
    incrementScoredRound: false,
  };
}

export function resolveDuelTap(
  current: DuelState,
  input: {
    actorId: string;
    roundId: string;
    nowMs?: number;
  }
): ResolveDuelResult {
  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (current.phase === 'FINISHED') {
    throw new ConflictError('Reaction Duel has already finished', 'GAME_NOT_ACTIVE');
  }
  if (current.phase === 'PAUSED') {
    throw new ConflictError('Reaction Duel is paused', 'STALE_STATE');
  }
  if (!input.roundId || input.roundId !== current.roundId) {
    throw new ConflictError(
      'Stale or invalid roundId for Reaction Duel',
      'STALE_STATE'
    );
  }
  if (current.phase === 'ROUND_RESULT') {
    return {
      state: current,
      ignoredDuplicate: true,
      roundResolved: false,
      matchEnded: false,
      winnerId: current.winnerId,
      outcome: null,
      incrementScoredRound: false,
    };
  }
  if (current.taps[input.actorId]) {
    return {
      state: current,
      ignoredDuplicate: true,
      roundResolved: false,
      matchEnded: false,
      winnerId: current.winnerId,
      outcome: null,
      incrementScoredRound: false,
    };
  }

  const opponentId =
    input.actorId === current.hostId ? current.guestId : current.hostId;
  if (!opponentId) {
    throw new BadRequestError('Opponent is missing from duel session', 'INVALID_STATE');
  }

  const next = cloneDuelState(current);

  // Early tap before GO -> immediate FALSE_START loss for tapper, +1 to opponent
  if (next.phase === 'WAITING_GO') {
    const tapEntry: DuelTapEntry = {
      userId: input.actorId,
      tappedAt: nowIso,
      reactionMs: null,
      falseStart: true,
    };
    next.taps[input.actorId] = tapEntry;
    next.scores[opponentId] = (next.scores[opponentId] ?? 0) + 1;

    const entry: DuelRoundHistoryEntry = {
      roundNumber: next.roundNumber,
      roundId: next.roundId,
      outcome: 'FALSE_START',
      winnerId: opponentId,
      reason: 'EARLY_TAP',
      taps: next.taps,
      resolvedAt: nowIso,
    };
    next.lastRoundOutcome = entry;
    next.history.push(entry);
    next.updatedAt = nowIso;

    if ((next.scores[opponentId] ?? 0) >= next.targetWins) {
      next.phase = 'FINISHED';
      next.winnerId = opponentId;
      return {
        state: next,
        ignoredDuplicate: false,
        roundResolved: true,
        matchEnded: true,
        winnerId: opponentId,
        outcome: 'FALSE_START',
        incrementScoredRound: false,
      };
    }

    next.phase = 'ROUND_RESULT';
    return {
      state: next,
      ignoredDuplicate: false,
      roundResolved: true,
      matchEnded: false,
      winnerId: opponentId,
      outcome: 'FALSE_START',
      incrementScoredRound: true,
    };
  }

  // Valid tap during GO
  const cueMs = next.cueIssuedAtMs ?? nowMs;
  const reactionMs = Math.max(0, Math.round(nowMs - cueMs));
  next.taps[input.actorId] = {
    userId: input.actorId,
    tappedAt: nowIso,
    reactionMs,
    falseStart: false,
  };
  next.updatedAt = nowIso;

  const hostTap = next.taps[next.hostId];
  const guestTap = next.taps[next.guestId];

  // If only one player has tapped so far, wait for the second player (or worker timeout)
  if (!hostTap || !guestTap) {
    return {
      state: next,
      ignoredDuplicate: false,
      roundResolved: false,
      matchEnded: false,
      winnerId: null,
      outcome: null,
      incrementScoredRound: false,
    };
  }

  // Require both cue acknowledgements before comparing timing and awarding points
  const hostAck = next.cueAcks[next.hostId];
  const guestAck = next.cueAcks[next.guestId];
  if (!hostAck || !guestAck) {
    return resolveDuelVoid(next, 'MISSING_CUE_ACK', nowMs);
  }
  if (Math.abs(hostAck.ackedAtMs - guestAck.ackedAtMs) > DUEL_MAX_ACK_SKEW_MS) {
    return resolveDuelVoid(next, 'NETWORK_LATENCY_SKEW', nowMs);
  }

  const hostMs = hostTap.reactionMs ?? Number.MAX_SAFE_INTEGER;
  const guestMs = guestTap.reactionMs ?? Number.MAX_SAFE_INTEGER;

  // Indistinguishable tie -> 0 points, automatic replay
  if (Math.abs(hostMs - guestMs) <= DUEL_TIE_TOLERANCE_MS) {
    const entry: DuelRoundHistoryEntry = {
      roundNumber: next.roundNumber,
      roundId: next.roundId,
      outcome: 'TIE',
      winnerId: null,
      reason: 'INDISTINGUISHABLE_TIE',
      taps: next.taps,
      resolvedAt: nowIso,
    };
    next.phase = 'ROUND_RESULT';
    next.lastRoundOutcome = entry;
    next.history.push(entry);
    next.updatedAt = nowIso;
    return {
      state: next,
      ignoredDuplicate: false,
      roundResolved: true,
      matchEnded: false,
      winnerId: null,
      outcome: 'TIE',
      incrementScoredRound: false,
    };
  }

  const roundWinnerId = hostMs < guestMs ? next.hostId : next.guestId;
  next.scores[roundWinnerId] = (next.scores[roundWinnerId] ?? 0) + 1;
  const entry: DuelRoundHistoryEntry = {
    roundNumber: next.roundNumber,
    roundId: next.roundId,
    outcome: 'WIN',
    winnerId: roundWinnerId,
    reason: 'FASTER_REACTION',
    taps: next.taps,
    resolvedAt: nowIso,
  };
  next.lastRoundOutcome = entry;
  next.history.push(entry);

  if ((next.scores[roundWinnerId] ?? 0) >= next.targetWins) {
    next.phase = 'FINISHED';
    next.winnerId = roundWinnerId;
    return {
      state: next,
      ignoredDuplicate: false,
      roundResolved: true,
      matchEnded: true,
      winnerId: roundWinnerId,
      outcome: 'WIN',
      incrementScoredRound: false,
    };
  }

  next.phase = 'ROUND_RESULT';
  return {
    state: next,
    ignoredDuplicate: false,
    roundResolved: true,
    matchEnded: false,
    winnerId: roundWinnerId,
    outcome: 'WIN',
    incrementScoredRound: true,
  };
}
