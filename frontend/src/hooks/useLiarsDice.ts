import { useCallback, useMemo, useState } from 'react';
import type { GameSessionRecord } from '../services/games';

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
  rolledByUser?: Record<string, boolean>;
  currentTurnUserId: string | null;
  currentBid: DiceBid | null;
  bidHistory: DiceBid[];
  challengedBy: string | null;
  revealedRollsByUser: Record<string, [number, number, number]> | null;
  matchingCount: number | null;
  winnerId: string | null;
  updatedAt: string;
}

function emptyDiceState(): DicePublicState {
  return {
    phase: 'ROLLING',
    hostId: '',
    guestId: '',
    rolledByUser: {},
    currentTurnUserId: null,
    currentBid: null,
    bidHistory: [],
    challengedBy: null,
    revealedRollsByUser: null,
    matchingCount: null,
    winnerId: null,
    updatedAt: '',
  };
}

interface UseLiarsDiceOptions {
  session: GameSessionRecord | null;
  publicState: Record<string, unknown>;
  privateState: Record<string, unknown>;
  userId: string | undefined;
  sendMove: (
    moveType: string,
    moveData?: Record<string, unknown>,
    actionId?: string
  ) => Promise<unknown>;
}

export function useLiarsDice({
  session,
  publicState,
  privateState,
  userId,
  sendMove,
}: UseLiarsDiceOptions) {
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cupsLifted, setCupsLifted] = useState(false);

  const dice = useMemo<DicePublicState>(() => {
    const raw = (publicState?.dice ?? null) as DicePublicState | null;
    if (raw && typeof raw === 'object' && raw.phase) return raw;
    return emptyDiceState();
  }, [publicState]);

  const myDice = useMemo<number[]>(() => {
    if (Array.isArray(privateState?.myDice)) {
      return (privateState.myDice as unknown[]).filter(
        (d): d is number => typeof d === 'number' && d >= 1 && d <= 6
      );
    }
    return [];
  }, [privateState]);

  const hasRolled = useMemo(
    () =>
      Boolean(
        (userId && dice.rolledByUser?.[userId]) ||
          myDice.length === 3
      ),
    [dice.rolledByUser, myDice.length, userId]
  );

  const isMyTurn = useMemo(
    () =>
      Boolean(
        userId &&
          dice.phase === 'BIDDING' &&
          dice.currentTurnUserId === userId
      ),
    [dice.currentTurnUserId, dice.phase, userId]
  );

  const canChallenge = useMemo(
    () => Boolean(isMyTurn && dice.currentBid !== null),
    [dice.currentBid, isMyTurn]
  );

  const rollDice = useCallback(async () => {
    if (!session || session.gameId !== 'G70') return false;
    if (submitting || dice.phase !== 'ROLLING' || hasRolled) return false;

    setSubmitting(true);
    setActionError(null);
    try {
      await sendMove('ROLL', {});
      return true;
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not roll dice. Table refreshed.'
      );
      return false;
    } finally {
      setSubmitting(false);
    }
  }, [dice.phase, hasRolled, sendMove, session, submitting]);

  const raiseBid = useCallback(
    async (count: number, face: number) => {
      if (!session || session.gameId !== 'G70') return false;
      if (submitting || !isMyTurn) return false;
      if (!Number.isInteger(count) || count < 1 || count > 6) {
        setActionError('Bid count must be between 1 and 6.');
        return false;
      }
      if (!Number.isInteger(face) || face < 1 || face > 6) {
        setActionError('Bid face must be between 1 and 6.');
        return false;
      }
      if (
        dice.currentBid &&
        !(
          count > dice.currentBid.count ||
          (count === dice.currentBid.count && face > dice.currentBid.face)
        )
      ) {
        setActionError(
          'Raise the count or pick a higher face at the same count.'
        );
        return false;
      }

      setSubmitting(true);
      setActionError(null);
      try {
        await sendMove('RAISE_BID', { count, face });
        return true;
      } catch (err) {
        setActionError(
          err instanceof Error
            ? err.message
            : 'Could not place bid. Table refreshed.'
        );
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [dice.currentBid, isMyTurn, sendMove, session, submitting]
  );

  const challenge = useCallback(async () => {
    if (!session || session.gameId !== 'G70') return false;
    if (submitting || !canChallenge) return false;

    setSubmitting(true);
    setActionError(null);
    try {
      await sendMove('CHALLENGE', {});
      return true;
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not challenge bid. Table refreshed.'
      );
      return false;
    } finally {
      setSubmitting(false);
    }
  }, [canChallenge, sendMove, session, submitting]);

  const revealCups = useCallback(() => {
    if (dice.phase === 'CUPS_REVEALED' && dice.revealedRollsByUser) {
      setCupsLifted(true);
    }
  }, [dice.phase, dice.revealedRollsByUser]);

  return {
    dice,
    myDice,
    hasRolled,
    isMyTurn,
    canChallenge,
    cupsLifted,
    submitting,
    actionError,
    setActionError,
    rollDice,
    raiseBid,
    challenge,
    revealCups,
  };
}
