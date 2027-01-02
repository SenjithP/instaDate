import { randomUUID } from 'node:crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} from '../../../utils/errors.js';

export const TOWER_PLATFORM_MIN_X = 0;
export const TOWER_PLATFORM_MAX_X = 1;
export const TOWER_INITIAL_BLOCK_WIDTH = 0.56;
export const TOWER_BASE_SPEED_PER_TICK = 0.018;
export const TOWER_SPEED_INCREMENT_PER_LEVEL = 0.0012;
export const TOWER_MAX_SPEED_PER_TICK = 0.042;
export const TOWER_REFERENCE_TICK_MS = 60;
export const TOWER_PERFECT_SNAP_TOLERANCE = 0.012;
export const TOWER_MIN_VISIBLE_BLOCKS = 12;

export type TowerPhase = 'WAITING' | 'PLAYING' | 'PAUSED' | 'FINISHED';
export type TowerEndReason = 'MISS' | 'ABANDONED' | null;

export interface TowerBlock {
  id: string;
  index: number;
  x: number;
  width: number;
  placedBy: string;
  droppedAt: string;
  perfect: boolean;
}

export interface TowerOverhang {
  id: string;
  x: number;
  width: number;
  side: 'LEFT' | 'RIGHT';
  droppedAt: string;
}

export interface TowerMovingBlock {
  id: string;
  index: number;
  x: number;
  width: number;
  direction: 1 | -1;
  speed: number;
}

