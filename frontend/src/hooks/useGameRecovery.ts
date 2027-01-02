import { useCallback, useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { gamesApi } from '../services/games';
import { getConnectedSocket } from '../services/socketClient';

const MAX_AUTO_RETRIES = 3;

export function useGameRecovery(enabled: boolean) {
  const { user, isAuthenticated } = useAuth();
  const succeededForUserRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const navigatedTargetRef = useRef<string | null>(null);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navigateOnce = useCallback((target: string) => {
    if (navigatedTargetRef.current === target) return;
    navigatedTargetRef.current = target;
    router.push(target as never);
  }, []);

  useEffect(() => {
    if (!enabled || !isAuthenticated || !user?.id) {
      succeededForUserRef.current = null;
      navigatedTargetRef.current = null;
      retryCountRef.current = 0;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      return;
    }

    let mounted = true;

    const attemptRecovery = async () => {
      if (!mounted || inFlightRef.current) return;
      inFlightRef.current = true;

      try {
        const res = await gamesApi.getActiveRecovery();
        if (!mounted) return;

        succeededForUserRef.current = user.id;
        retryCountRef.current = 0;

        const paused = res.sessions.find((s) => s.status === 'PAUSED');
        if (paused) {
          navigateOnce(`/play/paused/${paused.id}`);
          return;
        }
        const activeSession = res.sessions.find((s) => s.status === 'ACTIVE');
        if (activeSession) {
          navigateOnce(`/play/session/${activeSession.id}`);
          return;
        }
        const waitingSession = res.sessions.find((s) => s.status === 'WAITING');
        if (waitingSession) {
          navigateOnce(`/play/lobby/${waitingSession.id}`);
          return;
        }
        const pendingInvite =
          res.invitations.find(
            (i) => i.inviteeId === user.id && i.status === 'PENDING'
          ) ??
          res.invitations.find(
            (i) => i.inviterId === user.id && i.status === 'PENDING'
          );
        if (pendingInvite) {
          navigateOnce(`/play/invitation/${pendingInvite.id}`);
        }
      } catch {
        if (!mounted) return;
        if (retryCountRef.current < MAX_AUTO_RETRIES) {
          const delayMs = 2000 * 2 ** retryCountRef.current;
          retryCountRef.current += 1;
          retryTimerRef.current = setTimeout(() => {
            void attemptRecovery();
          }, delayMs);
        }
      } finally {
        inFlightRef.current = false;
      }
    };

    if (succeededForUserRef.current !== user.id) {
      void attemptRecovery();
    }

    const appStateSub = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'active' && succeededForUserRef.current !== user.id) {
          void attemptRecovery();
        }
      }
    );

    let cleanupSocket: (() => void) | undefined;
    void (async () => {
      const sock = await getConnectedSocket();
      if (!sock || !mounted) return;
      const onConnect = () => {
        if (succeededForUserRef.current !== user.id) {
          void attemptRecovery();
        }
      };
      sock.on('connect', onConnect);
      cleanupSocket = () => sock.off('connect', onConnect);
    })();

    return () => {
      mounted = false;
      appStateSub.remove();
      cleanupSocket?.();
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [enabled, isAuthenticated, navigateOnce, user?.id]);
}
