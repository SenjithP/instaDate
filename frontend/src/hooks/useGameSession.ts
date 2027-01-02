import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../services/apiClient';
import { gamesApi, type GameSessionRecord } from '../services/games';
import { getConnectedSocket } from '../services/socketClient';

export function useGameSession(sessionId: string | undefined) {
  const [session, setSession] = useState<GameSessionRecord | null>(null);
  const [publicState, setPublicState] = useState<Record<string, unknown>>({});
  const [privateState, setPrivateState] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pausedInfo, setPausedInfo] = useState<{
    disconnectedUserId: string;
    graceEndsAt: string;
  } | null>(null);
  const [endedInfo, setEndedInfo] = useState<{
    reason: string;
    endReason?: string;
    winnerId?: string;
    finalSummary?: Record<string, unknown>;
  } | null>(null);
  const [rematchState, setRematchState] = useState<{
    rematchStatus: 'PENDING' | 'DECLINED' | 'CREATED';
    newSessionId?: string;
    requestedBy?: string;
  } | null>(null);

  const inFlightActionRef = useRef<Set<string>>(new Set());
  const actionCounterRef = useRef(0);
  const completingRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!sessionId) return;
    try {
      setLoading(true);
      const res = await gamesApi.getSessionStatus(sessionId);
      setSession(res.session);
      setPublicState(res.publicState);
      setPrivateState(res.privateState);
      if (res.session.status === 'PAUSED' && res.session.graceEndsAt) {
        setPausedInfo({
          disconnectedUserId: res.session.disconnectedUserId ?? '',
          graceEndsAt: res.session.graceEndsAt,
        });
      } else {
        setPausedInfo(null);
      }
      if (
        res.session.status === 'COMPLETED' ||
        res.session.status === 'ABANDONED'
      ) {
        setEndedInfo({
          reason: res.session.status,
          winnerId: res.session.winnerId ?? undefined,
          finalSummary: res.session.finalSummary ?? undefined,
        });
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sync game state');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!sessionId) return;
    let mounted = true;
    let cleanup: (() => void) | undefined;
    void (async () => {
      const sock = await getConnectedSocket();
      if (!sock || !mounted) return;
      const joinAndSync = () => {
        sock.emit(
          'game:join',
          { sessionId },
          (ack?: { ok?: boolean; session?: GameSessionRecord }) => {
            if (!mounted || !ack?.ok || !ack.session) return;
            setSession(ack.session);
            if (ack.session.status === 'ACTIVE') {
              setPausedInfo(null);
            }
          }
        );
        sock.emit('game:sync', { sessionId });
      };

      joinAndSync();

      const onSync = (payload: {
        session?: GameSessionRecord;
        publicState?: Record<string, unknown>;
        privateState?: Record<string, unknown>;
      }) => {
        if (!payload?.session || payload.session.id !== sessionId) return;
        setSession(payload.session);
        if (payload.publicState) setPublicState(payload.publicState);
        if (payload.privateState) setPrivateState(payload.privateState);
        if (payload.session.status === 'ACTIVE') {
          setPausedInfo(null);
        }
        if (
          payload.session.status === 'COMPLETED' ||
          payload.session.status === 'ABANDONED'
        ) {
          setEndedInfo({
            reason: payload.session.status,
            winnerId: payload.session.winnerId ?? undefined,
            finalSummary: payload.session.finalSummary ?? undefined,
          });
        }
      };

      const onPaused = (payload: {
        sessionId: string;
        disconnectedUserId: string;
        graceEndsAt: string;
      }) => {
        if (payload.sessionId !== sessionId) return;
        setPausedInfo({
          disconnectedUserId: payload.disconnectedUserId,
          graceEndsAt: payload.graceEndsAt,
        });
      };

      const onEnded = (payload: {
        sessionId: string;
        reason: string;
        endReason?: string;
        winnerId?: string;
        finalSummary?: Record<string, unknown>;
      }) => {
        if (payload.sessionId !== sessionId) return;
        const derivedEndReason =
          payload.endReason ??
          (typeof payload.finalSummary?.endReason === 'string'
            ? payload.finalSummary.endReason
            : undefined);
        setEndedInfo({
          reason: payload.reason,
          ...(derivedEndReason ? { endReason: derivedEndReason } : {}),
          winnerId: payload.winnerId,
          finalSummary: payload.finalSummary,
        });
      };

      const onReconnect = () => {
        joinAndSync();
        void refresh();
      };

      const onOpponentMove = (payload: { sessionId?: string }) => {
        if (payload?.sessionId === sessionId) {
          void refresh();
        }
      };

      const onUserLeft = (payload: { sessionId?: string; userId?: string }) => {
        if (payload?.sessionId !== sessionId) return;
        setEndedInfo({ reason: 'PLAYER_LEFT' });
      };

      const onRematchUpdated = (payload: {
        sessionId?: string;
        rematchStatus?: 'PENDING' | 'DECLINED' | 'CREATED';
        newSession?: GameSessionRecord;
        requestedBy?: string;
      }) => {
        if (payload?.sessionId !== sessionId || !payload.rematchStatus) return;
        setRematchState({
          rematchStatus: payload.rematchStatus,
          newSessionId: payload.newSession?.id,
          requestedBy: payload.requestedBy,
        });
      };

      sock.on('connect', onReconnect);
      sock.on('game:state_sync', onSync);
      sock.on('opponent_move', onOpponentMove);
      sock.on('question_answered', onOpponentMove);
      sock.on('game:paused', onPaused);
      sock.on('game:ended', onEnded);
      sock.on('user_left_game', onUserLeft);
      sock.on('game:rematch_updated', onRematchUpdated);
      cleanup = () => {
        sock.off('connect', onReconnect);
        sock.off('game:state_sync', onSync);
        sock.off('opponent_move', onOpponentMove);
        sock.off('question_answered', onOpponentMove);
        sock.off('game:paused', onPaused);
        sock.off('game:ended', onEnded);
        sock.off('user_left_game', onUserLeft);
        sock.off('game:rematch_updated', onRematchUpdated);
      };
    })();
    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [refresh, sessionId]);

  const sendMove = useCallback(
    async (
      moveType: string,
      moveData: Record<string, unknown> = {},
      actionId?: string
    ) => {
      if (!sessionId || !session) return null;
      actionCounterRef.current += 1;
      const randHex = Math.floor(Math.random() * 0xffff)
        .toString(16)
        .padStart(4, '0');
      const timeHex = (Date.now() & 0xffff).toString(16).padStart(4, '0');
      const countHex = (actionCounterRef.current & 0xffff)
        .toString(16)
        .padStart(4, '0');
      const id = actionId ?? `00000000-0000-4000-8000-${timeHex}${countHex}${randHex}`;
      if (inFlightActionRef.current.has(id)) return null;
      inFlightActionRef.current.add(id);
      try {
        const res = await gamesApi.makeMove(sessionId, {
          actionId: id,
          expectedSeq: session.seq,
          moveType,
          moveData,
        });
        setSession(res.session);
        setPublicState((prev) => ({
          ...prev,
          ...(res.session?.publicState ?? {}),
          ...(res.state ?? {}),
          ...(res.session?.publicState?.hockey
            ? { hockey: res.session.publicState.hockey }
            : prev.hockey
              ? { hockey: prev.hockey }
              : {}),
        }));
        return res;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          // Resync authoritative state automatically without repeating the stale action
          await refresh();
          if (
            session.gameId === 'G66' ||
            session.gameId === 'G67' ||
            session.gameId === 'G68' ||
            session.gameId === 'G69' ||
            session.gameId === 'G70'
          ) {
            throw err;
          }
          return null;
        }
        throw err;
      } finally {
        inFlightActionRef.current.delete(id);
      }
    },
    [refresh, session, sessionId]
  );

  const pauseGame = useCallback(async () => {
    if (!sessionId) return null;
    const res = await gamesApi.pauseSession(sessionId);
    setSession(res.session);
    setPausedInfo({
      disconnectedUserId: res.session.disconnectedUserId ?? '',
      graceEndsAt: res.session.graceEndsAt ?? '',
    });
    return res.session;
  }, [sessionId]);

  const resumeGame = useCallback(async () => {
    if (!sessionId) return null;
    const res = await gamesApi.resumeSession(sessionId);
    setSession(res.session);
    setPausedInfo(null);
    return res.session;
  }, [sessionId]);

  const completeGame = useCallback(
    async (reason: 'COMPLETED' | 'TIME_UP' = 'COMPLETED') => {
      if (!sessionId || completingRef.current) return null;
      completingRef.current = true;
      try {
        const res = await gamesApi.completeSession(sessionId, { reason });
        setSession(res.session);
        setEndedInfo({
          reason: res.session.status,
          winnerId: res.session.winnerId ?? undefined,
          finalSummary: res.session.finalSummary ?? undefined,
        });
        return res.session;
      } finally {
        completingRef.current = false;
      }
    },
    [sessionId]
  );

  return {
    session,
    publicState,
    privateState,
    loading,
    error,
    pausedInfo,
    endedInfo,
    rematchState,
    refresh,
    sendMove,
    pauseGame,
    resumeGame,
    completeGame,
  };
}
