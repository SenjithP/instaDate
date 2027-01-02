import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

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
  reportedPrivately: boolean;
  winnerId: string | null;
}

interface UseSpeedDrawParams {
  sessionId: string | undefined;
  hostId: string;
  userId: string | undefined;
  publicState: Record<string, unknown>;
  privateState: Record<string, unknown>;
  pausedInfo: { disconnectedUserId: string; graceEndsAt: string } | null;
  endedInfo: { reason: string } | null;
  sendMove: (
    moveType: string,
    moveData?: Record<string, unknown>
  ) => Promise<unknown>;
  onRefresh?: () => Promise<void> | void;
}

export function useSpeedDraw({
  sessionId,
  hostId,
  userId,
  publicState,
  privateState,
  pausedInfo,
  endedInfo,
  sendMove,
  onRefresh,
}: UseSpeedDrawParams) {
  const rawDraw = (publicState.draw ?? null) as Partial<DrawPublicState> | null;
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [discardedStrokes, setDiscardedStrokes] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(20);
  const [reportedLocal, setReportedLocal] = useState(false);
  const [hasPendingStrokes, setHasPendingStrokes] = useState(false);
  const pendingStrokesRef = useRef<DrawStroke[]>([]);
  const strokeInFlightRef = useRef(false);

  const draw = useMemo<DrawPublicState>(() => {
    const resolvedHostId = rawDraw?.hostId || hostId;
    const resolvedGuestId = rawDraw?.guestId || '';
    return {
      phase: rawDraw?.phase ?? 'WAITING_READY',
      hostId: resolvedHostId,
      guestId: resolvedGuestId,
      artistId: rawDraw?.artistId ?? resolvedHostId,
      guesserId: rawDraw?.guesserId ?? resolvedGuestId,
      turnNumber: typeof rawDraw?.turnNumber === 'number' ? rawDraw.turnNumber : 1,
      maxTurns: typeof rawDraw?.maxTurns === 'number' ? rawDraw.maxTurns : 4,
      turnId: rawDraw?.turnId ?? '',
      turnEndsAt: rawDraw?.turnEndsAt ?? null,
      turnEndsAtMs: rawDraw?.turnEndsAtMs ?? null,
      pausedRemainingMs: rawDraw?.pausedRemainingMs ?? null,
      scores: rawDraw?.scores ?? {},
      strokes: Array.isArray(rawDraw?.strokes) ? rawDraw.strokes : [],
      guesses: Array.isArray(rawDraw?.guesses) ? rawDraw.guesses : [],
      revealedWord: rawDraw?.revealedWord ?? null,
      lastOutcome: rawDraw?.lastOutcome ?? null,
      history: Array.isArray(rawDraw?.history) ? rawDraw.history : [],
      reportedPrivately: Boolean(rawDraw?.reportedPrivately),
      winnerId: rawDraw?.winnerId ?? null,
    };
  }, [hostId, rawDraw]);

  const isArtist = Boolean(userId && draw.artistId === userId);
  const isGuesser = Boolean(userId && draw.guesserId === userId);
  // Strict privacy: secretWord only ever comes from per-user privateState for the artist
  const secretWord =
    isArtist && typeof privateState.secretWord === 'string'
      ? privateState.secretWord
      : null;

  const opponentId = useMemo(() => {
    if (!userId) return draw.guestId;
    return userId === draw.hostId ? draw.guestId : draw.hostId;
  }, [draw.guestId, draw.hostId, userId]);

  const myScore = userId ? draw.scores[userId] ?? 0 : 0;
  const opponentScore = opponentId ? draw.scores[opponentId] ?? 0 : 0;
  const isFrozen = Boolean(
    pausedInfo || endedInfo || draw.phase === 'PAUSED' || draw.phase === 'FINISHED'
  );

  // Reset local error/report flag/pending strokes on new turn
  useEffect(() => {
    setActionError(null);
    setReportedLocal(false);
    pendingStrokesRef.current = [];
    setDiscardedStrokes(0);
    setHasPendingStrokes(false);
    strokeInFlightRef.current = false;
  }, [draw.turnId]);

  // 20-second visual countdown synced to server turnEndsAtMs
  useEffect(() => {
    if (draw.phase !== 'DRAWING' || !draw.turnEndsAtMs || isFrozen) {
      if (draw.pausedRemainingMs != null) {
        setRemainingSeconds(Math.max(0, Math.ceil(draw.pausedRemainingMs / 1000)));
      }
      return;
    }
    const update = () => {
      const msLeft = Math.max(0, draw.turnEndsAtMs! - Date.now());
      setRemainingSeconds(Math.ceil(msLeft / 1000));
    };
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [draw.pausedRemainingMs, draw.phase, draw.turnEndsAtMs, isFrozen]);

  const safeRefresh = useCallback(async () => {
    try {
      await onRefresh?.();
    } catch {
      // Prevent secondary refresh failure from crashing UI recovery
    }
  }, [onRefresh]);

  const currentTurnIdRef = useRef<string | null>(draw.turnId);
  currentTurnIdRef.current = draw.turnId;
  // Discarded strokes cannot be recovered by retrying a network request.
  const overflowWarning = discardedStrokes > 0
    ? `Drawing sync queue is full — ${discardedStrokes} stroke${discardedStrokes === 1 ? '' : 's'} discarded. Please redraw after syncing.`
    : null;

  const flushPendingStrokes = useCallback(async () => {
    if (
      !sessionId ||
      !draw.turnId ||
      !isArtist ||
      isFrozen ||
      strokeInFlightRef.current ||
      pendingStrokesRef.current.length === 0
    ) {
      return;
    }
    const activeTurnId = draw.turnId;
    strokeInFlightRef.current = true;
    try {
      setActionError(null);
      while (
        pendingStrokesRef.current.length > 0 &&
        currentTurnIdRef.current === activeTurnId
      ) {
        const batch = pendingStrokesRef.current.slice(0, 50);
        const batchIds = new Set(batch.map((s) => s.id));
        const res = await sendMove('STROKE_BATCH', {
          turnId: activeTurnId,
          strokes: batch,
        });
        if (!res) {
          setActionError('Sync failed. Tap Retry Sync to resend queued strokes.');
          await safeRefresh();
          break;
        }
        pendingStrokesRef.current = pendingStrokesRef.current.filter(
          (s) => !batchIds.has(s.id)
        );
        setHasPendingStrokes(pendingStrokesRef.current.length > 0);
      }
    } catch (err) {
      if (currentTurnIdRef.current !== activeTurnId) return;
      const reason = err instanceof Error ? err.message : 'Sync failed';
      setActionError(`${reason}. Tap Retry Sync to resend queued strokes.`);
      await safeRefresh();
    } finally {
      if (currentTurnIdRef.current === activeTurnId) {
        strokeInFlightRef.current = false;
      }
      setHasPendingStrokes(pendingStrokesRef.current.length > 0);
    }
  }, [draw.turnId, isArtist, isFrozen, safeRefresh, sendMove, sessionId]);

  const submitStrokes = useCallback(
    async (strokes: DrawStroke[]) => {
      if (!sessionId || !draw.turnId || !isArtist || isFrozen || strokes.length === 0) {
        return;
      }
      const existing = new Set(pendingStrokesRef.current.map((s) => s.id));
      let droppedCount = 0;
      for (const s of strokes) {
        if (existing.has(s.id)) continue;
        if (pendingStrokesRef.current.length >= 100) {
          droppedCount += 1;
          continue;
        }
        existing.add(s.id);
        pendingStrokesRef.current.push(s);
      }
      setHasPendingStrokes(pendingStrokesRef.current.length > 0);
      if (droppedCount > 0) {
        setDiscardedStrokes((previous) => previous + droppedCount);
      }
      await flushPendingStrokes();
    },
    [draw.turnId, flushPendingStrokes, isArtist, isFrozen, sessionId]
  );

  const submitGuess = useCallback(
    async (guessText: string): Promise<boolean> => {
      const trimmed = guessText.trim();
      if (!sessionId || !draw.turnId || !isGuesser || isFrozen || trimmed.length === 0) {
        return false;
      }
      setSubmitting(true);
      setActionError(null);
      try {
        const res = await sendMove('GUESS', { turnId: draw.turnId, text: trimmed.slice(0, 60) });
        if (!res) {
          setActionError('Guess could not be delivered — please retry');
          await safeRefresh();
          return false;
        }
        return true;
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Guess could not be submitted'
        );
        await safeRefresh();
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [draw.turnId, isFrozen, isGuesser, safeRefresh, sendMove, sessionId]
  );

  const switchRoles = useCallback(async () => {
    if (!sessionId || !draw.turnId || draw.phase !== 'TURN_RESULT' || submitting) {
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await sendMove('SWITCH_ROLES', { turnId: draw.turnId });
      if (!res) {
        setActionError('Could not switch roles; refreshing...');
        await safeRefresh();
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Could not switch roles; refreshing...'
      );
      await safeRefresh();
    } finally {
      setSubmitting(false);
    }
  }, [draw.phase, draw.turnId, safeRefresh, sendMove, sessionId, submitting]);

  const reportDrawing = useCallback(
    async (reason = 'INAPPROPRIATE_DRAWING') => {
      if (!sessionId || !draw.turnId) return;
      try {
        setActionError(null);
        const res = await sendMove('DRAW_REPORT', { turnId: draw.turnId, reason });
        if (!res) {
          setActionError('Could not submit private report — please retry');
          await safeRefresh();
          return;
        }
        setReportedLocal(true);
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Could not submit private report'
        );
      }
    },
    [draw.turnId, safeRefresh, sendMove, sessionId]
  );

  return {
    draw,
    isArtist,
    isGuesser,
    secretWord,
    myScore,
    opponentScore,
    remainingSeconds,
    isFrozen,
    submitting,
    actionError: [overflowWarning, actionError].filter(Boolean).join(' ') || null,
    reported: reportedLocal,
    hasPendingStrokes,
    submitStrokes,
    retryPendingStrokes: flushPendingStrokes,
    submitGuess,
    switchRoles,
    reportDrawing,
  };
}
