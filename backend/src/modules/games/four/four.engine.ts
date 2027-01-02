import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} from '../../../utils/errors.js';

export const FOUR_COLS = 7;
export const FOUR_ROWS = 6;

export type FourPower = 'REMOVE_PIECE' | 'BLOCK_COLUMN';
export type FourPhase = 'PLAYING' | 'FINISHED';
export type FourColor = 'RED' | 'YELLOW';
export type FourDrawReason = 'SIMULTANEOUS_WIN' | 'BOARD_FULL' | null;

export interface FourCellCoord {
  row: number;
  col: number;
}

export interface FourBlockedColumn {
  column: number;
  blockedBy: string;
  forUserId: string;
}

export interface FourState {
  phase: FourPhase;
  hostId: string;
  guestId: string;
  board: Array<Array<string | null>>; // [row][col], row 0 = top, row 5 = bottom
  colors: Record<string, FourColor>;
  currentTurnUserId: string;
  powers: Record<string, FourPower>;
  powerUsed: Record<string, boolean>;
  blockedColumn: FourBlockedColumn | null;
  moveCount: number;
  lastMove: {
    userId: string;
    type: 'DROP_PIECE' | 'REMOVE_PIECE' | 'BLOCK_COLUMN';
    column: number;
    row?: number;
  } | null;
  winningCells: FourCellCoord[];
  winnerId: string | null;
  drawReason: FourDrawReason;
  updatedAt: string;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createEmptyFourBoard(): Array<Array<string | null>> {
  return Array.from({ length: FOUR_ROWS }, () =>
    Array.from({ length: FOUR_COLS }, () => null)
  );
}

export function createInitialFourState(
  hostId: string,
  guestId: string,
  powers: Record<string, FourPower>,
  nowMs = Date.now()
): FourState {
  if (!hostId || !guestId || hostId === guestId) {
    throw new BadRequestError(
      'Four in a Row requires two distinct players',
      'INVALID_PLAYERS'
    );
  }
  const hostPower = powers[hostId];
  const guestPower = powers[guestId];
  if (!hostPower || !guestPower) {
    throw new BadRequestError(
      'Both players must select a power before starting',
      'POWER_REQUIRED'
    );
  }
  return {
    phase: 'PLAYING',
    hostId,
    guestId,
    board: createEmptyFourBoard(),
    colors: { [hostId]: 'RED', [guestId]: 'YELLOW' },
    currentTurnUserId: hostId,
    powers: { [hostId]: hostPower, [guestId]: guestPower },
    powerUsed: { [hostId]: false, [guestId]: false },
    blockedColumn: null,
    moveCount: 0,
    lastMove: null,
    winningCells: [],
    winnerId: null,
    drawReason: null,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

function getOpponentId(state: FourState, actorId: string): string {
  return actorId === state.hostId ? state.guestId : state.hostId;
}

function assertValidColumn(column: number): void {
  if (!Number.isInteger(column) || column < 0 || column >= FOUR_COLS) {
    throw new BadRequestError(
      `Column must be an integer between 0 and ${FOUR_COLS - 1}`,
      'INVALID_COLUMN'
    );
  }
}

function assertValidRow(row: number): void {
  if (!Number.isInteger(row) || row < 0 || row >= FOUR_ROWS) {
    throw new BadRequestError(
      `Row must be an integer between 0 and ${FOUR_ROWS - 1}`,
      'INVALID_ROW'
    );
  }
}

function assertCanAct(state: FourState, actorId: string): void {
  if (actorId !== state.hostId && actorId !== state.guestId) {
    throw new ForbiddenError('Not a participant in this game', 'FORBIDDEN');
  }
  if (state.phase !== 'PLAYING') {
    throw new ConflictError('Four in a Row match has already finished', 'GAME_FINISHED');
  }
  if (state.currentTurnUserId !== actorId) {
    throw new ConflictError('It is not your turn', 'NOT_YOUR_TURN');
  }
}

function applyColumnGravity(board: Array<Array<string | null>>, col: number): void {
  const pieces: string[] = [];
  for (let r = FOUR_ROWS - 1; r >= 0; r--) {
    const val = board[r]?.[col];
    if (val) pieces.push(val);
  }
  for (let r = FOUR_ROWS - 1; r >= 0; r--) {
    const row = board[r]!;
    row[col] = pieces[FOUR_ROWS - 1 - r] ?? null;
  }
}

export function findWinningCellsForUser(
  board: Array<Array<string | null>>,
  userId: string
): FourCellCoord[] {
  const dirs = [
    [0, 1], // horizontal
    [1, 0], // vertical
    [1, 1], // diag down-right
    [1, -1], // diag down-left
  ] as const;

  const matched = new Map<string, FourCellCoord>();
  for (let r = 0; r < FOUR_ROWS; r++) {
    for (let c = 0; c < FOUR_COLS; c++) {
      if (board[r]?.[c] !== userId) continue;
      for (const [dr, dc] of dirs) {
        const line: FourCellCoord[] = [{ row: r, col: c }];
        for (let step = 1; step < 4; step++) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (
            nr < 0 ||
            nr >= FOUR_ROWS ||
            nc < 0 ||
            nc >= FOUR_COLS ||
            board[nr]?.[nc] !== userId
          ) {
            break;
          }
          line.push({ row: nr, col: nc });
        }
        if (line.length === 4) {
          for (const cell of line) {
            matched.set(`${cell.row},${cell.col}`, cell);
          }
        }
      }
    }
  }
  return Array.from(matched.values());
}

function isBoardFull(board: Array<Array<string | null>>): boolean {
  for (let c = 0; c < FOUR_COLS; c++) {
    if (board[0]?.[c] === null) return false;
  }
  return true;
}

function evaluateBoardOutcome(state: FourState): void {
  const hostWin = findWinningCellsForUser(state.board, state.hostId);
  const guestWin = findWinningCellsForUser(state.board, state.guestId);
  if (hostWin.length > 0 && guestWin.length > 0) {
    state.phase = 'FINISHED';
    state.winnerId = null;
    state.drawReason = 'SIMULTANEOUS_WIN';
    state.winningCells = [...hostWin, ...guestWin];
    return;
  }
  if (hostWin.length > 0) {
    state.phase = 'FINISHED';
    state.winnerId = state.hostId;
    state.drawReason = null;
    state.winningCells = hostWin;
    return;
  }
  if (guestWin.length > 0) {
    state.phase = 'FINISHED';
    state.winnerId = state.guestId;
    state.drawReason = null;
    state.winningCells = guestWin;
    return;
  }
  if (isBoardFull(state.board)) {
    state.phase = 'FINISHED';
    state.winnerId = null;
    state.drawReason = 'BOARD_FULL';
    state.winningCells = [];
  }
}

export function applyFourDrop(
  current: FourState,
  input: { actorId: string; column: number; nowMs?: number }
): { state: FourState; landedRow: number; ended: boolean } {
  assertCanAct(current, input.actorId);
  assertValidColumn(input.column);
  if (
    current.blockedColumn &&
    current.blockedColumn.forUserId === input.actorId &&
    current.blockedColumn.column === input.column
  ) {
    throw new ConflictError(
      'This column is blocked for your turn',
      'COLUMN_BLOCKED'
    );
  }

  let landedRow = -1;
  for (let r = FOUR_ROWS - 1; r >= 0; r--) {
    if (current.board[r]?.[input.column] === null) {
      landedRow = r;
      break;
    }
  }
  if (landedRow < 0) {
    throw new ConflictError('Selected column is full', 'COLUMN_FULL');
  }

  const next = clone(current);
  next.board[landedRow]![input.column] = input.actorId;
  next.moveCount += 1;
  next.lastMove = {
    userId: input.actorId,
    type: 'DROP_PIECE',
    column: input.column,
    row: landedRow,
  };
  // Any opponent block expires after this single opposing turn
  if (next.blockedColumn?.forUserId === input.actorId) {
    next.blockedColumn = null;
  }
  evaluateBoardOutcome(next);
  if (next.phase === 'PLAYING') {
    next.currentTurnUserId = getOpponentId(next, input.actorId);
  }
  next.updatedAt = new Date(input.nowMs ?? Date.now()).toISOString();
  return { state: next, landedRow, ended: next.phase === 'FINISHED' };
}

export function applyFourRemovePiece(
  current: FourState,
  input: { actorId: string; column: number; row: number; nowMs?: number }
): { state: FourState; ended: boolean } {
  assertCanAct(current, input.actorId);
  assertValidColumn(input.column);
  assertValidRow(input.row);
  if (current.powers[input.actorId] !== 'REMOVE_PIECE') {
    throw new ForbiddenError(
      'You did not select the Remove Piece power for this match',
      'POWER_NOT_SELECTED'
    );
  }
  if (current.powerUsed[input.actorId]) {
    throw new ConflictError(
      'Your power can only be used once per match',
      'POWER_ALREADY_USED'
    );
  }
  const opponentId = getOpponentId(current, input.actorId);
  if (current.board[input.row]?.[input.column] !== opponentId) {
    throw new BadRequestError(
      'Select an opponent piece to remove',
      'INVALID_TARGET'
    );
  }

  const next = clone(current);
  next.board[input.row]![input.column] = null;
  applyColumnGravity(next.board, input.column);
  next.powerUsed[input.actorId] = true;
  next.moveCount += 1;
  next.lastMove = {
    userId: input.actorId,
    type: 'REMOVE_PIECE',
    column: input.column,
    row: input.row,
  };
  if (next.blockedColumn?.forUserId === input.actorId) {
    next.blockedColumn = null;
  }
  evaluateBoardOutcome(next);
  if (next.phase === 'PLAYING') {
    next.currentTurnUserId = opponentId;
  }
  next.updatedAt = new Date(input.nowMs ?? Date.now()).toISOString();
  return { state: next, ended: next.phase === 'FINISHED' };
}

export function applyFourBlockColumn(
  current: FourState,
  input: { actorId: string; column: number; nowMs?: number }
): { state: FourState; ended: boolean } {
  assertCanAct(current, input.actorId);
  assertValidColumn(input.column);
  if (current.powers[input.actorId] !== 'BLOCK_COLUMN') {
    throw new ForbiddenError(
      'You did not select the Block Column power for this match',
      'POWER_NOT_SELECTED'
    );
  }
  if (current.powerUsed[input.actorId]) {
    throw new ConflictError(
      'Your power can only be used once per match',
      'POWER_ALREADY_USED'
    );
  }
  if (current.board[0]?.[input.column] !== null) {
    throw new ConflictError(
      'Cannot block a full column',
      'COLUMN_FULL'
    );
  }
  if (current.blockedColumn?.column === input.column) {
    throw new ConflictError(
      'This column is already blocked',
      'COLUMN_ALREADY_BLOCKED'
    );
  }

  const opponentId = getOpponentId(current, input.actorId);
  // Prevent deadlock: ensure opponent still has at least one legal move after blocking input.column
  let otherOpenCols = 0;
  for (let c = 0; c < FOUR_COLS; c++) {
    if (c !== input.column && current.board[0]?.[c] === null) {
      otherOpenCols += 1;
    }
  }
  const opponentHasUnusedPower = !current.powerUsed[opponentId];
  const opponentPower = current.powers[opponentId];
  const actorHasPieceOnBoard = current.board.some((row) =>
    row.some((cell) => cell === input.actorId)
  );
  const opponentCanUsePower =
    opponentHasUnusedPower &&
    ((opponentPower === 'REMOVE_PIECE' && actorHasPieceOnBoard) ||
      (opponentPower === 'BLOCK_COLUMN' && otherOpenCols > 0));
  if (otherOpenCols === 0 && !opponentCanUsePower) {
    throw new ConflictError(
      'Cannot block the last available column; opponent would have no legal move',
      'DEADLOCK_PREVENTED'
    );
  }

  const next = clone(current);
  next.powerUsed[input.actorId] = true;
  next.blockedColumn = {
    column: input.column,
    blockedBy: input.actorId,
    forUserId: opponentId,
  };
  next.moveCount += 1;
  next.lastMove = {
    userId: input.actorId,
    type: 'BLOCK_COLUMN',
    column: input.column,
  };
  next.currentTurnUserId = opponentId;
  next.updatedAt = new Date(input.nowMs ?? Date.now()).toISOString();
  return { state: next, ended: false };
}
