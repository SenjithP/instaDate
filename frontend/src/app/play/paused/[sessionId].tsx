import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gamesApi, type GameSessionRecord } from '../../../services/games';
import { getConnectedSocket } from '../../../services/socketClient';
import { colors, fonts } from '../../../theme/tokens';

export default function GamePausedScreen() {
  const insets = useSafeAreaInsets();
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();

  const [session, setSession] = useState<GameSessionRecord | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isDisconnectPause = Boolean(
    session?.disconnectedUserId || session?.graceEndsAt
  );

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    void (async () => {
      try {
        setLoadError(null);
        const res = await gamesApi.getSessionStatus(String(sessionId));
        if (!active) return;
        setSession(res.session);
        if (res.session.graceEndsAt) {
          setRemainingSec(
            Math.max(
              0,
              Math.ceil(
                (new Date(res.session.graceEndsAt).getTime() - Date.now()) / 1000
              )
            )
          );
        } else {
          setRemainingSec(0);
        }
        if (res.session.status === 'ACTIVE') {
          router.replace(`/play/session/${res.session.id}` as never);
        } else if (
          res.session.status === 'ABANDONED' ||
          res.session.status === 'COMPLETED'
        ) {
          router.replace(`/play/result/${res.session.id}` as never);
        }
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load paused session'
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [sessionId]);

  useEffect(() => {
    if (!isDisconnectPause || !session?.graceEndsAt) return;
    const t = setInterval(() => {
      setRemainingSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [isDisconnectPause, session?.graceEndsAt]);

  useEffect(() => {
    if (!sessionId) return;
    let mounted = true;
    let cleanup: (() => void) | undefined;
    void (async () => {
      const sock = await getConnectedSocket();
      if (!sock || !mounted) return;
      const onSync = (payload: { session?: GameSessionRecord }) => {
        if (payload?.session?.id === sessionId && payload.session.status === 'ACTIVE') {
          router.replace(`/play/session/${sessionId}` as never);
        }
      };
      const onEnded = (payload: { sessionId?: string }) => {
        if (payload?.sessionId === sessionId) {
          router.replace(`/play/result/${sessionId}` as never);
        }
      };
      sock.on('game:state_sync', onSync);
      sock.on('game:ended', onEnded);
      cleanup = () => {
        sock.off('game:state_sync', onSync);
        sock.off('game:ended', onEnded);
      };
    })();
    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [sessionId]);

  const handleResume = async () => {
    if (!sessionId || busy) return;
    try {
      setBusy(true);
      const res = await gamesApi.resumeSession(String(sessionId));
      if (res.session.status === 'ACTIVE') {
        router.replace(`/play/session/${res.session.id}` as never);
      } else {
        setSession(res.session);
      }
    } catch (err) {
      Alert.alert(
        'Cannot resume',
        err instanceof Error ? err.message : 'Session may have ended'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExit = async () => {
    if (!sessionId || busy) return;
    try {
      setBusy(true);
      const res = await gamesApi.leaveSession(String(sessionId));
      router.replace(`/chat/${encodeURIComponent(res.session.matchId)}` as never);
    } catch {
      router.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
      <View style={styles.card}>
        {isDisconnectPause && (
          <ActivityIndicator size="large" color={colors.brandPrimary} />
        )}
        <Text style={styles.title}>Game Paused</Text>
        <Text style={styles.subtitle}>
          {loadError
            ? loadError
            : isDisconnectPause
              ? `Waiting for reconnection. Grace window remaining: ${remainingSec}s`
              : 'Game paused manually. Tap Resume Game when you are both ready to continue.'}
        </Text>
        {session && (
          <Text style={styles.meta}>
            Game {session.gameId} • Round {session.currentRound}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleResume()}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>Resume Game</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleExit()}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Exit to Chat</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvasBase,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  card: {
    padding: 24,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
    gap: 12,
  },
  title: { fontFamily: fonts.extraBold, fontSize: 22, color: colors.textPrimary },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  meta: { fontFamily: fonts.bold, fontSize: 13, color: colors.brandPrimary },
  primaryBtn: {
    width: '100%',
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 15 },
  secondaryBtn: {
    width: '100%',
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bold, color: colors.textPrimary, fontSize: 14 },
});
