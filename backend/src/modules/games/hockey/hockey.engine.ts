import { BadRequestError } from '../../../utils/errors.js';

export const HOCKEY_TARGET_GOALS = 5;
export const HOCKEY_PADDLE_RADIUS = 0.065;
export const HOCKEY_PUCK_RADIUS = 0.04;
export const HOCKEY_GOAL_MIN_X = 0.34;
export const HOCKEY_GOAL_MAX_X = 0.66;
export const HOCKEY_FRICTION = 0.993;
export const HOCKEY_MAX_SPEED = 0.095;
export const HOCKEY_MIN_ACTIVE_SPEED = 0.01;
export const HOCKEY_STALL_TICK_LIMIT = 12;

const SERVE_ANGLES = [
  { vxFactor: 0.14, vyFactor: 1.0 },
  { vxFactor: -0.22, vyFactor: 0.97 },
  { vxFactor: 0.08, vyFactor: 1.0 },
  { vxFactor: -0.1, vyFactor: 0.99 },
  { vxFactor: 0.34, vyFactor: 0.94 },
  { vxFactor: -0.32, vyFactor: 0.95 },
] as const;

export function computeServeVelocity(
  serveIndex: number,
  towardHost: boolean
): { vx: number; vy: number } {
  const angle = SERVE_ANGLES[Math.abs(serveIndex) % SERVE_ANGLES.length]!;
  const baseSpeed = 0.03 + (Math.abs(serveIndex) % 3) * 0.004;
  return {
    vx: Number((angle.vxFactor * baseSpeed).toFixed(5)),
    vy: Number(((towardHost ? 1 : -1) * angle.vyFactor * baseSpeed).toFixed(5)),
  };
}

export interface HockeyPoint {
  x: number;
  y: number;
}

export interface HockeyPuck extends HockeyPoint {
  vx: number;
  vy: number;
}

export type HockeyPhase =
  | 'READY_COUNTDOWN'
  | 'FACEOFF'
  | 'PLAYING'
  | 'GOAL_SCORED'
  | 'PAUSED'
  | 'FINISHED';

