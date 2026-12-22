import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useRecoverableDraft } from '../../hooks/useRecoverableDraft';
import { datingApi } from '../../services/datingApi';
import { colors, fonts } from '../../theme/tokens';
import { MediaPromptsBackground } from '../MediaPromptsBackground';
import { PrimaryGradientButton } from '../PrimaryGradientButton';
import { BackArrowIcon } from '../aboutMe/AboutMeIcons';
import { SelectablePillChip } from '../aboutMe/SelectablePillChip';

interface DateFeedbackModalProps {
  visible: boolean;
  dateId: string | null;
  onClose: () => void;
}

const MEET_AGAIN_OPTIONS: { label: 'Yes' | 'Maybe' | 'No'; value: 'YES' | 'MAYBE' | 'NO' }[] = [
  { label: 'Yes', value: 'YES' },
  { label: 'Maybe', value: 'MAYBE' },
  { label: 'No', value: 'NO' },
];
const RESPECTFUL_OPTIONS: { label: 'Yes' | 'No'; value: boolean }[] = [
  { label: 'Yes', value: true },
  { label: 'No', value: false },
];

export function DateFeedbackModal({
  visible,
  dateId,
  onClose,
}: DateFeedbackModalProps) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { draft, setDraft, clearDraft, draftSaveError } = useRecoverableDraft<{
    meetAgain: 'YES' | 'MAYBE' | 'NO' | null;
    respectful: boolean | null;
  }>(
    user?.id && dateId ? `draft_modal_feedback_${user.id}_${dateId}` : null,
    () => ({
      meetAgain: null,
      respectful: null,
    }),
    { userId: user?.id }
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const canSubmit = draft.meetAgain !== null && draft.respectful !== null && !submitting;

  const handleSubmit = async () => {
    if (!dateId || submitting) return;
    if (draft.meetAgain === null || draft.respectful === null) {
      setErrorMsg('Please answer both questions before submitting.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await datingApi.submitDateFeedback(dateId, {
        meetAgain: draft.meetAgain,
        wouldMeetAgain: draft.meetAgain === 'YES',
        respectful: draft.respectful,
        vibeRating: draft.respectful ? 'Respectful' : 'Not respectful',
      });
      await clearDraft();
      onClose();
    } catch (err) {
      // Retain answers and allow safe retry without dismissing modal
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save feedback. Please retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <LinearGradient
        colors={colors.canvasGradient}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.root}
      >
        <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

        <View
          style={[
            styles.topBar,
            {
              paddingTop: insets.top + 10,
              paddingHorizontal: horizontalPadding,
            },
          ]}
        >
          <Pressable onPress={onClose} style={styles.backBtn} hitSlop={10}>
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <View style={styles.placeholder} />
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.content,
            {
              paddingHorizontal: horizontalPadding,
              paddingBottom: Math.max(insets.bottom, 20) + 20,
            },
          ]}
        >
          <View>
            <Text style={styles.title}>How was the date?</Text>
            <Text style={styles.subtitle}>Only you see this.</Text>

            <View style={styles.section}>
              <Text style={styles.question}>1. Would you meet again?</Text>
              <View style={styles.chipsRow}>
                {MEET_AGAIN_OPTIONS.map((opt) => (
                  <SelectablePillChip
                    key={opt.value}
                    label={opt.label}
                    selected={draft.meetAgain === opt.value}
                    onPress={() =>
                      setDraft((prev) => ({ ...prev, meetAgain: opt.value }))
                    }
                    style={styles.flexChip}
                  />
                ))}
              </View>
              {draft.meetAgain === null && (
                <Text style={styles.hintText}>Select your answer</Text>
              )}
            </View>

            <View style={styles.section}>
              <Text style={styles.question}>2. Was your date respectful?</Text>
              <View style={styles.chipsRow}>
                {RESPECTFUL_OPTIONS.map((opt) => (
                  <SelectablePillChip
                    key={opt.label}
                    label={opt.label}
                    selected={draft.respectful === opt.value}
                    onPress={() =>
                      setDraft((prev) => ({ ...prev, respectful: opt.value }))
                    }
                    style={styles.flexChip}
                  />
                ))}
              </View>
              {draft.respectful === null && (
                <Text style={styles.hintText}>Select your answer</Text>
              )}
            </View>

            {draftSaveError ? (
              <View style={styles.errorBox} testID="date-feedback-modal-draft-warning">
                <Text style={styles.errorText}>{draftSaveError}</Text>
              </View>
            ) : null}

            {errorMsg ? (
              <View style={styles.errorBox} testID="date-feedback-modal-error">
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}
          </View>

          <PrimaryGradientButton
            label={errorMsg ? 'Retry' : 'Submit'}
            onPress={() => void handleSubmit()}
            isLoading={submitting}
            disabled={!canSubmit}
          />
        </ScrollView>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholder: { width: 36, height: 36 },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingTop: 12,
    gap: 24,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 6,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  section: { marginTop: 22, gap: 10 },
  question: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    color: colors.brandPrimary,
  },
  chipsRow: { flexDirection: 'row', gap: 8 },
  flexChip: { flex: 1, minHeight: 42 },
  hintText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
  },
  errorBox: {
    marginTop: 16,
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    padding: 10,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#B91C1C',
  },
});
