import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { datingApi } from '../../services/datingApi';
import { colors, fonts } from '../../theme/tokens';

interface GameSafetyActionsProps {
  sessionId?: string;
  matchId: string;
  peerId?: string;
  onExitGame?: () => void;
  onRetry?: () => void;
}

export function GameSafetyActions({
  sessionId,
  matchId,
  peerId,
  onExitGame,
  onRetry,
}: GameSafetyActionsProps) {
  const [blocking, setBlocking] = useState(false);

  const handleBlockPlayer = async () => {
    if (blocking) return;
    try {
      setBlocking(true);
      let targetUserId = peerId;
      if (!targetUserId) {
        const matchesRes = await datingApi.getMatches();
        const found = [...matchesRes.activeMatches, ...matchesRes.confirmedDates].find(
          (m) => m.id === matchId
        );
        targetUserId = found?.peer?.id;
      }
      if (!targetUserId) {
        Alert.alert('Unable to block', 'Could not resolve match participant.');
        return;
      }
      await datingApi.blockUser({
        targetUserId,
        reason: 'Blocked from live game safety controls',
      });
      router.replace('/(tabs)/chats' as never);
    } catch (err) {
      Alert.alert(
        'Could not block user',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setBlocking(false);
    }
  };

  return (
    <View style={styles.container}>
      {onRetry && (
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={styles.pillBtn}
        >
          <Text style={styles.pillText}>Retry</Text>
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push(
            `/play/switch-to-date?matchId=${encodeURIComponent(matchId)}${
              sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''
            }` as never
          )
        }
        style={styles.pillBtn}
      >
        <Text style={styles.pillText}>Switch to Date</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push(
            `/play/unsafe-clue?matchId=${encodeURIComponent(matchId)}${
              sessionId ? `&sessionId=${encodeURIComponent(sessionId)}` : ''
            }` as never
          )
        }
        style={styles.dangerPillBtn}
      >
        <Text style={styles.dangerPillText}>Report / Unsafe</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={blocking}
        onPress={() => void handleBlockPlayer()}
        style={styles.dangerPillBtn}
      >
        <Text style={styles.dangerPillText}>
          {blocking ? 'Blocking...' : 'Block'}
        </Text>
      </Pressable>
      {onExitGame && (
        <Pressable
          accessibilityRole="button"
          onPress={onExitGame}
          style={styles.dangerPillBtn}
        >
          <Text style={styles.dangerPillText}>Stop Game</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 8,
  },
  pillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#F3E8FF',
  },
  pillText: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  dangerPillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFF1F2',
  },
  dangerPillText: { fontFamily: fonts.bold, fontSize: 12, color: colors.error },
});
