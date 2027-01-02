import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QrCodeBadge } from '../../components/quests/QrCodeBadge';
import { useQuestSession } from '../../hooks/useQuestSession';
import { questsApi } from '../../services/quests';
import { colors, fonts } from '../../theme/tokens';

export default function HuntProgressScreen() {
  const insets = useSafeAreaInsets();
  const { huntId } = useLocalSearchParams<{ huntId?: string }>();
  const { hunt, setHunt, loading, error, refresh, isTerminal } =
    useQuestSession(huntId);
  const [remainingSec, setRemainingSec] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recoveredCreds, setRecoveredCreds] = useState<{
    clueId: string;
    order: number;
    qrToken: string;
    accessibleCode: string;
  } | null>(null);

  useEffect(() => {
    if (!hunt?.expiresAt) return;
    const updateTimer = () => {
      setRemainingSec(
        Math.max(
          0,
          Math.ceil((new Date(hunt.expiresAt).getTime() - Date.now()) / 1000)
        )
      );
    };
    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [hunt?.expiresAt]);

  useEffect(() => {
    if (!hunt) return;
    if (hunt.status === 'FINAL_MEETING') {
      router.replace(
        `/quest/final-meeting-point?huntId=${encodeURIComponent(hunt.id)}` as never
      );
    } else if (hunt.status === 'COMPLETED') {
      router.replace(
        `/quest/complete?huntId=${encodeURIComponent(hunt.id)}` as never
      );
    }
  }, [hunt]);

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

  const publishedClues = hunt.clues.filter(
    (c) => c.moderationStatus === 'PUBLISHED'
  );
  const pendingReviewClues = hunt.clues.filter(
    (c) => c.moderationStatus === 'PENDING_REVIEW'
  );
  const unfinishedClues = hunt.clues.filter((c) => !c.isCompleted);
  const completedCount = publishedClues.filter((c) => c.isCompleted).length;
  const activeClue =
    publishedClues.find((c) => c.isUnlocked && !c.isCompleted) ?? null;

  const handleRecoverCredentials = async (clueId: string, order: number) => {
    if (busy) return;
    try {
      setBusy(true);
      const creds = await questsApi.getClueCredentials(hunt.id, clueId);
      setRecoveredCreds({
        clueId,
        order,
        qrToken: creds.qrToken,
        accessibleCode: creds.accessibleCode,
      });
    } catch (err) {
      Alert.alert(
        'Could not retrieve credentials',
        err instanceof Error ? err.message : 'Please try again'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    try {
      setBusy(true);
      const res = await questsApi.withdrawHunt(hunt.id, 'USER_STOPPED');
      setHunt(res.hunt);
      router.replace(`/chat/${encodeURIComponent(hunt.matchId)}` as never);
    } catch (err) {
      Alert.alert('Could not stop hunt', err instanceof Error ? err.message : 'Try again');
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
        <Text style={styles.eyebrow}>2.025 • HUNT PROGRESS ({hunt.status})</Text>
        <Text style={styles.title}>{hunt.areaProposal.venueName}</Text>
        <Text style={styles.meta}>
          Progress: {completedCount}/{publishedClues.length} clues • Time left:{' '}
          {Math.floor(remainingSec / 60)}m {remainingSec % 60}s
        </Text>

        {activeClue ? (
          <View style={styles.clueBox}>
            <Text style={styles.clueLabel}>
              Current Clue (#{activeClue.order + 1} • {activeClue.publicLandmark})
            </Text>
            <Text style={styles.clueText}>{activeClue.clueText}</Text>
            {activeClue.photoUrl ? (
              <Image
                source={{ uri: activeClue.photoUrl }}
                style={{ width: '100%', height: 150, borderRadius: 10 }}
              />
            ) : null}
            {activeClue.hint ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowHint((v) => !v)}
                style={styles.linkBtn}
              >
                <Text style={styles.linkText}>
                  {showHint ? `Hint: ${activeClue.hint}` : 'Show Hint'}
                </Text>
              </Pressable>
            ) : null}

            {hunt.myRole === 'EXPLORER' && (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push(
                    `/quest/checkpoint?huntId=${encodeURIComponent(hunt.id)}&clueId=${encodeURIComponent(activeClue.id)}` as never
                  )
                }
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryText}>Verify Checkpoint</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <Text style={styles.meta}>
            Waiting for published clues or next stage transition...
          </Text>
        )}

        {hunt.myRole === 'EXPLORER' && pendingReviewClues.length > 0 && (
          <View style={styles.clueBox}>
            <Text style={styles.clueLabel}>
              Pending Photo Clue Review ({pendingReviewClues.length})
            </Text>
            <Text style={styles.meta}>
              Your match submitted a photo clue that needs your safety approval before it can be published.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push(
                  `/quest/clue-review?huntId=${encodeURIComponent(hunt.id)}` as never
                )
              }
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryText}>Review Pending Photo Clues</Text>
            </Pressable>
          </View>
        )}

        {hunt.myRole === 'TREASURE' && (
          <View style={styles.clueBox}>
            <Text style={styles.clueLabel}>
              Checkpoint Credentials & Clue Controls
            </Text>
            {unfinishedClues.map((c) => (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleRecoverCredentials(c.id, c.order)}
                style={styles.linkBtn}
              >
                <Text style={styles.linkText}>
                  Show / Regenerate QR & Code (#{c.order + 1} • {c.publicLandmark})
                </Text>
              </Pressable>
            ))}
            {recoveredCreds && (
              <View style={{ alignItems: 'center', gap: 8, paddingTop: 6 }}>
                <Text style={styles.meta}>
                  Clue #{recoveredCreds.order + 1} Accessible Code:{' '}
                  {recoveredCreds.accessibleCode}
                </Text>
                <QrCodeBadge value={recoveredCreds.qrToken} />
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push(
                  `/quest/clue-editor?huntId=${encodeURIComponent(hunt.id)}` as never
                )
              }
              style={styles.linkBtn}
            >
              <Text style={styles.linkText}>Manage Clues in Editor</Text>
            </Pressable>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleStop()}
          style={styles.dangerBtn}
        >
          <Text style={styles.dangerText}>Stop / Withdraw Hunt</Text>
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
  meta: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  clueBox: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FBF8FF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 10,
  },
  clueLabel: { fontFamily: fonts.bold, fontSize: 13, color: colors.brandPrimary },
  clueText: { fontFamily: fonts.medium, fontSize: 15, color: colors.textPrimary },
  linkBtn: { paddingVertical: 4 },
  linkText: { fontFamily: fonts.bold, fontSize: 13, color: colors.brandSecondary },
  errorText: { fontFamily: fonts.bold, color: colors.error },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 15 },
  dangerBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.error,
    alignItems: 'center',
  },
  dangerText: { fontFamily: fonts.bold, color: colors.error, fontSize: 14 },
});
