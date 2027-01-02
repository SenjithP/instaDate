import { useCallback, useEffect, useState } from 'react';
import { questsApi, type TreasureHuntRecord } from '../services/quests';
import { getConnectedSocket } from '../services/socketClient';

export function useQuestSession(huntId: string | undefined) {
  const [hunt, setHunt] = useState<TreasureHuntRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!huntId) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const res = await questsApi.getHunt(huntId);
      setHunt(res.hunt);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load Treasure Hunt'
      );
    } finally {
      setLoading(false);
    }
  }, [huntId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!huntId) return;
    let mounted = true;
    let cleanup: (() => void) | undefined;

    void (async () => {
      const sock = await getConnectedSocket();
      if (!sock || !mounted) return;

      const joinAndSync = () => {
        sock.emit(
          'quest:join',
          { huntId },
          (ack?: { ok?: boolean; hunt?: TreasureHuntRecord }) => {
            if (!mounted || !ack?.ok || !ack.hunt) return;
            setHunt(ack.hunt);
          }
        );
      };

      joinAndSync();

      const onUpdated = (payload: { hunt?: TreasureHuntRecord }) => {
        if (payload?.hunt?.id === huntId) {
          setHunt(payload.hunt);
        }
      };

      const onExpired = (payload: { huntId?: string }) => {
        if (payload?.huntId === huntId) {
          void refresh();
        }
      };

      const onReconnect = () => {
        joinAndSync();
        void refresh();
      };

      sock.on('quest:updated', onUpdated);
      sock.on('quest:ended', onUpdated);
      sock.on('quest:expired', onExpired);
      sock.on('connect', onReconnect);

      cleanup = () => {
        sock.off('quest:updated', onUpdated);
        sock.off('quest:ended', onUpdated);
        sock.off('quest:expired', onExpired);
        sock.off('connect', onReconnect);
      };
    })();

    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [huntId, refresh]);

  const isTerminal = Boolean(
    hunt &&
      ['WITHDRAWN', 'EXPIRED', 'ABANDONED'].includes(hunt.status)
  );

  return { hunt, setHunt, loading, error, refresh, isTerminal };
}
