import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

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

export interface HockeyPublicState {
  gameId: 'G63';
  targetGoals: number;
  phase: HockeyPhase;
  countdownEndsAt?: string | null;
  serveToUserId?: string | null;
  hostId: string;
  guestId: string;
  scores: Record<string, number>;
  paddles: Record<string, HockeyPoint>;
  puck: HockeyPuck;
  lastScorerId?: string | null;
  lastGoalSeq?: number;
  tick: number;
  updatedAt?: string;
}

interface UseHockeyGameParams {
  sessionId: string | undefined;
  hostId: string;
  userId: string | undefined;
  publicState: Record<string, unknown>;
  pausedInfo: { disconnectedUserId: string; graceEndsAt: string } | null;
  endedInfo: { reason: string } | null;
  sendMove: (
    moveType: string,
    moveData?: Record<string, unknown>
  ) => Promise<unknown>;
}

const DEFAULT_PUCK: HockeyPuck = { x: 0.5, y: 0.5, vx: 0, vy: 0 };

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function useHockeyGame({
  sessionId,
  hostId,
  userId,
  publicState,
  pausedInfo,
  endedInfo,
  sendMove,
}: UseHockeyGameParams) {
  const rawHockey = (publicState.hockey ?? null) as Partial<HockeyPublicState> | null;

  const hockey = useMemo<HockeyPublicState>(() => {
    const resolvedHostId = rawHockey?.hostId || hostId;
    const paddleKeys = Object.keys(rawHockey?.paddles ?? {});
    const resolvedGuestId =
      rawHockey?.guestId ||
      paddleKeys.find((k) => k !== resolvedHostId) ||
      '';
    return {
      gameId: 'G63',
      targetGoals: rawHockey?.targetGoals ?? 5,
      phase: rawHockey?.phase ?? 'FACEOFF',
      countdownEndsAt: rawHockey?.countdownEndsAt ?? null,
      serveToUserId: rawHockey?.serveToUserId ?? null,
      hostId: resolvedHostId,
      guestId: resolvedGuestId,
      scores: rawHockey?.scores ?? {},
      paddles: rawHockey?.paddles ?? {},
      puck: rawHockey?.puck ?? DEFAULT_PUCK,
      lastScorerId: rawHockey?.lastScorerId ?? null,
      lastGoalSeq: rawHockey?.lastGoalSeq ?? 0,
      tick: rawHockey?.tick ?? 0,
      updatedAt: rawHockey?.updatedAt,
    };
  }, [hostId, rawHockey]);

  const isHost = Boolean(userId && hockey.hostId === userId);
  const opponentId = useMemo(() => {
    if (!userId) return hockey.guestId;
    if (userId === hockey.hostId) return hockey.guestId;
    return hockey.hostId;
  }, [hockey.guestId, hockey.hostId, userId]);

  const isFrozen = Boolean(
    pausedInfo ||
      endedInfo ||
      hockey.phase === 'PAUSED' ||
      hockey.phase === 'FINISHED'
  );

  const [countdownSeconds, setCountdownSeconds] = useState(0);
  useEffect(() => {
    if (hockey.phase !== 'READY_COUNTDOWN' || !hockey.countdownEndsAt) {
      setCountdownSeconds(0);
      return;
    }
    const update = () => {
      const ms = new Date(hockey.countdownEndsAt!).getTime() - Date.now();
      setCountdownSeconds(Math.max(0, Math.ceil(ms / 1000)));
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [hockey.countdownEndsAt, hockey.phase]);

  const isCountdownActive =
    hockey.phase === 'READY_COUNTDOWN' && countdownSeconds > 0;

  // Perspective transformation: each player sees their own goal at bottom (y=1)
  // and opponent's goal at top (y=0).
  const toScreen = useCallback(
    (pt: HockeyPoint): HockeyPoint => {
      if (isHost) return pt;
      return { x: 1 - pt.x, y: 1 - pt.y };
    },
    [isHost]
  );

  const toCanonical = useCallback(
    (screenPt: HockeyPoint): HockeyPoint => {
      const clampedScreen = {
        x: clamp(screenPt.x, 0.08, 0.92),
        y: clamp(screenPt.y, 0.55, 0.94),
      };
      if (isHost) return clampedScreen;
      return { x: 1 - clampedScreen.x, y: 1 - clampedScreen.y };
    },
    [isHost]
  );

  const myCanonicalPaddle = useMemo<HockeyPoint>(() => {
    if (userId && hockey.paddles[userId]) {
      return hockey.paddles[userId]!;
    }
    return isHost ? { x: 0.5, y: 0.85 } : { x: 0.5, y: 0.15 };
  }, [hockey.paddles, isHost, userId]);

  const opponentCanonicalPaddle = useMemo<HockeyPoint>(() => {
    if (opponentId && hockey.paddles[opponentId]) {
      return hockey.paddles[opponentId]!;
    }
    return isHost ? { x: 0.5, y: 0.15 } : { x: 0.5, y: 0.85 };
  }, [hockey.paddles, isHost, opponentId]);

  const myScreenPaddle = toScreen(myCanonicalPaddle);
  const opponentScreenPaddle = toScreen(opponentCanonicalPaddle);
  const screenPuck = toScreen(hockey.puck);

  const myScore = userId ? Number(hockey.scores[userId] ?? 0) : 0;
  const opponentScore = opponentId ? Number(hockey.scores[opponentId] ?? 0) : 0;

  const lastMoveSentRef = useRef(0);

  const moveScreenPaddle = useCallback(
    async (screenX: number, screenY: number) => {
      if (!sessionId || isFrozen) return;
      const now = Date.now();
      if (now - lastMoveSentRef.current < 45) return;
      lastMoveSentRef.current = now;
      const canonical = toCanonical({ x: screenX, y: screenY });
      await sendMove('HOCKEY_PADDLE', {
        x: Number(canonical.x.toFixed(4)),
        y: Number(canonical.y.toFixed(4)),
      });
    },
    [isFrozen, sendMove, sessionId, toCanonical]
  );

  const nudgeScreenPaddle = useCallback(
    async (dx: number, dy: number) => {
      if (isFrozen) return;
      await moveScreenPaddle(myScreenPaddle.x + dx, myScreenPaddle.y + dy);
    },
    [isFrozen, moveScreenPaddle, myScreenPaddle.x, myScreenPaddle.y]
  );

  return {
    hockey,
    isHost,
    isFrozen,
    isCountdownActive,
    countdownSeconds,
    myScore,
    opponentScore,
    myScreenPaddle,
    opponentScreenPaddle,
    screenPuck,
    moveScreenPaddle,
    nudgeScreenPaddle,
  };
}
