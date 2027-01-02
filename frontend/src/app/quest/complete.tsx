import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuestSession } from '../../hooks/useQuestSession';
import { questsApi } from '../../services/quests';
import { colors, fonts } from '../../theme/tokens';

export default function QuestCompletionScreen() {
  const insets = useSafeAreaInsets();
  const { huntId } = useLocalSearchParams<{ huntId?: string }>();
  const { hunt, setHunt, loading, error, refresh } = useQuestSession(huntId);
  const [busy, setBusy] = useState(false);

  if (loading && !hunt) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (error || !hunt) {
    return (
      <View style={[styles.container, styles.center, { padding: 20 }]}>
        <Text style={styles.errorText}>{error ?? 'Hunt not found'}</Text>
        <Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.primaryBtn}>
          <Text style={styles.primaryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const handleAction = async (
    action: 'COMPLETE' | 'MEET_NORMALLY' | 'END_SAFELY'
  ) => {
    try {
      setBusy(true);
      const res = await questsApi.completeHunt(hunt.id, action);
      setHunt(res.hunt);
      if (action === 'MEET_NORMALLY') {
        router.replace(
          `/plan-date?matchId=${encodeURIComponent(hunt.matchId)}` as never
        );
      } else if (action === 'END_SAFELY') {
        router.replace(`/chat/${encodeURIComponent(hunt.matchId)}` as never);
      } else {
        router.replace('/play' as never);
      }
    } catch (err) {
      Alert.alert('Action failed', err instanceof Error ? err.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { paddingTop: insets.top + 16 }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.card}>
        <Text style={styles.eyebrow}>2.028 • QUEST COMPLETION</Text>
        <Text style={styles.title}>
          {hunt.status === 'COMPLETED'
            ? 'Treasure Hunt Complete!'
            : 'Finish Your Treasure Hunt'}
        </Text>
        <Text style={styles.subtitle}>
          Choose how you would like to wrap up: finish the hunt, switch to a normal date plan, or report safely.
        </Text>

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleAction('COMPLETE')}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>Finish Treasure Hunt</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleAction('MEET_NORMALLY')}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Meet Normally (Plan a Date)</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleAction('END_SAFELY')}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>End Safely & Return to Chat</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push(
              `/play/unsafe-clue?matchId=${encodeURIComponent(hunt.matchId)}` as never
            )
          }
          style={styles.dangerBtn}
        >
          <Text style={styles.dangerText}>Report Safety Concern</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvasBase },
  content: { padding: 20, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  card: {
    padding: 20,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 12,
  },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  title: { fontFamily: fonts.extraBold, fontSize: 22, color: colors.textPrimary },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary },
  errorText: { fontFamily: fonts.bold, color: colors.error },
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
  dangerBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.error,
    alignItems: 'center',
  },
  dangerText: { fontFamily: fonts.bold, color: colors.error, fontSize: 14 },
});
