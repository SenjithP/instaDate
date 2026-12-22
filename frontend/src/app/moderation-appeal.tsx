import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileBackground } from '../components/ProfileBackground';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { EvidenceUploader } from '../components/safety/EvidenceUploader';
import { useAuth } from '../context/AuthContext';
import { useRecoverableDraft } from '../hooks/useRecoverableDraft';
import { datingApi } from '../services/datingApi';
import { colors, fonts, radii } from '../theme/tokens';

function createClientAppealId(): string {
  return `app_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function ModerationAppealRoute() {
  const { user } = useAuth();
  const [actions, setActions] = useState<
    Awaited<ReturnType<typeof datingApi.getModerationActions>>
  >([]);
  const [appeals, setAppeals] = useState<
    Awaited<ReturnType<typeof datingApi.getMyAppeals>>
  >([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [hasFailedEvidence, setHasFailedEvidence] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState('');

  const appealDraftKey =
    user?.id && selectedReportId
      ? `draft_moderation_appeal_${selectedReportId}`
      : null;

  const { draft, setDraft, clearDraft, draftSaveError } = useRecoverableDraft<{
    reason: string;
    evidenceUrls: string[];
    clientAppealId: string;
  }>(
    appealDraftKey,
    () => ({
      reason: '',
      evidenceUrls: [],
      clientAppealId: createClientAppealId(),
    }),
    { userId: user?.id }
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [actList, appList] = await Promise.all([
        datingApi.getModerationActions(),
        datingApi.getMyAppeals(),
      ]);
      setActions(actList);
      setAppeals(appList);
      const firstEligible = actList.find((a) => a.appealable);
      if (firstEligible) {
        setSelectedReportId((prev) => prev || firstEligible.reportId);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load moderation actions.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const handleSubmit = async () => {
    if (submitting || uploadingEvidence || hasFailedEvidence) return;
    if (!selectedReportId) {
      Alert.alert('Select Decision', 'Please select an eligible moderation decision to appeal.');
      return;
    }
    if (draft.reason.trim().length < 5) {
      Alert.alert('Reason Required', 'Please provide an appeal reason (at least 5 characters).');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await datingApi.submitModerationAppeal({
        reportId: selectedReportId,
        clientAppealId: draft.clientAppealId,
        reason: draft.reason.trim(),
        ...(draft.evidenceUrls.length > 0 ? { evidenceUrls: draft.evidenceUrls } : {}),
      });
      await clearDraft();
      setDraft({
        reason: '',
        evidenceUrls: [],
        clientAppealId: createClientAppealId(),
      });
      Alert.alert('Appeal Submitted', 'Your moderation appeal has been submitted for review.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit appeal.');
    } finally {
      setSubmitting(false);
    }
  };

  const eligibleActions = actions.filter((a) => a.appealable);

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <Text style={styles.title} testID="moderation-appeal-title">
            Appeal Moderation
          </Text>
          <View style={{ width: 36 }} />
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          {loading ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : (
            <>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Eligible Decisions</Text>
                {eligibleActions.length === 0 ? (
                  <Text style={styles.cardSub} testID="moderation-appeal-empty">
                    No moderation decisions currently require an appeal.
                  </Text>
                ) : (
                  <>
                    {eligibleActions.map((act) => (
                      <Pressable
                        key={act.reportId}
                        disabled={uploadingEvidence}
                        onPress={() => setSelectedReportId(act.reportId)}
                        style={[
                          styles.optionRow,
                          selectedReportId === act.reportId && styles.optionRowActive,
                        ]}
                        testID={`appeal-decision-${act.reportId}`}
                      >
                        <Text style={styles.optionTitle}>
                          {act.moderationDecision ?? 'Moderation Action'}
                        </Text>
                        <Text style={styles.cardSub}>
                          {act.publicExplanation || 'Eligible for appeal review'}
                        </Text>
                      </Pressable>
                    ))}

                    <TextInput
                      value={draft.reason}
                      onChangeText={(text) =>
                        setDraft((prev) => ({ ...prev, reason: text }))
                      }
                      placeholder="Explain why this decision should be reviewed..."
                      multiline
                      maxLength={800}
                      style={styles.input}
                      testID="moderation-appeal-reason-input"
                    />

                    <EvidenceUploader
                      category="moderation-appeals"
                      evidenceUrls={draft.evidenceUrls}
                      onChange={(urls) =>
                        setDraft((prev) => ({ ...prev, evidenceUrls: urls }))
                      }
                      onUploadingChange={setUploadingEvidence}
                      onFailedUploadChange={setHasFailedEvidence}
                      contextKey={appealDraftKey ?? 'none'}
                      testIDPrefix="moderation-appeal-evidence"
                    />

                    {draftSaveError ? (
                      <Text style={styles.errorText} testID="appeal-draft-warning">
                        {draftSaveError}
                      </Text>
                    ) : null}
                    {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

                    <Pressable
                      onPress={() => void handleSubmit()}
                      disabled={submitting || uploadingEvidence || hasFailedEvidence}
                      style={styles.primaryBtn}
                      testID="moderation-appeal-submit-btn"
                    >
                      <Text style={styles.primaryBtnText}>
                        {submitting ? 'Submitting...' : 'Submit Appeal'}
                      </Text>
                    </Pressable>
                  </>
                )}
              </View>

              {appeals.length > 0 ? (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Your Appeals</Text>
                  {appeals.map((a) => (
                    <View key={a.id} style={styles.appealItem} testID={`appeal-item-${a.id}`}>
                      <Text style={styles.optionTitle}>Status: {a.status}</Text>
                      <Text style={styles.cardSub}>{a.reason}</Text>
                      {a.decisionNotes ? (
                        <Text style={styles.metaText}>Reviewer note: {a.decisionNotes}</Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.brandPrimary,
  },
  body: { padding: 18, gap: 14 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.card,
    padding: 16,
    gap: 10,
  },
  cardTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.brandPrimary },
  cardSub: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  metaText: { fontFamily: fonts.medium, fontSize: 12, color: '#6B7280' },
  optionRow: {
    borderWidth: 1,
    borderColor: '#E9D5FF',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  optionRowActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: '#F3E8FF',
  },
  optionTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
  input: {
    borderWidth: 1,
    borderColor: '#D8B4FE',
    borderRadius: 12,
    padding: 12,
    minHeight: 90,
    textAlignVertical: 'top',
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textPrimary,
  },
  errorText: { fontFamily: fonts.medium, fontSize: 13, color: '#B91C1C' },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: fonts.bold, fontSize: 14, color: '#FFFFFF' },
  appealItem: {
    borderTopWidth: 1,
    borderTopColor: '#F3E8FF',
    paddingTop: 8,
    gap: 4,
  },
});
