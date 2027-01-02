import { randomUUID } from 'node:crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} from '../../../utils/errors.js';
import { selectRandomDrawPrompt } from './draw.prompts.js';

export const DRAW_TURN_DURATION_MS = 20_000;
export const DRAW_DEFAULT_TURNS = 4; // Equal pairs so both players draw twice
export const DRAW_MAX_STROKE_BATCH_BYTES = 32 * 1024;
export const DRAW_MAX_TOTAL_STROKES = 400;
export const DRAW_MAX_GUESS_LENGTH = 60;

export type DrawPhase =
  | 'WAITING_READY'
  | 'DRAWING'
  | 'TURN_RESULT'
  | 'PAUSED'
  | 'FINISHED';

export type DrawTurnOutcome = 'GUESSED' | 'TIMEOUT' | 'REPORTED';

export interface DrawPoint {
  x: number;
  y: number;
}

export interface DrawStroke {
  id: string;
  color: string;
  width: number;
  points: DrawPoint[];
}

export interface DrawGuessEntry {
  id: string;
  userId: string;
  text: string;
  correct: boolean;
  submittedAt: string;
}

export interface DrawTurnHistoryEntry {
  turnNumber: number;
  turnId: string;
  artistId: string;
  guesserId: string;
  revealedWord: string;
  outcome: DrawTurnOutcome;
  winnerId: string | null;
  guessesCount: number;
  resolvedAt: string;
}

export interface DrawPublicState {
  phase: DrawPhase;
  hostId: string;
  guestId: string;
  artistId: string;
  guesserId: string;
  turnNumber: number;
  maxTurns: number;
  turnId: string;
  turnEndsAt: string | null;
  turnEndsAtMs: number | null;
  pausedRemainingMs: number | null;
  scores: Record<string, number>;
  strokes: DrawStroke[];
  guesses: DrawGuessEntry[];
  revealedWord: string | null;
  lastOutcome: DrawTurnOutcome | null;
  history: DrawTurnHistoryEntry[];
  usedPromptsCount: number;
  reportedPrivately?: boolean;
  prePausePhase?: 'DRAWING' | 'TURN_RESULT' | null;
  winnerId: string | null;
  updatedAt: string;
}

export interface DrawPrivateState {
  secretWord: string;
  usedPrompts: string[];
  reports: Array<{
    userId: string;
    reason: string;
    turnId: string;
    strokesSnapshot: DrawStroke[];
    reportedAt: string;
  }>;
}

