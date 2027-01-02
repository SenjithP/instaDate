import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../context/AuthContext';
import { HockeyWarmup } from '../../../components/games/hockey/HockeyWarmup';
import { TowerSetup } from '../../../components/games/tower/TowerSetup';
import { DuelSetup } from '../../../components/games/duel/DuelSetup';
import { DrawSetup } from '../../../components/games/draw/DrawSetup';
import { CanvasSetup } from '../../../components/games/canvas/CanvasSetup';
import { FourSetup } from '../../../components/games/four/FourSetup';
import { DiceSetup } from '../../../components/games/dice/DiceSetup';
import type { FourPower } from '../../../hooks/useFourInARow';
import {
  gamesApi,
  type GameParticipantRecord,
  type GameSessionRecord,
} from '../../../services/games';
import { getConnectedSocket } from '../../../services/socketClient';
import { colors, fonts } from '../../../theme/tokens';

export default function GameLobbyScreen() {
  const insets = useSafeAreaInsets();
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { user } = useAuth();

  const [session, setSession] = useState<GameSessionRecord | null>(null);
  const [participants, setParticipants] = useState<GameParticipantRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [startSignal, setStartSignal] = useState<string | null>(null);
  const [selectedFourPower, setSelectedFourPower] = useState<FourPower | null>(null);

  const syncLobby = useCallback(async () => {
    if (!sessionId) {
      setLoadError('Missing game session identifier.');
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setLoadError(null);
      const [joined, parts] = await Promise.all([
        gamesApi.joinSession(String(sessionId)),
        gamesApi.getParticipants(String(sessionId)),
      ]);
      setSession(joined.session);
      setParticipants(parts);
      const savedPowers = (
        joined.session as { fourSelectedPowers?: Record<string, FourPower> }
      ).fourSelectedPowers;
      if (joined.session.gameId === 'G68' && user?.id && savedPowers?.[user.id]) {
        setSelectedFourPower(savedPowers[user.id]!);
      }
      if (joined.session.status === 'ACTIVE') {
        router.replace(`/play/session/${joined.session.id}` as never);
      } else if (joined.session.status === 'PAUSED') {
        router.replace(`/play/paused/${joined.session.id}` as never);
      } else if (
        joined.session.status === 'COMPLETED' ||
        joined.session.status === 'ABANDONED'
      ) {
        router.replace(`/play/result/${joined.session.id}` as never);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Could not join game lobby'
      );
    } finally {
      setLoading(false);
    }
  }, [sessionId, user?.id]);

  useEffect(() => {
    void syncLobby();
  }, [syncLobby]);

  useEffect(() => {
    let mounted = true;
    let cleanup: (() => void) | undefined;
    void (async () => {
      const sock = await getConnectedSocket();
      if (!sock || !mounted || !sessionId) return;
      sock.emit('game:join', { sessionId });

      const onSync = (payload: {
        session?: GameSessionRecord;
        participants?: GameParticipantRecord[];
      }) => {
        if (!payload?.session || payload.session.id !== sessionId) return;
        setSession(payload.session);
        if (payload.participants) {
          setParticipants(payload.participants);
        }
        if (payload.session.status === 'ACTIVE') {
          router.replace(`/play/session/${payload.session.id}` as never);
        }
      };

      const onEnded = (payload: { sessionId?: string }) => {
        if (payload?.sessionId === sessionId) {
          router.replace(`/play/result/${sessionId}` as never);
        }
      };

      const onStarted = (payload: { sessionId?: string; gameId?: string }) => {
        if (payload?.sessionId === sessionId) {
          const msg =
            payload.gameId === 'G68' || session?.gameId === 'G68'
              ? 'Both players ready — Starting Four in a Row!'
                : payload.gameId === 'G67' || session?.gameId === 'G67'
                  ? 'Both players ready — Starting Pass-the-Canvas!'
                  : payload.gameId === 'G69' || session?.gameId === 'G69'
                    ? 'Both players ready — Hide Your Coffee Cups!'
                    : 'Both players ready — Starting First Serve!';
          setStartSignal(msg);
          router.replace(`/play/session/${sessionId}` as never);
        }
      };

      sock.on('game:state_sync', onSync);
      sock.on('game:started', onStarted);
      sock.on('game:ended', onEnded);
      cleanup = () => {
        sock.off('game:state_sync', onSync);
        sock.off('game:started', onStarted);
        sock.off('game:ended', onEnded);
      };
    })();
    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [sessionId, user?.id]);

  const myParticipant = participants.find((p) => p.userId === user?.id);
  const amReady = myParticipant?.status === 'READY' || myParticipant?.status === 'PLAYING';

  const handleToggleReady = async () => {
    if (!session || busy) return;
    if (session.gameId === 'G68' && !amReady && !selectedFourPower) {
      Alert.alert('Choose a power', 'Select Remove Piece or Block Column before marking Ready.');
      return;
    }
    try {
      setBusy(true);
      const res = await gamesApi.setReady(
        session.id,
        !amReady,
        session.gameId === 'G68' && !amReady ? selectedFourPower ?? undefined : undefined
      );
      setSession(res.session);
      setParticipants(res.participants);
      if (res.session.status === 'ACTIVE') {
        router.replace(`/play/session/${res.session.id}` as never);
      }
    } catch (err) {
      Alert.alert(
        'Could not update readiness',
        err instanceof Error ? err.message : 'Please try again'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!session || busy) return;
    try {
      setBusy(true);
      await gamesApi.leaveSession(session.id);
      router.replace(`/chat/${encodeURIComponent(session.matchId)}` as never);
    } catch (err) {
      Alert.alert(
        'Could not leave lobby',
        err instanceof Error ? err.message : 'Please try again'
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (loadError || !session) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>LOBBY UNAVAILABLE</Text>
          <Text style={styles.title}>Could Not Join Lobby</Text>
          <Text style={styles.subtitle}>
            {loadError ?? 'This game session may have expired or is no longer available.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void syncLobby()}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Retry</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>Back</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.replace(
                session?.matchId
                  ? (`/chat/${encodeURIComponent(session.matchId)}` as never)
                  : ('/(tabs)' as never)
              )
            }
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>Return to Chat</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>GAME LOBBY • {session.mode}</Text>
        <Text style={styles.title}>Game {session.gameId}</Text>
        <Text style={styles.subtitle}>
          Both players must confirm Ready before the game starts.
        </Text>

        <View style={styles.playersBox}>
          {participants.map((p) => (
            <View key={p.id} style={styles.playerRow}>
              <Text style={styles.playerLabel}>
                {p.userId === user?.id ? 'You' : 'Match'} ({p.role})
              </Text>
              <Text
                style={[
                  styles.playerStatus,
                  (p.status === 'READY' || p.status === 'PLAYING') &&
                    styles.playerReady,
                ]}
              >
                {p.status}
              </Text>
            </View>
          ))}
        </View>

        {session.gameId === 'G63' && <HockeyWarmup />}
        {session.gameId === 'G64' && (
          <TowerSetup hostId={session.hostId} userId={user?.id} />
        )}
        {session.gameId === 'G65' && <DuelSetup />}
        {session.gameId === 'G66' && (
          <DrawSetup hostId={session.hostId} userId={user?.id} />
        )}
        {session.gameId === 'G67' && (
          <CanvasSetup hostId={session.hostId} userId={user?.id} />
        )}
        {session.gameId === 'G68' && (
          <FourSetup
            selectedPower={selectedFourPower}
            onSelectPower={setSelectedFourPower}
            disabled={busy || amReady}
            hostId={session.hostId}
            userId={user?.id}
          />
        )}
        {session.gameId === 'G69' && (
          <Text style={styles.subtitle}>
            Hide 3 coffee cups on your private 4×4 grid once both players are ready! Your cups stay strictly hidden from your match.
          </Text>
        )}
        {session.gameId === 'G70' && (
          <DiceSetup hostId={session.hostId} userId={user?.id} />
        )}

        {startSignal && (
          <Text style={styles.playerReady} testID="lobby-start-signal">
            {startSignal}
          </Text>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={busy || (session.gameId === 'G68' && !amReady && !selectedFourPower)}
          onPress={() => void handleToggleReady()}
          style={[
            styles.primaryBtn,
            session.gameId === 'G68' && !amReady && !selectedFourPower && { opacity: 0.5 },
          ]}
        >
          <Text style={styles.primaryBtnText}>
            {amReady ? 'Waiting for Match (Tap to Unready)' : "I'm Ready"}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleLeave()}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryBtnText}>Cancel & Return to Chat</Text>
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
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: {
    padding: 22,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 14,
  },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  title: { fontFamily: fonts.extraBold, fontSize: 24, color: colors.textPrimary },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary },
  playersBox: { gap: 8, paddingVertical: 6 },
  playerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FBF8FF',
  },
  playerLabel: { fontFamily: fonts.bold, fontSize: 14, color: colors.textPrimary },
  playerStatus: { fontFamily: fonts.bold, fontSize: 13, color: colors.textSecondary },
  playerReady: { color: colors.success },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: fonts.bold, fontSize: 15, color: '#FFFFFF' },
  secondaryBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
  },
  secondaryBtnText: { fontFamily: fonts.bold, fontSize: 14, color: colors.textPrimary },
});
