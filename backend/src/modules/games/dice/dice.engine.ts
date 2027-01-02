import { randomInt } from 'node:crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} from '../../../utils/errors.js';

export const DICE_PER_PLAYER = 3;
export const DICE_MIN_FACE = 1;
export const DICE_MAX_FACE = 6;
export const DICE_TOTAL_COUNT = 6;

export type DicePhase =
  | 'ROLLING'
  | 'BIDDING'
  | 'CUPS_REVEALED'
  | 'ABANDONED'
  | 'EXPIRED';

export interface DiceBid {
  userId: string;
  count: number;
  face: number;
  placedAt?: string;
}

export interface DicePublicState {
  phase: DicePhase;
  hostId: string;
  guestId: string;
  rolledByUser: Record<string, boolean>;
  currentTurnUserId: string | null;
  currentBid: DiceBid | null;
  bidHistory: DiceBid[];
  challengedBy: string | null;
  revealedRollsByUser: Record<string, [number, number, number]> | null;
  matchingCount: number | null;
  winnerId: string | null;
  updatedAt: string;
}

export interface DicePrivateState {
  rollsByUser: Record<string, [number, number, number]>;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function rollThreeDice(): [number, number, number] {
  return [
    randomInt(DICE_MIN_FACE, DICE_MAX_FACE + 1),
    randomInt(DICE_MIN_FACE, DICE_MAX_FACE + 1),
    randomInt(DICE_MIN_FACE, DICE_MAX_FACE + 1),
  ];
}

export function validateDiceBid(count: number, face: number): void {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > DICE_TOTAL_COUNT
  ) {
    throw new BadRequestError(
      `Bid count must be an integer between 1 and ${DICE_TOTAL_COUNT}`,
      'INVALID_BID_COUNT'
    );
  }
  if (
    !Number.isInteger(face) ||
    face < DICE_MIN_FACE ||
    face > DICE_MAX_FACE
  ) {
    throw new BadRequestError(
      `Bid face must be an integer between ${DICE_MIN_FACE} and ${DICE_MAX_FACE}`,
      'INVALID_BID_FACE'
    );
  }
}

export function isStrictlyHigherBid(
  candidate: { count: number; face: number },
  current: { count: number; face: number }
): boolean {
  return (
    candidate.count > current.count ||
    (candidate.count === current.count && candidate.face > current.face)
  );
}

export function buildDicePrivateByUser(
  privateDice: DicePrivateState,
  hostId: string,
  guestId: string
): Record<string, Record<string, unknown>> {
  return {
    [hostId]: { myDice: privateDice.rollsByUser[hostId] ?? [] },
    ...(guestId !== hostId
      ? { [guestId]: { myDice: privateDice.rollsByUser[guestId] ?? [] } }
      : {}),
  };
}

export function createInitialDiceState(
  hostId: string,
  guestId: string,
  options?: {
    nowMs?: number;
    rollsByUser?: Record<string, [number, number, number]>;
    autoRoll?: boolean;
  }
): { state: DicePublicState; privateDice: DicePrivateState } {
  if (!hostId || !guestId || hostId === guestId) {
    throw new BadRequestError(
      "Liar's Dice requires two distinct players",
      'INVALID_PLAYERS'
    );
  }
  const nowIso = new Date(options?.nowMs ?? Date.now()).toISOString();
  const hasExplicitRolls = Boolean(
    options?.rollsByUser?.[hostId] && options?.rollsByUser?.[guestId]
  );
  const autoRoll = options?.autoRoll ?? hasExplicitRolls;

  const rollsByUser: Record<string, [number, number, number]> = {};
  if (autoRoll) {
    rollsByUser[hostId] = [
      ...(options?.rollsByUser?.[hostId] ?? rollThreeDice()),
    ] as [number, number, number];
    rollsByUser[guestId] = [
      ...(options?.rollsByUser?.[guestId] ?? rollThreeDice()),
    ] as [number, number, number];
  } else {
    if (options?.rollsByUser?.[hostId]) {
      rollsByUser[hostId] = [...options.rollsByUser[hostId]] as [number, number, number];
    }
    if (options?.rollsByUser?.[guestId]) {
      rollsByUser[guestId] = [...options.rollsByUser[guestId]] as [number, number, number];
    }
  }

  const hostRolled = Boolean(rollsByUser[hostId]);
  const guestRolled = Boolean(rollsByUser[guestId]);
  const bothRolled = hostRolled && guestRolled;

  return {
    state: {
      phase: bothRolled ? 'BIDDING' : 'ROLLING',
      hostId,
      guestId,
      rolledByUser: {
        [hostId]: hostRolled,
        [guestId]: guestRolled,
      },
      currentTurnUserId: bothRolled ? hostId : null,
      currentBid: null,
      bidHistory: [],
      challengedBy: null,
      revealedRollsByUser: null,
      matchingCount: null,
      winnerId: null,
      updatedAt: nowIso,
    },
    privateDice: {
      rollsByUser,
    },
  };
}