export function normalizeGuessWord(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function generateDrawTurnId(turnNumber: number): string {
  return `draw-t${turnNumber}-${randomUUID().slice(0, 8)}`;
}

export function createInitialDrawState(
  hostId: string,
  guestId: string,
  options?: { maxTurns?: number; nowMs?: number; secretWord?: string }
): { state: DrawPublicState; privateDraw: DrawPrivateState } {
  const nowMs = options?.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const maxTurns = options?.maxTurns ?? DRAW_DEFAULT_TURNS;
  if (!Number.isInteger(maxTurns) || maxTurns < 2 || maxTurns > 6 || maxTurns % 2 !== 0) {
    throw new BadRequestError(
      'Speed Draw requires an even number of turns (2, 4, or 6) so both players draw equally',
      'INVALID_ROUND_COUNT'
    );
  }
  const secretWord = options?.secretWord ?? selectRandomDrawPrompt([]);

  const scores: Record<string, number> = {
    [hostId]: 0,
    ...(guestId && guestId !== hostId ? { [guestId]: 0 } : {}),
  };

  return {
    state: {
      phase: 'DRAWING',
      hostId,
      guestId,
      artistId: hostId,
      guesserId: guestId || hostId,
      turnNumber: 1,
      maxTurns,
      turnId: generateDrawTurnId(1),
      turnEndsAt: new Date(nowMs + DRAW_TURN_DURATION_MS).toISOString(),
      turnEndsAtMs: nowMs + DRAW_TURN_DURATION_MS,
      pausedRemainingMs: null,
      scores,
      strokes: [],
      guesses: [],
      revealedWord: null,
      lastOutcome: null,
      history: [],
      usedPromptsCount: 1,
      prePausePhase: null,
      winnerId: null,
      updatedAt: nowIso,
    },
    privateDraw: {
      secretWord,
      usedPrompts: [secretWord],
      reports: [],
    },
  };
}

export function cloneDrawState(state: DrawPublicState): DrawPublicState {
  return {
    ...state,
    scores: { ...state.scores },
    strokes: (state.strokes ?? []).map((s) => ({
      ...s,
      points: (s.points ?? []).map((p) => ({ x: p.x, y: p.y })),
    })),
    guesses: (state.guesses ?? []).map((g) => ({ ...g })),
    history: (state.history ?? []).map((h) => ({ ...h })),
  };
}

export function appendDrawStrokes(
  current: DrawPublicState,
  input: {
    actorId: string;
    turnId: string;
    strokes: DrawStroke[];
    nowMs?: number;
  }
): DrawPublicState {
  const nowMs = input.nowMs ?? Date.now();
  if (current.phase !== 'DRAWING') {
    throw new ConflictError('Drawing turn is not active', 'STALE_STATE');
  }
  if (current.turnEndsAtMs && nowMs >= current.turnEndsAtMs) {
    throw new ConflictError('Drawing turn has timed out', 'TURN_TIMEOUT');
  }
  if (input.turnId !== current.turnId) {
    throw new ConflictError('Stale drawing turnId', 'STALE_STATE');
  }
  if (input.actorId !== current.artistId) {
    throw new ForbiddenError('Only the artist can draw on this turn', 'NOT_ARTIST');
  }
  const byteSize = Buffer.byteLength(JSON.stringify(input.strokes), 'utf8');
  if (byteSize > DRAW_MAX_STROKE_BATCH_BYTES) {
    throw new BadRequestError(
      'Stroke batch exceeds 32 KB limit',
      'STROKE_BATCH_TOO_LARGE'
    );
  }

  const next = cloneDrawState(current);
  const existingIds = new Set(next.strokes.map((s) => s.id));
  const uniqueIncoming: DrawStroke[] = [];
  for (const stroke of input.strokes) {
    if (!existingIds.has(stroke.id)) {
      existingIds.add(stroke.id);
      uniqueIncoming.push(stroke);
    }
  }
  const remainingSlots = Math.max(0, DRAW_MAX_TOTAL_STROKES - next.strokes.length);
  if (uniqueIncoming.length > remainingSlots) {
    throw new BadRequestError(
      `Drawing stroke limit (${DRAW_MAX_TOTAL_STROKES}) reached; ${uniqueIncoming.length - remainingSlots} stroke(s) could not be saved`,
      'DRAWING_STROKE_LIMIT_REACHED'
    );
  }
  next.strokes.push(...uniqueIncoming);
  next.updatedAt = new Date(nowMs).toISOString();
  return next;
}

export interface DrawTurnResolution {
  state: DrawPublicState;
  correct: boolean;
  turnResolved: boolean;
  matchEnded: boolean;
  winnerId: string | null;
  outcome: DrawTurnOutcome | null;
  ignoredDuplicate: boolean;
}

function finalizeDrawMatchWinner(scores: Record<string, number>, hostId: string, guestId: string): string | null {
  const hScore = scores[hostId] ?? 0;
  const gScore = guestId ? scores[guestId] ?? 0 : 0;
  if (hScore > gScore) return hostId;
  if (gScore > hScore) return guestId;
  return null; // Tie
}

export function submitDrawGuess(
  current: DrawPublicState,
  secretWord: string,
  input: {
    actorId: string;
    turnId: string;
    guess: string;
    nowMs?: number;
  }
): DrawTurnResolution {
  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (current.phase === 'FINISHED') {
    throw new ConflictError('Speed Draw match has already finished', 'GAME_NOT_ACTIVE');
  }
  if (current.phase !== 'DRAWING') {
    return {
      state: current,
      correct: false,
      turnResolved: false,
      matchEnded: false,
      winnerId: current.winnerId,
      outcome: null,
      ignoredDuplicate: true,
    };
  }
  if (input.turnId !== current.turnId) {
    throw new ConflictError('Stale drawing turnId', 'STALE_STATE');
  }
  if (input.actorId !== current.guesserId) {
    throw new ForbiddenError('Only the guesser can submit guesses', 'NOT_GUESSER');
  }

  const trimmed = input.guess.trim();
  if (trimmed.length < 1 || trimmed.length > DRAW_MAX_GUESS_LENGTH) {
    throw new BadRequestError(
      'Guess must be between 1 and 60 characters',
      'INVALID_GUESS'
    );
  }

  // Late submission check at or after exact server deadline
  if (current.turnEndsAtMs && nowMs >= current.turnEndsAtMs) {
    return resolveDrawTimeout(current, secretWord, nowMs);
  }

  const next = cloneDrawState(current);
  const isCorrect =
    normalizeGuessWord(trimmed) === normalizeGuessWord(secretWord);
  next.guesses.push({
    id: `g-${randomUUID().slice(0, 8)}`,
    userId: input.actorId,
    text: trimmed,
    correct: isCorrect,
    submittedAt: nowIso,
  });
  next.updatedAt = nowIso;

  if (!isCorrect) {
    return {
      state: next,
      correct: false,
      turnResolved: false,
      matchEnded: false,
      winnerId: null,
      outcome: null,
      ignoredDuplicate: false,
    };
  }

  // First correct guess immediately ends turn and awards +1 point to guesser
  next.scores[input.actorId] = (next.scores[input.actorId] ?? 0) + 1;
  next.revealedWord = secretWord;
  next.lastOutcome = 'GUESSED';
  next.turnEndsAt = null;
  next.turnEndsAtMs = null;

  const entry: DrawTurnHistoryEntry = {
    turnNumber: next.turnNumber,
    turnId: next.turnId,
    artistId: next.artistId,
    guesserId: next.guesserId,
    revealedWord: secretWord,
    outcome: 'GUESSED',
    winnerId: input.actorId,
    guessesCount: next.guesses.length,
    resolvedAt: nowIso,
  };
  next.history.push(entry);

  const isLastTurn = next.turnNumber >= next.maxTurns;
  if (isLastTurn) {
    next.phase = 'FINISHED';
    next.winnerId = finalizeDrawMatchWinner(next.scores, next.hostId, next.guestId);
    return {
      state: next,
      correct: true,
      turnResolved: true,
      matchEnded: true,
      winnerId: next.winnerId,
      outcome: 'GUESSED',
      ignoredDuplicate: false,
    };
  }

  next.phase = 'TURN_RESULT';
  return {
    state: next,
    correct: true,
    turnResolved: true,
    matchEnded: false,
    winnerId: input.actorId,
    outcome: 'GUESSED',
    ignoredDuplicate: false,
  };
}

export function resolveDrawTimeout(
  current: DrawPublicState,
  secretWord: string,
  nowMs = Date.now()
): DrawTurnResolution {
  if (current.phase !== 'DRAWING') {
    return {
      state: current,
      correct: false,
      turnResolved: false,
      matchEnded: false,
      winnerId: current.winnerId,
      outcome: null,
      ignoredDuplicate: true,
    };
  }
  // Never resolve a timeout prematurely before the server deadline
  if (current.turnEndsAtMs && nowMs < current.turnEndsAtMs) {
    return {
      state: current,
      correct: false,
      turnResolved: false,
      matchEnded: false,
      winnerId: null,
      outcome: null,
      ignoredDuplicate: true,
    };
  }

  const nowIso = new Date(nowMs).toISOString();
  const next = cloneDrawState(current);
  next.revealedWord = secretWord;
  next.lastOutcome = 'TIMEOUT';
  next.turnEndsAt = null;
  next.turnEndsAtMs = null;
  next.updatedAt = nowIso;

  const entry: DrawTurnHistoryEntry = {
    turnNumber: next.turnNumber,
    turnId: next.turnId,
    artistId: next.artistId,
    guesserId: next.guesserId,
    revealedWord: secretWord,
    outcome: 'TIMEOUT',
    winnerId: null,
    guessesCount: next.guesses.length,
    resolvedAt: nowIso,
  };
  next.history.push(entry);

  if (next.turnNumber >= next.maxTurns) {
    next.phase = 'FINISHED';
    next.winnerId = finalizeDrawMatchWinner(next.scores, next.hostId, next.guestId);
    return {
      state: next,
      correct: false,
      turnResolved: true,
      matchEnded: true,
      winnerId: next.winnerId,
      outcome: 'TIMEOUT',
      ignoredDuplicate: false,
    };
  }

  next.phase = 'TURN_RESULT';
  return {
    state: next,
    correct: false,
    turnResolved: true,
    matchEnded: false,
    winnerId: null,
    outcome: 'TIMEOUT',
    ignoredDuplicate: false,
  };
}

export function prepareNextDrawTurn(
  current: DrawPublicState,
  privateDraw: DrawPrivateState,
  options?: { nowMs?: number; secretWord?: string }
): { state: DrawPublicState; privateDraw: DrawPrivateState } {
  const nowMs = options?.nowMs ?? Date.now();
  const next = cloneDrawState(current);
  const nextTurnNumber = next.turnNumber + 1;
  const nextSecret =
    options?.secretWord ?? selectRandomDrawPrompt(privateDraw.usedPrompts);

  // Swap roles cleanly so both players get equal drawing turns
  const prevArtist = next.artistId;
  next.artistId = next.guesserId;
  next.guesserId = prevArtist;
  next.phase = 'DRAWING';
  next.turnNumber = nextTurnNumber;
  next.turnId = generateDrawTurnId(nextTurnNumber);
  next.turnEndsAt = new Date(nowMs + DRAW_TURN_DURATION_MS).toISOString();
  next.turnEndsAtMs = nowMs + DRAW_TURN_DURATION_MS;
  next.pausedRemainingMs = null;
  next.strokes = [];
  next.guesses = [];
  next.revealedWord = null;
  next.lastOutcome = null;
  next.prePausePhase = null;
  next.usedPromptsCount = privateDraw.usedPrompts.length + 1;
  next.updatedAt = new Date(nowMs).toISOString();

  return {
    state: next,
    privateDraw: {
      secretWord: nextSecret,
      usedPrompts: [...privateDraw.usedPrompts, nextSecret],
      reports: [...privateDraw.reports],
    },
  };
}
