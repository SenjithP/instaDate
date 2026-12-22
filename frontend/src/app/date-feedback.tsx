import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { useAuth } from '../context/AuthContext';
import { useRecoverableDraft } from '../hooks/useRecoverableDraft';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

const MEET_AGAIN_CHOICES: { label: string; value: 'YES' | 'MAYBE' | 'NO' }[] = [
  { label: 'Yes', value: 'YES' },
  { label: 'Maybe', value: 'MAYBE' },
  { label: 'No', value: 'NO' },
];

const RESPECTFUL_CHOICES: { label: string; value: boolean }[] = [
  { label: 'Yes', value: true },
  { label: 'No', value: false },
];

export default function DateFeedbackRoute() {
  const { dateId, meetupId, peerName } = useLocalSearchParams<{
    dateId?: string;
    meetupId?: string;
    peerName?: string;
  }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const { user } = useAuth();
  const targetId = dateId?.trim() || meetupId?.trim() || '';
  const { draft, setDraft, clearDraft, draftSaveError } = useRecoverableDraft<{
    meetAgain: 'YES' | 'MAYBE' | 'NO' | null;
    respectful: boolean | null;
    notes: string;
  }>(
    user?.id && targetId ? `draft_feedback_${user.id}_${targetId}` : null,
    () => ({
      meetAgain: null,
      respectful: null,
      notes: '',
    }),
    { userId: user?.id }
  );

  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide ? Math.max(36, Math.round((width - 420) / 2)) : 22;

  const canSubmit = draft.meetAgain !== null && draft.respectful !== null && !submitting;

  const handleSubmit = async () => {
    if (!targetId || submitting) return;
    if (draft.meetAgain === null || draft.respectful === null) {
      setErrorMsg('Please answer both questions before submitting.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await datingApi.submitDateFeedback(targetId, {
        meetAgain: draft.meetAgain,
        wouldMeetAgain: draft.meetAgain === 'YES',
        respectful: draft.respectful,
        vibeRating: draft.respectful ? 'Respectful' : 'Not respectful',
        ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
      });
      await clearDraft();
      setSubmitted(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not save feedback. Please retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 20} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 40,
            paddingBottom: Math.max(insets.bottom, 24) + 24,
            paddingHorizontal: horizontalPadding,
          },
        ]}
      >
        <View style={styles.card}>
          <Text style={styles.title} testID="date-feedback-title">
            Private Date Feedback
          </Text>
          <Text style={styles.subtitle}>
            {peerName
              ? `Share private feedback about your date with ${peerName}. This is never shared with your match.`
              : 'Share private feedback about your completed date. This is never shared with your match.'}
          </Text>

          {submitted ? (
            <View style={styles.doneBox} testID="date-feedback-submitted">
              <Text style={styles.doneText}>
                Thank you. Your private feedback has been recorded.
              </Text>
              <PrimaryGradientButton
                label="Done"
                onPress={() => router.replace('/(tabs)')}
              />
            </View>
          ) : (
            <>
              <Text style={styles.label}>1. Would you meet again?</Text>
              <View style={styles.chips}>
                {MEET_AGAIN_CHOICES.map((opt) => (
                  <Pressable
                    key={opt.value}
                    onPress={() =>
                      setDraft((prev) => ({ ...prev, meetAgain: opt.value }))
                    }
                    style={[
                      styles.chip,
                      draft.meetAgain === opt.value ? styles.chipActive : null,
                    ]}
                    testID={`date-feedback-meet-again-${opt.value}`}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draft.meetAgain === opt.value ? styles.chipTextActive : null,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>2. Was your date respectful?</Text>
              <View style={styles.chips}>
                {RESPECTFUL_CHOICES.map((opt) => (
                  <Pressable
                    key={String(opt.value)}
                    onPress={() =>
                      setDraft((prev) => ({ ...prev, respectful: opt.value }))
                    }
                    style={[
                      styles.chip,
                      draft.respectful === opt.value ? styles.chipActive : null,
                    ]}
                    testID={`date-feedback-respectful-${opt.value ? 'yes' : 'no'}`}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draft.respectful === opt.value ? styles.chipTextActive : null,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <TextInput
                value={draft.notes}
                onChangeText={(text) =>
                  setDraft((prev) => ({ ...prev, notes: text }))
                }
                placeholder="Optional private notes..."
                placeholderTextColor="#9A71C4"
                multiline
                maxLength={400}
                style={styles.input}
                testID="date-feedback-notes"
              />

              {draftSaveError ? (
                <View style={styles.errorBox} testID="date-feedback-draft-warning">
                  <Text style={styles.errorText}>{draftSaveError}</Text>
                </View>
              ) : null}

              {errorMsg ? (
                <View style={styles.errorBox} testID="date-feedback-error">
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
              ) : null}

              <PrimaryGradientButton
                label={errorMsg ? 'Retry Submit' : 'Submit Feedback'}
                onPress={() => void handleSubmit()}
                isLoading={submitting}
                disabled={!canSubmit}
              />
              <SecondaryButton label="Skip" onPress={() => router.back()} />
            </>
          )}
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center' },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 24,
    padding: 22,
    gap: 14,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    color: colors.brandPrimary,
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D8B4FE',
    backgroundColor: '#FAF5FF',
  },
  chipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  chipText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  chipTextActive: { color: '#FFFFFF' },
  input: {
    borderWidth: 1,
    borderColor: '#E2C9F9',
    borderRadius: 14,
    padding: 12,
    minHeight: 88,
    textAlignVertical: 'top',
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textPrimary,
    backgroundColor: '#FFFFFF',
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    padding: 10,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#B91C1C',
  },
  doneBox: { gap: 14, paddingTop: 6 },
  doneText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: '#065F46',
  },
});
