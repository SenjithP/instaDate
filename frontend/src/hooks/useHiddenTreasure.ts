import { useCallback, useMemo, useState } from 'react';

export type TreasurePhase = 'HIDING' | 'SEARCHING' | 'FINISHED' | 'ABANDONED' | 'EXPIRED';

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
  endReason: 'FOUND_ALL_CUPS' | 'ABANDONED' | 'EXPIRED' | null;
  updatedAt: string;
}

interface UseHiddenTreasureParams {
  sessionId: string | undefined;
  hostId: string;
  userId: string | undefined;
  publicState: Record<string, unknown>;
  privateState: Record<string, unknown>;
  sendMove: (
    moveType: string,
    moveData?: Record<string, unknown>
  ) => Promise<unknown>;
  onRefresh?: () => Promise<void> | void;
}

export function useHiddenTreasure({
  sessionId,
  hostId,
  userId,
  publicState,
  privateState,
  sendMove,
  onRefresh,
}: UseHiddenTreasureParams) {
  const raw = (publicState.treasure ?? null) as Partial<TreasurePublicState> | null;
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const treasure = useMemo<TreasurePublicState>(() => {
    const resolvedHostId = raw?.hostId || hostId;
    return {
      phase: raw?.phase ?? 'HIDING',
      gridSize: raw?.gridSize ?? 4,
      cupsRequired: raw?.cupsRequired ?? 3,
      hostId: resolvedHostId,
      guestId: raw?.guestId ?? '',
      lockedByUser: (raw?.lockedByUser ?? {}) as Record<string, boolean>,
      currentTurnUserId: raw?.currentTurnUserId ?? null,
      searchesByUser: (raw?.searchesByUser ?? {}) as Record<string, TreasureSearchRecord[]>,
      cupsFoundByUser: (raw?.cupsFoundByUser ?? {}) as Record<string, number>,
      winnerId: raw?.winnerId ?? null,
      endReason: raw?.endReason ?? null,
      updatedAt: raw?.updatedAt ?? '',
    };
  }, [hostId, raw]);

  const myCups = Array.isArray(privateState.myCups)
    ? (privateState.myCups as TreasureCoord[])
    : [];
  const amLocked = Boolean(userId && treasure.lockedByUser[userId]);
  const isMyTurn = Boolean(
    userId && treasure.phase === 'SEARCHING' && treasure.currentTurnUserId === userId
  );
  const mySearches = (userId && treasure.searchesByUser[userId]) || [];
  const myFound = (userId && treasure.cupsFoundByUser[userId]) || 0;
  const opponentId = userId === treasure.hostId ? treasure.guestId : treasure.hostId;
  const opponentFound = (opponentId && treasure.cupsFoundByUser[opponentId]) || 0;
  const opponentLocked = Boolean(opponentId && treasure.lockedByUser[opponentId]);

  const safeRefresh = useCallback(async () => {
    try {
      await onRefresh?.();
    } catch {
      // Non-blocking refresh recovery
    }
  }, [onRefresh]);

  const runMove = useCallback(
    async (
      moveType: string,
      moveData: Record<string, unknown>,
      fallbackMsg: string
    ): Promise<boolean> => {
      if (!sessionId || submitting) return false;
      setSubmitting(true);
      setActionError(null);
      try {
        const res = await sendMove(moveType, moveData);
        if (!res) {
          setActionError(`${fallbackMsg} — please retry.`);
          await safeRefresh();
          return false;
        }
        return true;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : fallbackMsg);
        await safeRefresh();
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [safeRefresh, sendMove, sessionId, submitting]
  );

  const lockGrid = useCallback(
    (cups: TreasureCoord[]) =>
      runMove('LOCK_GRID', { cups }, 'Could not lock your grid'),
    [runMove]
  );

  const searchCell = useCallback(
    (row: number, col: number) =>
      runMove('SEARCH', { row, col }, 'Could not search square'),
    [runMove]
  );

  return {
    treasure,
    myCups,
    amLocked,
    opponentLocked,
    isMyTurn,
    mySearches,
    myFound,
    opponentFound,
    submitting,
    actionError,
    lockGrid,
    searchCell,
  };
}
