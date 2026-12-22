import { LinearGradient } from 'expo-linear-gradient';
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
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { SelectablePillChip } from '../components/aboutMe/SelectablePillChip';
import { EvidenceUploader } from '../components/safety/EvidenceUploader';
import { useAuth } from '../context/AuthContext';
import { useRecoverableDraft } from '../hooks/useRecoverableDraft';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

const REASONS = ['Fake profile', 'Rude', 'Unsafe', 'Spam', 'Other'] as const;

export default function ReportBlockRoute() {
  const { targetUserId: rawTargetUserId, userId, matchId, datePlanId } = useLocalSearchParams<{
    targetUserId?: string;
    userId?: string;
    matchId?: string;
    datePlanId?: string;
  }>();
  const targetUserId = rawTargetUserId ?? userId;
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const { draft, setDraft, clearDraft, draftSaveError } = useRecoverableDraft<{
    reason: (typeof REASONS)[number];
    details: string;
    evidenceUrls: string[];
    clientSubmissionId: string;
  }>(
    user?.id && targetUserId ? `draft_report_${targetUserId}` : null,
    () => ({
      reason: 'Fake profile',
      details: '',
      evidenceUrls: [],
      clientSubmissionId: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    }),
    { userId: user?.id }
  );
  const [submitting, setSubmitting] = useState(false);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [hasFailedEvidence, setHasFailedEvidence] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const handleSubmit = async () => {
    if (!targetUserId || submitting) return;
    setSubmitting(true);
    try {
      // Report only - does NOT block. User can block separately if desired.
      await datingApi.reportUser({
        targetUserId,
        ...(matchId ? { matchId } : {}),
        ...(datePlanId ? { datePlanId } : {}),
        clientSubmissionId: draft.clientSubmissionId,
        reason: draft.reason,
        ...(draft.details.trim() ? { details: draft.details.trim() } : {}),
        ...(draft.evidenceUrls.length > 0 ? { evidenceUrls: draft.evidenceUrls } : {}),
      });
      await clearDraft();
      Alert.alert(
        'Report Submitted',
        'Your safety report has been received for review. Blocking is separate if you also want to hide this person.'
      );
      router.replace('/(tabs)');
    } catch (err) {
      Alert.alert(
        'Report failed',
        err instanceof Error ? err.message : 'Unable to submit report.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + 10, paddingHorizontal: horizontalPadding },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          hitSlop={10}
        >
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
            paddingBottom: Math.max(insets.bottom, 16) + 22,
          },
        ]}
      >
        <View>
          <Text style={styles.title}>Report or block</Text>

          <View style={styles.section}>
            <Text style={styles.label}>1. Reason</Text>
            <View style={styles.chipsWrap}>
              {REASONS.map((r) => (
                <SelectablePillChip
                  key={r}
                  label={r}
                  selected={draft.reason === r}
                  onPress={() => setDraft((prev) => ({ ...prev, reason: r }))}
                  style={styles.chip}
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>2. Details (optional)</Text>
            <TextInput
              value={draft.details}
              onChangeText={(text) => setDraft((prev) => ({ ...prev, details: text }))}
              placeholder="What happened?"
              placeholderTextColor="#9A71C4"
              multiline
              maxLength={500}
              style={styles.textArea}
            />
          </View>

          <View style={styles.section}>
            <EvidenceUploader
              category="safety-evidence"
              evidenceUrls={draft.evidenceUrls}
              onChange={(urls) => setDraft((prev) => ({ ...prev, evidenceUrls: urls }))}
              onUploadingChange={setUploadingEvidence}
              onFailedUploadChange={setHasFailedEvidence}
              contextKey={
                user?.id && targetUserId
                  ? `draft_report_${user.id}_${targetUserId}`
                  : 'none'
              }
              testIDPrefix="report-block-evidence"
            />
          </View>
        </View>

        {draftSaveError ? (
          <Text style={{ color: '#991B1B', fontSize: 12 }} testID="report-draft-warning">
            {draftSaveError}
          </Text>
        ) : null}

        <PrimaryGradientButton
          label="Submit"
          onPress={() => void handleSubmit()}
          isLoading={submitting}
          disabled={!targetUserId || submitting || uploadingEvidence || hasFailedEvidence}
          isDisabledStyle={!targetUserId || uploadingEvidence || hasFailedEvidence}
        />
      </ScrollView>
    </LinearGradient>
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
    paddingTop: 10,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 20,
  },
  section: { marginBottom: 20 },
  label: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 10,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minWidth: '47%',
    flexGrow: 1,
  },
  textArea: {
    minHeight: 110,
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    padding: 14,
    textAlignVertical: 'top',
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textPrimary,
  },
});
