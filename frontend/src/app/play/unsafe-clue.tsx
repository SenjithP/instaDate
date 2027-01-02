import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gamesApi } from '../../services/games';
import { colors, fonts } from '../../theme/tokens';

export default function UnsafeClueScreen() {
  const insets = useSafeAreaInsets();
  const { matchId, sessionId, clueText: initialClue } = useLocalSearchParams<{
    matchId?: string;
    sessionId?: string;
    clueText?: string;
  }>();
  const [notes, setNotes] = useState('');
  const [replacementClue, setReplacementClue] = useState('');
  const [reportId, setReportId] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleStopGame = async () => {
    try {
      setBusy(true);
      setError(null);
      await gamesApi.recoverUnsafeClue({
        ...(sessionId ? { sessionId } : {}),
        ...(matchId ? { matchId } : {}),
        action: 'STOP_GAME',
      });
      if (matchId) {
        router.replace(`/chat/${encodeURIComponent(matchId)}` as never);
      } else {
        router.replace('/(tabs)/chats' as never);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please try again';
      setError(msg);
      Alert.alert('Could not stop game', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleReport = async () => {
    try {
      setBusy(true);
      setError(null);
      const res = await gamesApi.reportUnsafeClue({
        ...(sessionId ? { sessionId } : {}),
        ...(matchId ? { matchId } : {}),
        clueText:
          initialClue?.trim() ||
          notes.trim() ||
          'Unsafe or person-tracking clue flagged',
        ...(notes.trim() ? { reason: notes.trim() } : {}),
      });
      setReportId(res.reportId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not submit moderation report. Please retry.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReplaceClue = async () => {
    if (!replacementClue.trim()) {
      setError('Enter a safe replacement clue first.');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      const res = await gamesApi.recoverUnsafeClue({
        ...(sessionId ? { sessionId } : {}),
        ...(matchId ? { matchId } : {}),
        action: 'REPLACE',
        replacementClue: replacementClue.trim(),
      });
      setRecoveryNotice(`Clue replaced: "${res.clueText ?? replacementClue.trim()}"`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Replacement clue could not be saved.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAccessibleAlternative = async () => {
    try {
      setBusy(true);
      setError(null);
      const res = await gamesApi.recoverUnsafeClue({
        ...(sessionId ? { sessionId } : {}),
        ...(matchId ? { matchId } : {}),
        action: 'ACCESSIBLE_ALTERNATIVE',
      });
      setRecoveryNotice(
        `Accessible alternative enabled: "${res.clueText ?? 'Public landmark prompt'}"`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not enable accessible alternative.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { paddingTop: insets.top + 24 }]}
      contentContainerStyle={styles.scrollContent}
    >
      <View style={styles.card}>
        <Text style={styles.eyebrow}>SAFETY & ACCESSIBILITY</Text>
        <Text style={styles.title}>Unsafe Clue Check</Text>
        <Text style={styles.body}>
          Clues that track a person, request private addresses, or feel unsafe are blocked. Choose how you would like to proceed:
        </Text>

        {error && <Text style={styles.errorText}>{error}</Text>}
        {reportId && (
          <Text style={styles.successText}>
            Moderation report saved (Ref #{reportId}).
          </Text>
        )}
        {recoveryNotice && (
          <Text style={styles.successText}>{recoveryNotice}</Text>
        )}

        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Optional details for moderation report..."
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          multiline
        />

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleReport()}
          style={styles.dangerBtn}
        >
          <Text style={styles.dangerText}>
            {reportId ? 'Report Submitted' : error ? 'Retry Report' : 'Report Unsafe Clue'}
          </Text>
        </Pressable>

        <TextInput
          value={replacementClue}
          onChangeText={setReplacementClue}
          placeholder="Enter a safe public-place replacement clue..."
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleReplaceClue()}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Submit Safe Replacement Clue</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleAccessibleAlternative()}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Use Accessible Alternative</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleStopGame()}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Stop Game & Return to Chat</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvasBase,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
    justifyContent: 'center',
    flexGrow: 1,
  },
  card: {
    padding: 22,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 12,
  },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, color: colors.error },
  title: { fontFamily: fonts.extraBold, fontSize: 22, color: colors.textPrimary },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  errorText: { fontFamily: fonts.bold, fontSize: 13, color: colors.error },
  successText: { fontFamily: fonts.bold, fontSize: 13, color: colors.success },
  input: {
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: 12,
    padding: 12,
    minHeight: 48,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  dangerBtn: {
    backgroundColor: colors.error,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  dangerText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 14 },
  secondaryBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bold, color: colors.textPrimary, fontSize: 14 },
});
