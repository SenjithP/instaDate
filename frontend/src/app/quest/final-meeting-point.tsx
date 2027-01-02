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
import { useAuth } from '../../context/AuthContext';
import { useQuestSession } from '../../hooks/useQuestSession';
import { questsApi } from '../../services/quests';
import { colors, fonts } from '../../theme/tokens';

export default function FinalMeetingPointScreen() {
  const insets = useSafeAreaInsets();
  const { huntId } = useLocalSearchParams<{ huntId?: string }>();
  const { user } = useAuth();
  const { hunt, setHunt, loading, error, refresh, isTerminal } =
    useQuestSession(huntId);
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

  if (isTerminal && hunt) {
    return (
      <View style={[styles.container, styles.center, { padding: 20 }]}>
        <Text style={styles.title}>Hunt Ended ({hunt.status})</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.replace(`/chat/${encodeURIComponent(hunt.matchId)}` as never)
          }
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>Return to Chat</Text>
        </Pressable>
      </View>
    );
  }

  const handleWithdraw = async () => {
    try {
      setBusy(true);
      const res = await questsApi.withdrawHunt(hunt.id, 'STOPPED_AT_REVEAL');
      router.replace(`/chat/${encodeURIComponent(res.hunt.matchId)}` as never);
    } catch (err) {
      Alert.alert('Could not exit', err instanceof Error ? err.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  const myConsent = Boolean(
    user?.id && hunt.finalMeetingPoint.consentByUser?.[user.id]
  );

  const handleConsent = async (consent: boolean) => {
    try {
      setBusy(true);
      const res = await questsApi.consentFinalMeeting(hunt.id, consent);
      setHunt(res.hunt);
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
        <Text style={styles.eyebrow}>2.027 • FINAL MEETING POINT</Text>
        <Text style={styles.title}>Mutual Meeting Point Reveal</Text>
        <Text style={styles.subtitle}>
          PurpleFlag never tracks either person. The agreed public meeting spot is revealed only after both of you consent.
        </Text>

        {hunt.finalMeetingPoint.revealed ? (
          <View style={styles.revealBox} testID="final-meeting-reveal-card">
            <Text
              style={styles.revealTitle}
              testID="final-meeting-revealed-venue"
            >
              {hunt.finalMeetingPoint.venueName}
            </Text>
            <Text style={styles.subtitle}>{hunt.finalMeetingPoint.notes}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.replace(
                  `/quest/complete?huntId=${encodeURIComponent(hunt.id)}` as never
                )
              }
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryText}>Continue to Completion</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy || myConsent}
              onPress={() => void handleConsent(true)}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryText}>
                {myConsent
                  ? 'Waiting for Match Consent...'
                  : 'Consent to Reveal Public Meeting Spot'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleConsent(false)}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryText}>Keep Private / Decline</Text>
            </Pressable>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleWithdraw()}
          style={[styles.secondaryBtn, { borderColor: colors.error }]}
        >
          <Text style={[styles.secondaryText, { color: colors.error }]}>
            Stop / Withdraw Hunt
          </Text>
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
  revealBox: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: '#F3E8FF',
    gap: 10,
  },
  revealTitle: { fontFamily: fonts.extraBold, fontSize: 18, color: colors.brandPrimary },
  actions: { gap: 10 },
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
});
