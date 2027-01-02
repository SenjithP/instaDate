import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} from '../../../utils/errors.js';

export const TREASURE_GRID_SIZE = 4;
export const TREASURE_CUPS_COUNT = 3;

export type TreasurePhase = 'HIDING' | 'SEARCHING' | 'FINISHED' | 'ABANDONED' | 'EXPIRED';
export type TreasureEndReason = 'FOUND_ALL_CUPS' | 'ABANDONED' | 'EXPIRED' | null;

export interface TreasureCoord {
  row: number;
  col: number;
}

export interface TreasureSearchRecord {
  row: number;
  col: number;
  hit: boolean;
  searchedAt: string;
}

export interface TreasurePublicState {
  phase: TreasurePhase;
  gridSize: number;
  cupsRequired: number;
  hostId: string;
  guestId: string;
  lockedByUser: Record<string, boolean>;
  currentTurnUserId: string | null;
  searchesByUser: Record<string, TreasureSearchRecord[]>;
  cupsFoundByUser: Record<string, number>;
  winnerId: string | null;
  endReason: TreasureEndReason;
  lastNotifiedTurnKey: string | null;
  updatedAt: string;
}

export interface TreasurePrivateState {
  cupsByUser: Record<string, TreasureCoord[]>;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function coordKey(c: TreasureCoord): string {
  return `${c.row},${c.col}`;
}

export function validateTreasureCoord(coord: TreasureCoord, label = 'cell'): TreasureCoord {
  if (
    !coord ||
    !Number.isInteger(coord.row) ||
    !Number.isInteger(coord.col) ||
    coord.row < 0 ||
    coord.row >= TREASURE_GRID_SIZE ||
    coord.col < 0 ||
    coord.col >= TREASURE_GRID_SIZE
  ) {
    throw new BadRequestError(
      `Invalid ${label}: row and col must be integers between 0 and ${TREASURE_GRID_SIZE - 1}`,
      'INVALID_CELL'
    );
  }
  return { row: coord.row, col: coord.col };
}

export function validateCupPlacements(cups: TreasureCoord[]): TreasureCoord[] {
  if (!Array.isArray(cups) || cups.length !== TREASURE_CUPS_COUNT) {
    throw new BadRequestError(
      `Exactly ${TREASURE_CUPS_COUNT} coffee cups must be placed`,
      'INVALID_CUP_COUNT'
    );
  }
  const seen = new Set<string>();
  const cleaned: TreasureCoord[] = [];
  for (let i = 0; i < cups.length; i++) {
    const c = validateTreasureCoord(cups[i]!, `cups[${i}]`);
    const key = coordKey(c);
    if (seen.has(key)) {
      throw new BadRequestError(
        'Each coffee cup must be placed in a different cell',
        'DUPLICATE_CUP_CELL'
      );
    }
    seen.add(key);
    cleaned.push(c);
  }
  return cleaned;
}

export function createInitialTreasureState(
  hostId: string,
  guestId: string,
  nowMs = Date.now()
): { state: TreasurePublicState; privateTreasure: TreasurePrivateState } {
  if (!hostId || !guestId || hostId === guestId) {
    throw new BadRequestError(
      'Hidden Treasure Grid requires two distinct players',
      'INVALID_PLAYERS'
    );
  }
  return {
    state: {
      phase: 'HIDING',
      gridSize: TREASURE_GRID_SIZE,
      cupsRequired: TREASURE_CUPS_COUNT,
      hostId,
      guestId,
      lockedByUser: { [hostId]: false, [guestId]: false },
      currentTurnUserId: null,
      searchesByUser: { [hostId]: [], [guestId]: [] },
      cupsFoundByUser: { [hostId]: 0, [guestId]: 0 },
      winnerId: null,
      endReason: null,
      lastNotifiedTurnKey: null,
      updatedAt: new Date(nowMs).toISOString(),
    },
    privateTreasure: {
      cupsByUser: {},
    },
  };
}

export function buildTreasurePrivateByUser(
  privateTreasure: TreasurePrivateState,
  hostId: string,
  guestId: string
): Record<string, Record<string, unknown>> {
  return {
    [hostId]: { myCups: privateTreasure.cupsByUser[hostId] ?? [] },
    ...(guestId !== hostId
      ? { [guestId]: { myCups: privateTreasure.cupsByUser[guestId] ?? [] } }
      : {}),
  };
}

export function lockTreasureGrid(
  current: TreasurePublicState,
  privateTreasure: TreasurePrivateState,
  input: { actorId: string; cups: TreasureCoord[]; nowMs?: number }
): {
  state: TreasurePublicState;
  privateTreasure: TreasurePrivateState;
  startedSearching: boolean;
  notifyUserId: string | null;
} {
  if (input.actorId !== current.hostId && input.actorId !== current.guestId) {
    throw new ForbiddenError('Not a participant in this game', 'FORBIDDEN');
  }
  if (current.phase !== 'HIDING') {
    throw new ConflictError('Grid locking is closed; game has already started or ended', 'GRID_ALREADY_LOCKED');
  }
  if (current.lockedByUser[input.actorId]) {
    throw new ConflictError('Your grid is already locked and cannot be changed', 'GRID_ALREADY_LOCKED');
  }
  const cleanedCups = validateCupPlacements(input.cups);
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();

  const nextState = clone(current);
  const nextPrivate = clone(privateTreasure);
  nextPrivate.cupsByUser[input.actorId] = cleanedCups;
  nextState.lockedByUser[input.actorId] = true;
  nextState.updatedAt = nowIso;

  const bothLocked = Boolean(
    nextState.lockedByUser[nextState.hostId] &&
      nextState.lockedByUser[nextState.guestId]
  );
  let notifyUserId: string | null = null;
  if (bothLocked) {
    nextState.phase = 'SEARCHING';
    nextState.currentTurnUserId = nextState.hostId;
    nextState.lastNotifiedTurnKey = `start-${nextState.hostId}`;
    notifyUserId = nextState.hostId;
  }
  return {
    state: nextState,
    privateTreasure: nextPrivate,
    startedSearching: bothLocked,
    notifyUserId,
  };
}

export function applyTreasureSearch(
  current: TreasurePublicState,
  privateTreasure: TreasurePrivateState,
  input: { actorId: string; row: number; col: number; nowMs?: number }
): {
  state: TreasurePublicState;
  hit: boolean;
  ended: boolean;
  notifyUserId: string | null;
} {
  if (input.actorId !== current.hostId && input.actorId !== current.guestId) {
    throw new ForbiddenError('Not a participant in this game', 'FORBIDDEN');
  }
  if (current.phase !== 'SEARCHING') {
    throw new ConflictError(
      current.phase === 'HIDING'
        ? 'Both players must lock their grids before searching'
        : 'Game has already ended',
      current.phase === 'HIDING' ? 'GRIDS_NOT_LOCKED' : 'GAME_FINISHED'
    );
  }
  if (current.currentTurnUserId !== input.actorId) {
    throw new ConflictError('It is not your turn to search', 'NOT_YOUR_TURN');
  }
  const cell = validateTreasureCoord({ row: input.row, col: input.col }, 'searchCell');
  const mySearches = current.searchesByUser[input.actorId] ?? [];
  if (mySearches.some((s) => s.row === cell.row && s.col === cell.col)) {
    throw new ConflictError(
      'You have already searched this square — choose an untried cell',
      'CELL_ALREADY_SEARCHED'
    );
  }

  const opponentId = input.actorId === current.hostId ? current.guestId : current.hostId;
  const opponentCups = privateTreasure.cupsByUser[opponentId] ?? [];
  const hit = opponentCups.some((c) => c.row === cell.row && c.col === cell.col);
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();

  const nextState = clone(current);
  const updatedSearches = [
    ...(nextState.searchesByUser[input.actorId] ?? []),
    { row: cell.row, col: cell.col, hit, searchedAt: nowIso },
  ];
  nextState.searchesByUser[input.actorId] = updatedSearches;
  if (hit) {
    nextState.cupsFoundByUser[input.actorId] =
      (nextState.cupsFoundByUser[input.actorId] ?? 0) + 1;
  }
  nextState.updatedAt = nowIso;

  const found = nextState.cupsFoundByUser[input.actorId] ?? 0;
  if (found >= TREASURE_CUPS_COUNT) {
    nextState.phase = 'FINISHED';
    nextState.winnerId = input.actorId;
    nextState.endReason = 'FOUND_ALL_CUPS';
    nextState.currentTurnUserId = null;
    nextState.lastNotifiedTurnKey = null;
    return { state: nextState, hit, ended: true, notifyUserId: null };
  }

  nextState.currentTurnUserId = opponentId;
  nextState.lastNotifiedTurnKey = `turn-${updatedSearches.length}-${opponentId}`;
  return { state: nextState, hit, ended: false, notifyUserId: opponentId };
}
