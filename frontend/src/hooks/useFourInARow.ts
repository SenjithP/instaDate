import { useCallback, useMemo, useState } from 'react';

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
  board: Array<Array<string | null>>;
  colors: Record<string, FourColor>;
  currentTurnUserId: string;
  powers: Record<string, FourPower>;
  powerUsed: Record<string, boolean>;
  blockedColumn: FourBlockedColumn | null;
  moveCount: number;
  winningCells: FourCellCoord[];
  winnerId: string | null;
  drawReason: FourDrawReason;
  updatedAt: string;
}

const EMPTY_BOARD: Array<Array<string | null>> = Array.from({ length: 6 }, () =>
  Array.from({ length: 7 }, () => null)
);

interface UseFourInARowParams {
  sessionId: string | undefined;
  hostId: string;
  userId: string | undefined;
  publicState: Record<string, unknown>;
  sendMove: (
    moveType: string,
    moveData?: Record<string, unknown>
  ) => Promise<unknown>;
  onRefresh?: () => Promise<void> | void;
}

export function useFourInARow({
  sessionId,
  hostId,
  userId,
  publicState,
  sendMove,
  onRefresh,
}: UseFourInARowParams) {
  const raw = (publicState.four ?? null) as Partial<FourState> | null;
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [powerMode, setPowerMode] = useState(false);

  const four = useMemo<FourState>(() => {
    const resolvedHostId = raw?.hostId || hostId;
    return {
      phase: raw?.phase ?? 'PLAYING',
      hostId: resolvedHostId,
      guestId: raw?.guestId ?? '',
      board: Array.isArray(raw?.board) ? raw!.board : EMPTY_BOARD,
      colors: (raw?.colors ?? {}) as Record<string, FourColor>,
      currentTurnUserId: raw?.currentTurnUserId || resolvedHostId,
      powers: (raw?.powers ?? {}) as Record<string, FourPower>,
      powerUsed: (raw?.powerUsed ?? {}) as Record<string, boolean>,
      blockedColumn: raw?.blockedColumn ?? null,
      moveCount: Number(raw?.moveCount ?? 0),
      winningCells: Array.isArray(raw?.winningCells) ? raw!.winningCells : [],
      winnerId: raw?.winnerId ?? null,
      drawReason: raw?.drawReason ?? null,
      updatedAt: raw?.updatedAt ?? '',
    };
  }, [hostId, raw]);

  const isMyTurn = Boolean(
    userId && four.phase === 'PLAYING' && four.currentTurnUserId === userId
  );
  const myColor: FourColor = (userId && four.colors[userId]) || 'RED';
  const myPower: FourPower | null = (userId && four.powers[userId]) || null;
  const myPowerUsed = Boolean(userId && four.powerUsed[userId]);
  const blockedColumnForMe =
    userId && four.blockedColumn?.forUserId === userId
      ? four.blockedColumn.column
      : null;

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
        setPowerMode(false);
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

  const dropPiece = useCallback(
    (column: number) =>
      runMove('DROP_PIECE', { column }, 'Could not drop piece'),
    [runMove]
  );

  const removePiece = useCallback(
    (row: number, column: number) =>
      runMove('REMOVE_PIECE', { row, column }, 'Could not remove piece'),
    [runMove]
  );

  const blockColumn = useCallback(
    (column: number) =>
      runMove('BLOCK_COLUMN', { column }, 'Could not block column'),
    [runMove]
  );

  return {
    four,
    isMyTurn,
    myColor,
    myPower,
    myPowerUsed,
    blockedColumnForMe,
    powerMode,
    setPowerMode,
    submitting,
    actionError,
    dropPiece,
    removePiece,
    blockColumn,
  };
}