export interface HockeyState {
  gameId: 'G63';
  targetGoals: number;
  phase: HockeyPhase;
  countdownEndsAt: string | null;
  serveToUserId: string | null;
  hostId: string;
  guestId: string;
  scores: Record<string, number>;
  paddles: Record<string, HockeyPoint>;
  puck: HockeyPuck;
  lastScorerId: string | null;
  lastGoalSeq: number;
  processedGoalIds: string[];
  stalledTicks?: number;
  serveCount?: number;
  prePausePhase?: HockeyPhase | null;
  pausedCountdownRemainingMs?: number | null;
  lastPhysicsAt?: string;
  tick: number;
  updatedAt: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createInitialHockeyState(
  hostId: string,
  guestId: string,
  options?: { countdownMs?: number }
): HockeyState {
  const countdownMs = options?.countdownMs ?? 0;
  const now = Date.now();
  return {
    gameId: 'G63',
    targetGoals: HOCKEY_TARGET_GOALS,
    phase: countdownMs > 0 ? 'READY_COUNTDOWN' : 'PLAYING',
    countdownEndsAt:
      countdownMs > 0 ? new Date(now + countdownMs).toISOString() : null,
    serveToUserId: hostId,
    hostId,
    guestId,
    scores: {
      [hostId]: 0,
      ...(guestId ? { [guestId]: 0 } : {}),
    },
    paddles: {
      [hostId]: { x: 0.5, y: 0.85 },
      ...(guestId ? { [guestId]: { x: 0.5, y: 0.15 } } : {}),
    },
    puck: { x: 0.5, y: 0.5, ...computeServeVelocity(0, true) },
    lastScorerId: null,
    lastGoalSeq: 0,
    processedGoalIds: [],
    serveCount: 0,
    prePausePhase: null,
    pausedCountdownRemainingMs: null,
    tick: 0,
    updatedAt: new Date(now).toISOString(),
  };
}

export function validateAndNormalizePaddleMove(
  state: HockeyState,
  userId: string,
  moveData: Record<string, unknown> | undefined
): { x: number; y: number } {
  if (!moveData) {
    throw new BadRequestError('Paddle coordinates are required', 'INVALID_COORDINATES');
  }
  if (
    typeof moveData.targetUserId === 'string' &&
    moveData.targetUserId !== userId
  ) {
    throw new BadRequestError(
      'Cannot move opponent paddle',
      'FORBIDDEN_PADDLE_OWNERSHIP'
    );
  }
  const rawX = moveData.x;
  const rawY = moveData.y;
  if (
    typeof rawX !== 'number' ||
    typeof rawY !== 'number' ||
    !Number.isFinite(rawX) ||
    !Number.isFinite(rawY)
  ) {
    throw new BadRequestError(
      'Paddle coordinates must be finite numbers',
      'INVALID_COORDINATES'
    );
  }
  if (rawX < 0.05 || rawX > 0.95 || rawY < 0.04 || rawY > 0.96) {
    throw new BadRequestError(
      'Paddle coordinates are out of rink bounds',
      'OUT_OF_BOUNDS'
    );
  }
  if (userId === state.hostId) {
    if (rawY < 0.52 || rawY > 0.96) {
      throw new BadRequestError(
        'Host paddle must remain in your own bottom half',
        'WRONG_RINK_HALF'
      );
    }
    return {
      x: clamp(rawX, 0.065, 0.935),
      y: clamp(rawY, 0.54, 0.94),
    };
  }
  if (userId === state.guestId) {
    if (rawY < 0.04 || rawY > 0.48) {
      throw new BadRequestError(
        'Guest paddle must remain in your own top half',
        'WRONG_RINK_HALF'
      );
    }
    return {
      x: clamp(rawX, 0.065, 0.935),
      y: clamp(rawY, 0.06, 0.46),
    };
  }
  throw new BadRequestError(
    'User is not a registered hockey player in this session',
    'NOT_SESSION_PARTICIPANT'
  );
}

export interface HockeyStepResult {
  state: HockeyState;
  goalScoredBy: string | null;
  matchEnded: boolean;
  winnerId: string | null;
}

export function stepHockeyPhysics(
  prevState: HockeyState,
  options?: {
    stepMs?: number;
    actorId?: string;
    paddleX?: number;
    paddleY?: number;
    actionId?: string;
  }
): HockeyStepResult {
  if (prevState.phase === 'FINISHED') {
    const existingWinner =
      Object.entries(prevState.scores).find(
        ([, s]) => s >= prevState.targetGoals
      )?.[0] ?? null;
    return {
      state: prevState,
      goalScoredBy: null,
      matchEnded: true,
      winnerId: existingWinner,
    };
  }

  if (prevState.phase === 'PAUSED') {
    return {
      state: prevState,
      goalScoredBy: null,
      matchEnded: false,
      winnerId: null,
    };
  }

  const nextPaddles: Record<string, HockeyPoint> = {
    ...prevState.paddles,
  };
  let paddleImpulseVx = 0;
  let paddleImpulseVy = 0;

  if (
    options?.actorId &&
    typeof options.paddleX === 'number' &&
    typeof options.paddleY === 'number'
  ) {
    const oldPaddle = prevState.paddles[options.actorId] ?? {
      x: options.paddleX,
      y: options.paddleY,
    };
    paddleImpulseVx = clamp((options.paddleX - oldPaddle.x) * 0.45, -0.04, 0.04);
    paddleImpulseVy = clamp((options.paddleY - oldPaddle.y) * 0.45, -0.04, 0.04);
    nextPaddles[options.actorId] = {
      x: options.paddleX,
      y: options.paddleY,
    };
  }

  let nextPhase: HockeyPhase = prevState.phase;
  if (nextPhase === 'READY_COUNTDOWN' || nextPhase === 'FACEOFF' || nextPhase === 'GOAL_SCORED') {
    const countdownDone =
      !prevState.countdownEndsAt ||
      Date.now() >= new Date(prevState.countdownEndsAt).getTime();
    if (countdownDone) {
      nextPhase = 'PLAYING';
    }
  }

  const stepMs = clamp(options?.stepMs ?? 60, 16, 250);
  const substeps = 3;
  const subDt = clamp(stepMs / 16 / substeps, 0.25, 1.5);

  let px = prevState.puck.x;
  let py = prevState.puck.y;
  let vx = prevState.puck.vx;
  let vy = prevState.puck.vy;
  let goalScoredBy: string | null = null;

  if (nextPhase === 'PLAYING') {
    for (let i = 0; i < substeps; i++) {
      px += vx * subDt;
      py += vy * subDt;
      vx *= Math.pow(HOCKEY_FRICTION, subDt);
      vy *= Math.pow(HOCKEY_FRICTION, subDt);

      // Left and right wall rebounds
      if (px <= HOCKEY_PUCK_RADIUS) {
        px = HOCKEY_PUCK_RADIUS;
        vx = Math.abs(vx);
      } else if (px >= 1 - HOCKEY_PUCK_RADIUS) {
        px = 1 - HOCKEY_PUCK_RADIUS;
        vx = -Math.abs(vx);
      }

      // Check goals vs top/bottom walls
      const inGoalMouth = px >= HOCKEY_GOAL_MIN_X && px <= HOCKEY_GOAL_MAX_X;
      if (py <= HOCKEY_PUCK_RADIUS) {
        if (inGoalMouth) {
          goalScoredBy = prevState.hostId;
          break;
        }
        py = HOCKEY_PUCK_RADIUS;
        vy = Math.abs(vy);
      } else if (py >= 1 - HOCKEY_PUCK_RADIUS) {
        if (inGoalMouth && prevState.guestId) {
          goalScoredBy = prevState.guestId;
          break;
        }
        py = 1 - HOCKEY_PUCK_RADIUS;
        vy = -Math.abs(vy);
      }

      // Paddle-puck collisions
      const minDist = HOCKEY_PADDLE_RADIUS + HOCKEY_PUCK_RADIUS;
      for (const [uid, pad] of Object.entries(nextPaddles)) {
        const dx = px - pad.x;
        const dy = py - pad.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          const nx = dist > 0.0001 ? dx / dist : 0;
          const ny = dist > 0.0001 ? dy / dist : uid === prevState.hostId ? -1 : 1;
          px = pad.x + nx * (minDist + 0.002);
          py = pad.y + ny * (minDist + 0.002);
          const dot = vx * nx + vy * ny;
          if (dot < 0) {
            vx -= 2 * dot * nx;
            vy -= 2 * dot * ny;
          }
          if (uid === options?.actorId) {
            vx += paddleImpulseVx;
            vy += paddleImpulseVy;
          }
          // Ensure minimum rebound energy on paddle hit
          const speed = Math.hypot(vx, vy);
          if (speed < 0.022) {
            vx = nx * 0.026;
            vy = ny * 0.026;
          } else if (speed > HOCKEY_MAX_SPEED) {
            const scale = HOCKEY_MAX_SPEED / speed;
            vx *= scale;
            vy *= scale;
          }
        }
      }
    }
  }

