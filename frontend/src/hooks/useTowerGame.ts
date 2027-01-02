import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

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

export interface TowerPublicState {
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
}

interface UseTowerGameParams {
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
  onRefresh?: () => Promise<void> | void;
}

const DEFAULT_BASE_WIDTH = 0.56;
const DEFAULT_BASE_X = (1 - DEFAULT_BASE_WIDTH) / 2;

export function useTowerGame({
  sessionId,
  hostId,
  userId,
  publicState,
  pausedInfo,
  endedInfo,
  sendMove,
  onRefresh,
}: UseTowerGameParams) {
  const rawTower = (publicState.tower ?? null) as Partial<TowerPublicState> | null;
  const [dropping, setDropping] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const inFlightDropRef = useRef<string | null>(null);

  const tower = useMemo<TowerPublicState>(() => {
    const resolvedHostId = rawTower?.hostId || hostId;
    const resolvedGuestId = rawTower?.guestId || '';
    const blocks: TowerBlock[] =
      Array.isArray(rawTower?.blocks) && rawTower.blocks.length > 0
        ? rawTower.blocks
        : [
            {
              id: 'blk-0-base',
              index: 0,
              x: DEFAULT_BASE_X,
              width: DEFAULT_BASE_WIDTH,
              placedBy: 'SYSTEM',
              droppedAt: new Date(0).toISOString(),
              perfect: true,
            },
          ];

    const movingBlock: TowerMovingBlock = rawTower?.movingBlock ?? {
      id: 'blk-1-init',
      index: 1,
      x: 0,
      width: DEFAULT_BASE_WIDTH,
      direction: 1,
      speed: 0.018,
    };

    return {
      phase: rawTower?.phase ?? 'WAITING',
      hostId: resolvedHostId,
      guestId: resolvedGuestId,
      activePlayerId: rawTower?.activePlayerId ?? resolvedHostId,
      startingPlayerId: rawTower?.startingPlayerId ?? resolvedHostId,
      height: typeof rawTower?.height === 'number' ? rawTower.height : 0,
      turnVersion:
        typeof rawTower?.turnVersion === 'number' ? rawTower.turnVersion : 0,
      previousBest:
        typeof rawTower?.previousBest === 'number' ? rawTower.previousBest : 0,
      isNewRecord: Boolean(rawTower?.isNewRecord),
      platformWidth: rawTower?.platformWidth ?? 1,
      blocks,
      movingBlock,
      lastOverhang: rawTower?.lastOverhang ?? null,
      lastDropResult: rawTower?.lastDropResult ?? null,
      lastActionId: rawTower?.lastActionId ?? null,
      lastTickAt: rawTower?.lastTickAt ?? '',
      endReason: rawTower?.endReason ?? null,
    };
  }, [hostId, rawTower]);

  const isMyTurn = Boolean(userId && tower.activePlayerId === userId);
  const isFrozen = Boolean(
    pausedInfo ||
      endedInfo ||
      tower.phase === 'PAUSED' ||
      tower.phase === 'FINISHED'
  );
  const canDrop = Boolean(
    sessionId &&
      tower.phase === 'PLAYING' &&
      isMyTurn &&
      !isFrozen &&
      !dropping
  );

  // Viewport camera follows top of tall towers so landing zone & moving block stay visible
  const MAX_VISIBLE_BLOCKS = 12;
  const visibleBlocks = useMemo(() => {
    if (tower.blocks.length <= MAX_VISIBLE_BLOCKS) return tower.blocks;
    return tower.blocks.slice(tower.blocks.length - MAX_VISIBLE_BLOCKS);
  }, [tower.blocks]);

  useEffect(() => {
    setDropError(null);
  }, [tower.turnVersion, tower.phase]);

  const dropBlock = useCallback(async () => {
    if (!canDrop) return;
    const blockId = tower.movingBlock.id;
    const turnVersion = tower.turnVersion;
    const lockKey = `${turnVersion}:${blockId}`;
    if (inFlightDropRef.current === lockKey) return;
    inFlightDropRef.current = lockKey;
    setDropping(true);
    setDropError(null);
    try {
      await sendMove('TOWER_DROP', { blockId, turnVersion });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Drop could not be confirmed. Syncing latest tower state — please retry.';
      setDropError(msg);
      await onRefresh?.();
    } finally {
      inFlightDropRef.current = null;
      setDropping(false);
    }
  }, [canDrop, onRefresh, sendMove, tower.movingBlock.id, tower.turnVersion]);

  return {
    tower,
    visibleBlocks,
    isMyTurn,
    isFrozen,
    canDrop,
    dropping,
    dropError,
    dropBlock,
  };
}