export interface TowerState {
  phase: TowerPhase;
  hostId: string;
  guestId: string;
  activePlayerId: string;
  startingPlayerId: string;
  height: number;
  turnVersion: number;
  previousBest: number;
  isNewRecord: boolean;
  platformWidth: number;
  blocks: TowerBlock[];
  movingBlock: TowerMovingBlock;
  lastOverhang: TowerOverhang | null;
  lastDropResult: 'PERFECT' | 'PARTIAL' | 'MISS' | null;
  lastActionId: string | null;
  lastTickAt: string;
  endReason: TowerEndReason;
  prePausePhase: 'PLAYING' | null;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function computeTowerSpeed(height: number): number {
  const raw = TOWER_BASE_SPEED_PER_TICK + Math.max(0, height) * TOWER_SPEED_INCREMENT_PER_LEVEL;
  return round6(Math.min(TOWER_MAX_SPEED_PER_TICK, raw));
}

function createMovingBlock(index: number, width: number, height: number): TowerMovingBlock {
  const safeWidth = round6(clamp(width, 0.0001, TOWER_PLATFORM_MAX_X));
  const startFromLeft = index % 2 === 1;
  const maxX = Math.max(TOWER_PLATFORM_MIN_X, round6(TOWER_PLATFORM_MAX_X - safeWidth));
  return {
    id: `blk-${index}-${randomUUID().slice(0, 8)}`,
    index,
    x: startFromLeft ? TOWER_PLATFORM_MIN_X : maxX,
    width: safeWidth,
    direction: startFromLeft ? 1 : -1,
    speed: computeTowerSpeed(height),
  };
}

export function createInitialTowerState(
  hostId: string,
  guestId: string,
  options?: { previousBest?: number; startingPlayerId?: string; nowIso?: string }
): TowerState {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const baseWidth = TOWER_INITIAL_BLOCK_WIDTH;
  const baseX = round6((TOWER_PLATFORM_MAX_X - baseWidth) / 2);
  const startingPlayerId = options?.startingPlayerId ?? hostId;
  const previousBest = Math.max(0, Math.floor(options?.previousBest ?? 0));

  return {
    phase: 'PLAYING',
    hostId,
    guestId,
    activePlayerId: startingPlayerId,
    startingPlayerId,
    height: 0,
    turnVersion: 0,
    previousBest,
    isNewRecord: false,
    platformWidth: TOWER_PLATFORM_MAX_X,
    blocks: [
      {
        id: 'blk-0-base',
        index: 0,
        x: baseX,
        width: baseWidth,
        placedBy: 'SYSTEM',
        droppedAt: nowIso,
        perfect: true,
      },
    ],
    movingBlock: createMovingBlock(1, baseWidth, 0),
    lastOverhang: null,
    lastDropResult: null,
    lastActionId: null,
    lastTickAt: nowIso,
    endReason: null,
    prePausePhase: null,
  };
}

export function cloneTowerState(state: TowerState): TowerState {
  return {
    ...state,
    blocks: state.blocks.map((b) => ({ ...b })),
    movingBlock: { ...state.movingBlock },
    lastOverhang: state.lastOverhang ? { ...state.lastOverhang } : null,
  };
}

export function stepTowerMovement(
  current: TowerState,
  options: { stepMs: number; nowMs?: number }
): { state: TowerState; moved: boolean } {
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (current.phase !== 'PLAYING') {
    return { state: current, moved: false };
  }

  const next = cloneTowerState(current);
  const clampedStepMs = clamp(options.stepMs, 0, 240);
  const dt = clampedStepMs / TOWER_REFERENCE_TICK_MS;
  if (dt <= 0) {
    next.lastTickAt = nowIso;
    return { state: next, moved: false };
  }

  const mb = next.movingBlock;
  const maxX = Math.max(TOWER_PLATFORM_MIN_X, round6(TOWER_PLATFORM_MAX_X - mb.width));
  if (maxX <= TOWER_PLATFORM_MIN_X) {
    mb.x = TOWER_PLATFORM_MIN_X;
    next.lastTickAt = nowIso;
    return { state: next, moved: false };
  }

  let candidateX = mb.x + mb.direction * mb.speed * dt;
  let direction = mb.direction;

  if (candidateX >= maxX) {
    const overshoot = candidateX - maxX;
    candidateX = maxX - Math.min(overshoot, maxX);
    direction = -1;
  } else if (candidateX <= TOWER_PLATFORM_MIN_X) {
    const undershoot = TOWER_PLATFORM_MIN_X - candidateX;
    candidateX = Math.min(undershoot, maxX);
    direction = 1;
  }

  mb.x = round6(clamp(candidateX, TOWER_PLATFORM_MIN_X, maxX));
  mb.direction = direction;
  next.lastTickAt = nowIso;

  return { state: next, moved: mb.x !== current.movingBlock.x || mb.direction !== current.movingBlock.direction };
}

export interface ResolveTowerDropResult {
  state: TowerState;
  missed: boolean;
  perfect: boolean;
  overlapWidth: number;
  placedBlock: TowerBlock | null;
  overhang: TowerOverhang | null;
  matchEnded: boolean;
  isNewRecord: boolean;
}

export function resolveTowerDrop(
  current: TowerState,
  input: {
    actorId: string;
    actionId: string;
    blockId: string;
    expectedTurnVersion: number;
    nowMs?: number | undefined;
  }
): ResolveTowerDropResult {
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();

  if (current.phase !== 'PLAYING') {
    throw new ConflictError(
      'Tower is not currently in active play',
      'TOWER_NOT_PLAYING'
    );
  }
  if (input.actorId !== current.activePlayerId) {
    throw new ForbiddenError(
      'It is not your turn to drop a block',
      'NOT_YOUR_TURN'
    );
  }
  if (
    typeof input.expectedTurnVersion !== 'number' ||
    !Number.isInteger(input.expectedTurnVersion) ||
    input.expectedTurnVersion !== current.turnVersion
  ) {
    throw new ConflictError(
      'Stale tower turn version; refresh state',
      'STALE_STATE'
    );
  }
  if (!input.blockId || input.blockId !== current.movingBlock.id) {
    throw new BadRequestError(
      'Block ID does not match the current moving block',
      'INVALID_BLOCK_ID'
    );
  }

  const next = cloneTowerState(current);
  const top = next.blocks[next.blocks.length - 1];
  if (!top) {
    throw new ConflictError('Tower base platform is missing', 'TOWER_INVALID_STATE');
  }

  const moving = next.movingBlock;
  const movingRight = moving.x + moving.width;
  const topRight = top.x + top.width;
  const diffX = moving.x - top.x;

  // Exact overlap calculation (handles partial overlap, edge-only contact, complete miss)
  const overlapLeft = Math.max(moving.x, top.x);
  const overlapRight = Math.min(movingRight, topRight);
  const overlapWidth = round6(overlapRight - overlapLeft);

  // Edge-only contact (overlapWidth === 0) or complete miss (< 0) ends the run
  if (overlapWidth <= 0) {
    const overhangSide: 'LEFT' | 'RIGHT' = moving.x < top.x ? 'LEFT' : 'RIGHT';
    const overhang: TowerOverhang = {
      id: `ovh-${moving.index}-${randomUUID().slice(0, 6)}`,
      x: moving.x,
      width: moving.width,
      side: overhangSide,
      droppedAt: nowIso,
    };

    next.phase = 'FINISHED';
    next.endReason = 'MISS';
    next.lastOverhang = overhang;
    next.lastDropResult = 'MISS';
    next.lastActionId = input.actionId;
    next.lastTickAt = nowIso;
    next.isNewRecord = next.height > next.previousBest;

    return {
      state: next,
      missed: true,
      perfect: false,
      overlapWidth: 0,
      placedBlock: null,
      overhang,
      matchEnded: true,
      isNewRecord: next.isNewRecord,
    };
  }

  // Perfect alignment snap (only when overlapping, capped relative to block width)
  const snapTolerance = Math.min(TOWER_PERFECT_SNAP_TOLERANCE, top.width * 0.2);
  const isPerfect = Math.abs(diffX) <= snapTolerance;
  if (isPerfect) {
    const placed: TowerBlock = {
      id: moving.id,
      index: moving.index,
      x: top.x,
      width: top.width,
      placedBy: input.actorId,
      droppedAt: nowIso,
      perfect: true,
    };
    const nextHeight = next.height + 1;
    const nextPlayerId =
      input.actorId === next.hostId ? next.guestId : next.hostId;

    next.blocks.push(placed);
    next.height = nextHeight;
    next.turnVersion += 1;
    next.activePlayerId = nextPlayerId || next.hostId;
    next.movingBlock = createMovingBlock(moving.index + 1, placed.width, nextHeight);
    next.lastOverhang = null;
    next.lastDropResult = 'PERFECT';
    next.lastActionId = input.actionId;
    next.lastTickAt = nowIso;
    next.isNewRecord = nextHeight > next.previousBest;

    return {
      state: next,
      missed: false,
      perfect: true,
      overlapWidth: placed.width,
      placedBlock: placed,
      overhang: null,
      matchEnded: false,
      isNewRecord: next.isNewRecord,
    };
  }

  // Partial overlap: keep overlapping portion, drop unsupported overhang
  const overhangSide: 'LEFT' | 'RIGHT' = diffX < 0 ? 'LEFT' : 'RIGHT';
  const overhangX = overhangSide === 'LEFT' ? moving.x : overlapRight;
  const overhangWidth = round6(moving.width - overlapWidth);
  const overhang: TowerOverhang | null =
    overhangWidth > 0
      ? {
          id: `ovh-${moving.index}-${randomUUID().slice(0, 6)}`,
          x: round6(overhangX),
          width: overhangWidth,
          side: overhangSide,
          droppedAt: nowIso,
        }
      : null;

  const placed: TowerBlock = {
    id: moving.id,
    index: moving.index,
    x: round6(overlapLeft),
    width: overlapWidth,
    placedBy: input.actorId,
    droppedAt: nowIso,
    perfect: false,
  };
  const nextHeight = next.height + 1;
  const nextPlayerId =
    input.actorId === next.hostId ? next.guestId : next.hostId;

  next.blocks.push(placed);
  next.height = nextHeight;
  next.turnVersion += 1;
  next.activePlayerId = nextPlayerId || next.hostId;
  next.movingBlock = createMovingBlock(moving.index + 1, placed.width, nextHeight);
  next.lastOverhang = overhang;
  next.lastDropResult = 'PARTIAL';
  next.lastActionId = input.actionId;
  next.lastTickAt = nowIso;
  next.isNewRecord = nextHeight > next.previousBest;

  return {
    state: next,
    missed: false,
    perfect: false,
    overlapWidth,
    placedBlock: placed,
    overhang,
    matchEnded: false,
    isNewRecord: next.isNewRecord,
  };
}
