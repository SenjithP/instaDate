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
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useQuestSession } from '../../hooks/useQuestSession';
import { questsApi } from '../../services/quests';
import { colors, fonts } from '../../theme/tokens';

export default function ClueReviewScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { huntId } = useLocalSearchParams<{ huntId?: string }>();
  const { hunt, setHunt, loading, error, refresh, isTerminal } =
    useQuestSession(huntId);

  useEffect(() => {
    if (hunt?.status === 'FINAL_MEETING') {
      router.replace(
        `/quest/final-meeting-point?huntId=${encodeURIComponent(hunt.id)}` as never
      );
    }
  }, [hunt]);
  const [editedTextByClue, setEditedTextByClue] = useState<Record<string, string>>(
    {}
  );
  const [editedLandmarkByClue, setEditedLandmarkByClue] = useState<
    Record<string, string>
  >({});
  const [editedHintByClue, setEditedHintByClue] = useState<Record<string, string>>(
    {}
  );
  const [editedPhotoUrlByClue, setEditedPhotoUrlByClue] = useState<
    Record<string, string>
  >({});
  const [clearPhotoByClue, setClearPhotoByClue] = useState<
    Record<string, boolean>
  >({});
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
      const res = await questsApi.withdrawHunt(hunt.id, 'STOPPED_IN_REVIEW');
      router.replace(`/chat/${encodeURIComponent(res.hunt.matchId)}` as never);
    } catch (err) {
      Alert.alert('Could not exit', err instanceof Error ? err.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (
    clueId: string,
    action: 'APPROVE' | 'REJECT' | 'PUBLISH' | 'EDIT_RESUBMIT'
  ) => {
    try {
      setBusy(true);
      const targetClue = hunt?.clues.find((item) => item.id === clueId);
      const clearPhoto = Boolean(clearPhotoByClue[clueId]);
      const editedPhoto = editedPhotoUrlByClue[clueId];
      const res = await questsApi.reviewClue(hunt.id, clueId, {
        action,
        ...(action === 'EDIT_RESUBMIT'
          ? {
              clueText: editedTextByClue[clueId] ?? targetClue?.clueText ?? '',
              publicLandmark:
                editedLandmarkByClue[clueId] ?? targetClue?.publicLandmark ?? '',
              hint: editedHintByClue[clueId] ?? targetClue?.hint ?? '',
              ...(clearPhoto
                ? { clearPhoto: true }
                : editedPhoto !== undefined && editedPhoto.trim().length > 0
                  ? { photoUrl: editedPhoto.trim() }
                  : {}),
            }
          : {}),
      });
      setHunt(res.hunt);
      if (action === 'EDIT_RESUBMIT') {
        setClearPhotoByClue((prev) => ({ ...prev, [clueId]: false }));
      }
    } catch (err) {
      Alert.alert(
        'Review action failed',
        err instanceof Error ? err.message : 'Please try again'
      );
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
        <Text style={styles.eyebrow}>2.024 • CLUE REVIEW & MODERATION</Text>
        <Text style={styles.title}>
          {hunt.myRole === 'EXPLORER'
            ? 'Photo Clue Safety Review'
            : 'Review & Publish Clues'}
        </Text>
        <Text style={styles.subtitle}>
          {hunt.myRole === 'EXPLORER'
            ? 'Approve or reject pending photo clues for safety. Clue text and landmarks remain hidden until unlocked.'
            : 'Only APPROVED public clues can be published. Rejected clues can be edited and resubmitted.'}
        </Text>

        {hunt.clues
          .filter(
            (c) =>
              hunt.myRole !== 'EXPLORER' ||
              c.moderationStatus === 'PENDING_REVIEW'
          )
          .map((c) => (
          <View key={c.id} style={styles.clueCard}>
            <Text style={styles.clueMeta}>
              Clue #{c.order + 1} • {c.moderationStatus}
            </Text>
            <Text style={styles.clueText}>
              {c.moderationStatus === 'PENDING_REVIEW' &&
              hunt.myRole === 'EXPLORER'
                ? 'Photo safety review — clue details stay hidden until unlocked.'
                : c.clueText}
            </Text>
            {c.photoUrl ? (
              <Image
                source={{ uri: c.photoUrl }}
                style={{ width: '100%', height: 140, borderRadius: 10 }}
              />
            ) : null}
            {c.rejectionReason && (
              <Text style={styles.errorText}>{c.rejectionReason}</Text>
            )}

            {c.moderationStatus === 'PENDING_REVIEW' && (
              <View style={styles.editBox}>
                {c.authorId !== user?.id ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => void handleAction(c.id, 'APPROVE')}
                      style={styles.primaryBtn}
                    >
                      <Text style={styles.primaryText}>Approve Clue</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => void handleAction(c.id, 'REJECT')}
                      style={[styles.secondaryBtn, { borderColor: colors.error }]}
                    >
                      <Text style={[styles.secondaryText, { color: colors.error }]}>
                        Reject Clue
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <Text style={styles.subtitle}>
                    Waiting for your match to review and approve this photo clue.
                  </Text>
                )}
              </View>
            )}

            {c.moderationStatus === 'REJECTED' && c.authorId === user?.id && (
              <View style={styles.editBox}>
                <TextInput
                  value={editedTextByClue[c.id] ?? c.clueText}
                  onChangeText={(txt) =>
                    setEditedTextByClue((prev) => ({ ...prev, [c.id]: txt }))
                  }
                  placeholder="Edit clue safely..."
                  style={styles.input}
                />
                <TextInput
                  value={editedLandmarkByClue[c.id] ?? c.publicLandmark ?? ''}
                  onChangeText={(txt) =>
                    setEditedLandmarkByClue((prev) => ({ ...prev, [c.id]: txt }))
                  }
                  placeholder="Edit public landmark..."
                  style={styles.input}
                />
                <TextInput
                  value={editedHintByClue[c.id] ?? c.hint ?? ''}
                  onChangeText={(txt) =>
                    setEditedHintByClue((prev) => ({ ...prev, [c.id]: txt }))
                  }
                  placeholder="Edit hint (optional)..."
                  style={styles.input}
                />
                <TextInput
                  value={
                    clearPhotoByClue[c.id]
                      ? ''
                      : (editedPhotoUrlByClue[c.id] ?? c.photoUrl ?? '')
                  }
                  onChangeText={(txt) => {
                    setClearPhotoByClue((prev) => ({ ...prev, [c.id]: false }));
                    setEditedPhotoUrlByClue((prev) => ({ ...prev, [c.id]: txt }));
                  }}
                  placeholder="Edit photo URL (optional)..."
                  style={styles.input}
                />
                {(Boolean(c.photoUrl) ||
                  Boolean(editedPhotoUrlByClue[c.id]) ||
                  Boolean(clearPhotoByClue[c.id])) && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() =>
                      setClearPhotoByClue((prev) => ({
                        ...prev,
                        [c.id]: !prev[c.id],
                      }))
                    }
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryText}>
                      {clearPhotoByClue[c.id]
                        ? 'Photo Will Be Removed (Tap to Undo)'
                        : 'Remove Photo'}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void handleAction(c.id, 'EDIT_RESUBMIT')}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryText}>Edit & Resubmit</Text>
                </Pressable>
              </View>
            )}

            {c.moderationStatus === 'APPROVED' && c.authorId === user?.id && (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleAction(c.id, 'PUBLISH')}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryText}>Publish Clue</Text>
              </Pressable>
            )}
          </View>
        ))}

        {hunt.status === 'IN_PROGRESS' && (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.replace(
                `/quest/hunt-progress?huntId=${encodeURIComponent(hunt.id)}` as never
              )
            }
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryText}>Open Hunt Progress</Text>
          </Pressable>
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
  clueCard: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FBF8FF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 8,
  },
  clueMeta: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  clueText: { fontFamily: fonts.medium, fontSize: 14, color: colors.textPrimary },
  editBox: { gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#FFFFFF',
  },
  errorText: { fontFamily: fonts.bold, color: colors.error, fontSize: 12 },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 14 },
  secondaryBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bold, color: colors.textPrimary, fontSize: 14 },
});