  const nextTick = prevState.tick + 1;
  const nextScores = { ...prevState.scores };
  let processedGoalIds = [...(prevState.processedGoalIds ?? [])];
  let lastScorerId = prevState.lastScorerId;
  let lastGoalSeq = prevState.lastGoalSeq;
  let serveToUserId = prevState.serveToUserId;
  let matchEnded = false;
  let winnerId: string | null = null;
  let finalPuck: HockeyPuck = { x: px, y: py, vx, vy };
  let stalledTicks = prevState.stalledTicks ?? 0;
  let serveCount = prevState.serveCount ?? 0;

  if (goalScoredBy) {
    stalledTicks = 0;
    const goalToken = options?.actionId
      ? `action:${options.actionId}`
      : `tick:${prevState.tick}`;
    if (!processedGoalIds.includes(goalToken)) {
      processedGoalIds = [...processedGoalIds.slice(-49), goalToken];
      nextScores[goalScoredBy] = (nextScores[goalScoredBy] ?? 0) + 1;
      lastScorerId = goalScoredBy;
      lastGoalSeq = nextTick;

      if (nextScores[goalScoredBy]! >= prevState.targetGoals) {
        nextPhase = 'FINISHED';
        matchEnded = true;
        winnerId = goalScoredBy;
        finalPuck = { x: 0.5, y: 0.5, vx: 0, vy: 0 };
      } else {
        // Automatic fresh serve with varied trajectory toward the conceded player
        const concededId =
          goalScoredBy === prevState.hostId
            ? prevState.guestId
            : prevState.hostId;
        serveToUserId = concededId || prevState.hostId;
        serveCount += 1;
        nextPhase = 'PLAYING';
        const serveVel = computeServeVelocity(
          serveCount,
          concededId === prevState.hostId
        );
        finalPuck = {
          x: 0.5,
          y: 0.5,
          vx: serveVel.vx,
          vy: serveVel.vy,
        };
        nextPaddles[prevState.hostId] = { x: 0.5, y: 0.85 };
        if (prevState.guestId) {
          nextPaddles[prevState.guestId] = { x: 0.5, y: 0.15 };
        }
      }
    }
  } else if (nextPhase === 'PLAYING') {
    const speed = Math.hypot(vx, vy);
    if (speed < HOCKEY_MIN_ACTIVE_SPEED) {
      stalledTicks += 1;
      if (stalledTicks >= HOCKEY_STALL_TICK_LIMIT) {
        // Recover stalled puck with a varied automatic re-serve from center
        serveCount += 1;
        const serveVel = computeServeVelocity(serveCount, serveCount % 2 === 0);
        finalPuck = {
          x: 0.5,
          y: 0.5,
          vx: serveVel.vx,
          vy: serveVel.vy,
        };
        stalledTicks = 0;
      }
    } else {
      stalledTicks = 0;
    }
  }

  const nowIso = new Date().toISOString();
  return {
    state: {
      ...prevState,
      phase: nextPhase,
      countdownEndsAt: nextPhase === 'PLAYING' ? null : prevState.countdownEndsAt,
      serveToUserId,
      scores: nextScores,
      paddles: nextPaddles,
      puck: finalPuck,
      lastScorerId,
      lastGoalSeq,
      processedGoalIds,
      stalledTicks,
      serveCount,
      lastPhysicsAt: nowIso,
      tick: nextTick,
      updatedAt: nowIso,
    },
    goalScoredBy,
    matchEnded,
    winnerId,
  };
}