export function applyDiceRoll(
  current: DicePublicState,
  privateDice: DicePrivateState,
  input: {
    actorId: string;
    nowMs?: number;
    forcedRoll?: [number, number, number];
  }
): {
  state: DicePublicState;
  privateDice: DicePrivateState;
  bothRolled: boolean;
} {
  if (input.actorId !== current.hostId && input.actorId !== current.guestId) {
    throw new ForbiddenError('Not a participant in this game', 'FORBIDDEN');
  }
  if (current.phase !== 'ROLLING') {
    throw new ConflictError('Dice have already been rolled', 'ALREADY_ROLLED');
  }
  if (
    current.rolledByUser?.[input.actorId] ||
    privateDice.rollsByUser?.[input.actorId]
  ) {
    throw new ConflictError('You have already rolled your dice', 'ALREADY_ROLLED');
  }

  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
  const next = clone(current);
  const nextPrivate = clone(privateDice);
  nextPrivate.rollsByUser = nextPrivate.rollsByUser ?? {};
  nextPrivate.rollsByUser[input.actorId] = [
    ...(input.forcedRoll ?? rollThreeDice()),
  ] as [number, number, number];

  next.rolledByUser = {
    ...(next.rolledByUser ?? {}),
    [input.actorId]: true,
  };
  const bothRolled = Boolean(
    next.rolledByUser[next.hostId] && next.rolledByUser[next.guestId]
  );
  if (bothRolled) {
    next.phase = 'BIDDING';
    next.currentTurnUserId = next.hostId;
  }
  next.updatedAt = nowIso;

  return { state: next, privateDice: nextPrivate, bothRolled };
}

export function applyDiceRaiseBid(
  current: DicePublicState,
  input: { actorId: string; count: number; face: number; nowMs?: number }
): { state: DicePublicState } {
  if (input.actorId !== current.hostId && input.actorId !== current.guestId) {
    throw new ForbiddenError('Not a participant in this game', 'FORBIDDEN');
  }
  if (current.phase === 'ROLLING') {
    throw new ConflictError('Both players must roll before bidding', 'ROLL_REQUIRED');
  }
  if (current.phase !== 'BIDDING') {
    throw new ConflictError("Liar's Dice round is already closed", 'GAME_FINISHED');
  }
  if (current.currentTurnUserId !== input.actorId) {
    throw new ConflictError('It is not your turn to bid', 'NOT_YOUR_TURN');
  }
  validateDiceBid(input.count, input.face);
  if (
    current.currentBid &&
    !isStrictlyHigherBid(
      { count: input.count, face: input.face },
      { count: current.currentBid.count, face: current.currentBid.face }
    )
  ) {
    throw new BadRequestError(
      'New bid must raise either the count or the face at the same count',
      'BID_NOT_HIGHER'
    );
  }

  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
  const bid: DiceBid = {
    userId: input.actorId,
    count: input.count,
    face: input.face,
    placedAt: nowIso,
  };
  const next = clone(current);
  next.currentBid = bid;
  next.bidHistory.push(bid);
  next.currentTurnUserId =
    input.actorId === next.hostId ? next.guestId : next.hostId;
  next.updatedAt = nowIso;
  return { state: next };
}

export function applyDiceChallenge(
  current: DicePublicState,
  privateDice: DicePrivateState,
  input: { actorId: string; nowMs?: number }
): {
  state: DicePublicState;
  matchingCount: number;
  winnerId: string;
  bidderWon: boolean;
} {
  if (input.actorId !== current.hostId && input.actorId !== current.guestId) {
    throw new ForbiddenError('Not a participant in this game', 'FORBIDDEN');
  }
  if (current.phase !== 'BIDDING') {
    throw new ConflictError(
      "Liar's Dice round has already been challenged",
      'GAME_FINISHED'
    );
  }
  if (!current.currentBid) {
    throw new ConflictError(
      'Cannot challenge before a bid has been placed',
      'NO_BID_TO_CHALLENGE'
    );
  }
  if (current.currentTurnUserId !== input.actorId) {
    throw new ConflictError(
      'Only the next player can challenge the current bid',
      'NOT_YOUR_TURN'
    );
  }

  const hostDice = privateDice.rollsByUser[current.hostId] ?? [1, 1, 1];
  const guestDice = privateDice.rollsByUser[current.guestId] ?? [1, 1, 1];
  const allDice = [...hostDice, ...guestDice];
  const matchingCount = allDice.filter(
    (d) => d === current.currentBid!.face
  ).length;
  const bidderWon = matchingCount >= current.currentBid.count;
  const winnerId = bidderWon ? current.currentBid.userId : input.actorId;
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();

  const next = clone(current);
  next.phase = 'CUPS_REVEALED';
  next.challengedBy = input.actorId;
  next.currentTurnUserId = null;
  next.revealedRollsByUser = {
    [current.hostId]: [...hostDice] as [number, number, number],
    [current.guestId]: [...guestDice] as [number, number, number],
  };
  next.matchingCount = matchingCount;
  next.winnerId = winnerId;
  next.updatedAt = nowIso;

  return { state: next, matchingCount, winnerId, bidderWon };
}
