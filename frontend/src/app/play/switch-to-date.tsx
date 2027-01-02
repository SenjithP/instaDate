import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gamesApi } from '../../services/games';
import { colors, fonts } from '../../theme/tokens';

export default function SwitchToNormalDateScreen() {
  const insets = useSafeAreaInsets();
  const { matchId, sessionId } = useLocalSearchParams<{
    matchId?: string;
    sessionId?: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleProceedToDatePlanner = async () => {
    try {
      setBusy(true);
      setError(null);
      if (sessionId) {
        await gamesApi.leaveSession(sessionId);
      }
      router.replace(
        `/plan-date${matchId ? `?matchId=${encodeURIComponent(matchId)}` : ''}` as never
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not end the active game. Please retry before opening Date Planner.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>SWITCH TO NORMAL DATE</Text>
        <Text style={styles.title}>Review Your Plan First</Text>
        <Text style={styles.body}>
          Switching ends the current game cleanly and opens the normal Date Planner so you can review a public place and time before sending any invitation. Nothing is sent automatically.
        </Text>

        {error && <Text style={styles.errorText}>{error}</Text>}

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleProceedToDatePlanner()}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>
            {error ? 'Retry End Game & Open Date Planner' : 'Review Date Plan'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Keep Current Screen</Text>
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
    padding: 22,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 12,
  },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  title: { fontFamily: fonts.extraBold, fontSize: 22, color: colors.textPrimary },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 21,
  },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 15 },
  secondaryBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bold, color: colors.textPrimary, fontSize: 14 },
  errorText: { fontFamily: fonts.bold, color: colors.error, fontSize: 13 },
});
