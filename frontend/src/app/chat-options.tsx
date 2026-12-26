import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState, useEffect } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Switch,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { SuccessState } from '../components/recovery/SuccessState';
import { EvidenceUploader } from '../components/safety/EvidenceUploader';
import { useAuth } from '../context/AuthContext';
import { useRecoverableDraft } from '../hooks/useRecoverableDraft';
import { datingApi } from '../services/datingApi';
import { proximityApi } from '../services/proximityApi';
import { colors, fonts } from '../theme/tokens';

const REPORT_REASONS: ('Fake profile' | 'Rude' | 'Unsafe' | 'Spam' | 'Other')[] = [
  'Unsafe',
  'Rude',
  'Fake profile',
  'Spam',
  'Other',
];

function createClientSubmissionId(): string {
  return `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function ChatOptionsRoute() {
  const { peerId, peerName, matchId } = useLocalSearchParams<{
    peerId?: string;
    peerName?: string;
    matchId?: string;
  }>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [isMuted, setIsMuted] = useState(false);
  const [loadingMute, setLoadingMute] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [unmatching, setUnmatching] = useState(false);
  const [matchVerified, setMatchVerified] = useState(false);
  const [resolvedPeerId, setResolvedPeerId] = useState<string>(peerId ?? '');
  const [resolvedPeerName, setResolvedPeerName] = useState<string>(peerName ?? 'this user');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    action: 'block' | 'unmatch';
    title: string;
    message: string;
    confirmLabel: string;
  } | null>(null);

  // Track checkbox state in block modal
  const [includeReportInBlock, setIncludeReportInBlock] = useState(false);

  // Report modal state (reused from Safety Center)
  const [reportOpen, setReportOpen] = useState(false);
  const reportDraftKey =
    user?.id && (peerId || resolvedPeerId || matchId)
      ? `draft_chat_report_${user.id}_${matchId || peerId || resolvedPeerId}`
      : null;
  const {
    draft: reportDraft,
    setDraft: setReportDraft,
    clearDraft: clearReportDraft,
    draftSaveError: reportDraftSaveError,
  } = useRecoverableDraft<{
    reason: 'Fake profile' | 'Rude' | 'Unsafe' | 'Spam' | 'Other';
    details: string;
    evidenceUrls: string[];
    clientSubmissionId: string;
  }>(
    reportDraftKey,
    () => ({
      reason: 'Unsafe',
      details: '',
      evidenceUrls: [],
      clientSubmissionId: createClientSubmissionId(),
    }),
    { userId: user?.id }
  );
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [hasFailedEvidence, setHasFailedEvidence] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);
  // Track if we're in "block with report" flow - report will be submitted, then block
  const [blockWithReport, setBlockWithReport] = useState(false);
  // Track unmatch reason & post-unmatch reporting state
  const [unmatchReason, setUnmatchReason] = useState('');
  const [unmatchedPeerId, setUnmatchedPeerId] = useState<string | null>(null);
  const [canUndoMute, setCanUndoMute] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  // Load mute status on mount and verify match membership
  useEffect(() => {
    async function loadMuteStatus() {
      if (!matchId) return;
      try {
        // First verify this match belongs to the current user
        const matchesRes = await datingApi.getMatches();
        const allMatches = [...matchesRes.activeMatches, ...matchesRes.confirmedDates];
        const matched = allMatches.find(m => m.id === matchId);
        if (!matched) {
          // Match doesn't belong to user - don't allow mute
          setMatchVerified(false);
          return;
        }
        setMatchVerified(true);
        if (!peerId && matched.peer?.id) {
          setResolvedPeerId(matched.peer.id);
        }
        if ((!peerName || peerName === 'Match') && matched.peer?.name) {
          setResolvedPeerName(matched.peer.name);
        }

        const res = await datingApi.getSettings();
        // Check if this match is in muted conversations
        const mutedMatchIds = res.settings.notifications?.mutedMatchIds ?? [];
        setIsMuted(mutedMatchIds.includes(matchId));
      } catch {
        // Non-blocking
      }
    }
    loadMuteStatus();
  }, [matchId, peerId, peerName]);

  const handleMuteToggle = async () => {
    if (!matchId || loadingMute) return;
    if (!matchVerified) {
      Alert.alert('Unable to mute', 'This match is no longer available.');
      return;
    }
    setErrorMsg(null);
    setFeedbackMsg(null);
    setCanUndoMute(false);
    setLoadingMute(true);
    try {
      const currentSettings = await datingApi.getSettings();
      await datingApi.updateSettings({
        notifications: {
          ...currentSettings.settings.notifications,
          mutedMatchIds: isMuted
            ? currentSettings.settings.notifications.mutedMatchIds?.filter(
                (id: string) => id !== matchId
              ) ?? []
            : [
                ...(currentSettings.settings.notifications.mutedMatchIds ?? []),
                matchId,
              ],
        },
      });
      setIsMuted(!isMuted);
      setCanUndoMute(true);
      setFeedbackMsg(!isMuted ? 'Notifications muted for this chat.' : 'Notifications unmuted.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please try again.';
      setErrorMsg(msg);
      Alert.alert('Failed to update mute', msg);
    } finally {
      setLoadingMute(false);
    }
  };

  const openReportModal = () => {
    const targetId = unmatchedPeerId || peerId || resolvedPeerId;
    if (!targetId) return;
    setReportFeedback(null);
    setReportOpen(true);
  };

  const handleSubmitReport = async () => {
    const targetId = unmatchedPeerId || peerId || resolvedPeerId;
    if (!targetId || submittingReport || uploadingEvidence || hasFailedEvidence) return;
    setSubmittingReport(true);
    setReportFeedback(null);
    try {
      await datingApi.reportUser({
        targetUserId: targetId,
        ...(matchId ? { matchId } : {}),
        clientSubmissionId: reportDraft.clientSubmissionId,
        reason: reportDraft.reason,
        ...(reportDraft.details.trim() ? { details: reportDraft.details.trim() } : {}),
        ...(reportDraft.evidenceUrls.length > 0
          ? { evidenceUrls: reportDraft.evidenceUrls }
          : {}),
      });
      await clearReportDraft();
      setReportDraft({
        reason: 'Unsafe',
        details: '',
        evidenceUrls: [],
        clientSubmissionId: createClientSubmissionId(),
      });
      setReportOpen(false);
      setFeedbackMsg('Thank you for reporting. Our team will review.');
      Alert.alert('Reported', 'Thank you for reporting. Our team will review.');
      // If we're in "block with report" flow, proceed to block
      if (blockWithReport) {
        setBlockWithReport(false);
        await executeBlock();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit report.';
      setReportFeedback(msg);
    } finally {
      setSubmittingReport(false);
    }
  };

  const executeBlock = async () => {
    const targetId = peerId || resolvedPeerId;
    if (!targetId || blocked) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBlocked(true);
    try {
      const blockReason = 'Blocked from chat options';
      await datingApi.blockUser({
        targetUserId: targetId,
        reason: blockReason,
      });
      Alert.alert('Blocked', 'This person has been hidden from your Discover, Likes, and Chats.');
      router.replace('/(tabs)/chats');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to block user.';
      setErrorMsg(msg);
      Alert.alert('Block failed', msg);
    } finally {
      setBlocked(false);
    }
  };

  const executeUnmatch = async () => {
    if (!matchId || unmatching) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setUnmatching(true);
    try {
      const trimmedReason = unmatchReason.trim() || undefined;
      const res = await proximityApi.unmatch(matchId, trimmedReason);
      const preservedPeer = res.peerUserId ?? (peerId || resolvedPeerId);
      setUnmatchedPeerId(preservedPeer || null);
      setFeedbackMsg('Unmatched. You can still report this former match below if needed.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to unmatch.';
      setErrorMsg(msg);
      Alert.alert('Unmatch failed', msg);
    } finally {
      setUnmatching(false);
    }
  };

  const handleReport = () => {
    const targetId = peerId || resolvedPeerId;
    if (!targetId) return;
    setBlockWithReport(false);
    openReportModal();
  };

  const handleBlock = () => {
    const targetId = peerId || resolvedPeerId;
    if (!targetId || blocked) return;
    setIncludeReportInBlock(false);
    setPendingConfirm({
      action: 'block',
      title: 'Block User',
      message: `Block ${resolvedPeerName}? They will no longer see you in Discover, Likes, and Chats.`,
      confirmLabel: 'Block',
    });
  };

  const handleUnmatch = () => {
    if (!matchId || unmatching) return;
    setPendingConfirm({
      action: 'unmatch',
      title: 'Unmatch',
      message: `Unmatch with ${peerName ?? 'this person'}? This cannot be undone.`,
      confirmLabel: 'Unmatch',
    });
  };

  const handleConfirmAction = async () => {
    if (!pendingConfirm) return;
    const action = pendingConfirm.action;
    const shouldReport = includeReportInBlock;
    setPendingConfirm(null);
    setIncludeReportInBlock(false);
    // Reset blockWithReport so handleBlock opens a fresh confirmation
    setBlockWithReport(false);
    if (action === 'block') {
      // If user wants to report as part of blocking, open report modal first
      if (shouldReport) {
        setBlockWithReport(true);
        openReportModal();
      } else {
        await executeBlock();
      }
    } else if (action === 'unmatch') {
      await executeUnmatch();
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
        <Text style={styles.title}>Chat Options</Text>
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
        {feedbackMsg ? (
          <SuccessState
            message={feedbackMsg}
            onUndo={
              canUndoMute
                ? () => {
                    void handleMuteToggle();
                  }
                : undefined
            }
            onDone={() => {
              setFeedbackMsg(null);
              setCanUndoMute(false);
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(tabs)/chats');
              }
            }}
            testID="chat-options-success-state"
          />
        ) : null}
        {errorMsg ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errorMsg}</Text>
          </View>
        ) : null}

        <View style={styles.section}>
          <View style={styles.muteRow}>
            <View style={styles.muteInfo}>
              <Text style={styles.muteLabel}>Mute notifications</Text>
              <Text style={styles.muteSub}>
                Stop push notifications for this chat
              </Text>
            </View>
            <Switch
              testID="chat-options-mute-switch"
              value={isMuted}
              onValueChange={() => void handleMuteToggle()}
              disabled={loadingMute || !matchVerified}
              trackColor={{ false: '#E2C9F9', true: colors.brandPrimary }}
              thumbColor={isMuted ? colors.brandPrimary : '#FFFFFF'}
            />
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Safety & Privacy</Text>
          <Pressable
            testID="chat-options-report-btn"
            onPress={handleReport}
            style={styles.optionRow}
          >
            <Text style={styles.optionText}>Report</Text>
            <Text style={styles.optionSub}>Report inappropriate behavior</Text>
          </Pressable>
          <Pressable
            testID="chat-options-block-btn"
            onPress={handleBlock}
            style={styles.optionRow}
            disabled={blocked}
          >
            <Text style={styles.optionText}>Block</Text>
            <Text style={styles.optionSub}>Hide from Discover, Likes, and Chats</Text>
          </Pressable>
        </View>

        <View style={styles.divider} />

        <View style={styles.section}>
          {unmatchedPeerId ? (
            <View testID="chat-options-unmatched-state" style={{ gap: 10 }}>
              <Text style={styles.optionText}>You have unmatched with {resolvedPeerName}.</Text>
              <Text style={styles.optionSub}>
                The connection is ended and cannot be restored, but you can still submit a safety report if needed.
              </Text>
              <Pressable
                testID="chat-options-post-unmatch-report-btn"
                onPress={openReportModal}
                style={styles.optionRow}
              >
                <Text style={styles.optionText}>Report Former Match</Text>
              </Pressable>
              <Pressable
                testID="chat-options-back-to-chats-btn"
                onPress={() => router.replace('/(tabs)/chats')}
                style={styles.smallPrimaryBtn}
              >
                <Text style={styles.smallPrimaryText}>Back to Chats</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              testID="chat-options-unmatch-btn"
              onPress={handleUnmatch}
              style={[styles.optionRow, styles.destructiveRow]}
              disabled={unmatching}
            >
              <Text
                style={[
                  styles.optionText,
                  unmatching ? styles.disabledText : styles.destructiveText,
                ]}
              >
                Unmatch
              </Text>
              <Text style={styles.optionSub}>
                Permanently end this match
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      <Modal
        visible={Boolean(pendingConfirm)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingConfirm(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{pendingConfirm?.title}</Text>
            <Text style={styles.modalMessage}>{pendingConfirm?.message}</Text>
            {pendingConfirm?.action === 'unmatch' && (
              <View style={{ gap: 8, marginBottom: 10 }}>
                <TextInput
                  testID="chat-options-unmatch-reason-input"
                  value={unmatchReason}
                  onChangeText={setUnmatchReason}
                  placeholder="Optional reason for unmatching..."
                  maxLength={300}
                  style={styles.input}
                />
                <Text style={styles.itemSub}>
                  You can still report this person after unmatching.
                </Text>
              </View>
            )}
            {pendingConfirm?.action === 'block' && (
              <View style={styles.checkboxRow}>
                <Pressable
                  testID="chat-options-report-with-block-toggle"
                  onPress={() => setIncludeReportInBlock(!includeReportInBlock)}
                  style={styles.checkbox}
                >
                  <View style={[styles.checkboxBox, includeReportInBlock && styles.checkboxBoxChecked]}>
                    {includeReportInBlock && (
                      <Text style={styles.checkboxText}>✓</Text>
                    )}
                  </View>
                  <Text style={styles.checkboxLabel}>Also report this user?</Text>
                </Pressable>
              </View>
            )}
            <View style={styles.modalActions}>
              <Pressable
                testID="chat-options-cancel-btn"
                onPress={() => setPendingConfirm(null)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                testID="chat-options-confirm-btn"
                onPress={() => void handleConfirmAction()}
                style={styles.modalConfirmBtn}
              >
                <Text style={styles.modalConfirmText}>
                  {pendingConfirm?.confirmLabel ?? 'Confirm'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Report Modal (reused from Safety Center) */}
      <Modal
        visible={reportOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReportOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Report a user</Text>
            <Text style={styles.itemSub}>Reason:</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {REPORT_REASONS.map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setReportDraft((prev) => ({ ...prev, reason: r }))}
                  style={[
                    styles.reasonPill,
                    reportDraft.reason === r && styles.reasonPillActive,
                  ]}
                >
                  <Text style={styles.itemSub}>{r}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={reportDraft.details}
              onChangeText={(text) =>
                setReportDraft((prev) => ({ ...prev, details: text }))
              }
              placeholder="Optional details..."
              multiline
              style={styles.input}
            />
            <EvidenceUploader
              category="safety-evidence"
              evidenceUrls={reportDraft.evidenceUrls}
              onChange={(urls) =>
                setReportDraft((prev) => ({ ...prev, evidenceUrls: urls }))
              }
              onUploadingChange={setUploadingEvidence}
              onFailedUploadChange={setHasFailedEvidence}
              contextKey={reportDraftKey ?? 'none'}
              testIDPrefix="chat-options-evidence"
            />
            {reportDraftSaveError ? (
              <Text style={styles.errorText} testID="chat-options-draft-warning">
                {reportDraftSaveError}
              </Text>
            ) : null}
            {reportFeedback ? <Text style={styles.errorText}>{reportFeedback}</Text> : null}
            <View style={styles.actionRow}>
              <Pressable
                onPress={() => void handleSubmitReport()}
                disabled={submittingReport || uploadingEvidence || hasFailedEvidence}
                style={styles.smallPrimaryBtn}
                testID="chat-options-report-submit-btn"
              >
                <Text style={styles.smallPrimaryText}>
                  {submittingReport ? 'Submitting...' : 'Submit Report'}
                </Text>
              </Pressable>
              <Pressable onPress={() => setReportOpen(false)}>
                <Text style={styles.unblockText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.brandPrimary,
    flex: 1,
    textAlign: 'center',
  },
  placeholder: { width: 36, height: 36 },
  content: {
    flexGrow: 1,
    paddingTop: 10,
  },
  section: { marginBottom: 8 },
  muteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 16,
  },
  muteInfo: { flex: 1 },
  muteLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  muteSub: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: '#EAD7FC',
    marginVertical: 16,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.textMuted,
    marginBottom: 10,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 16,
    marginBottom: 8,
  },
  destructiveRow: { borderColor: '#FECACA' },
  optionText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  destructiveText: { color: '#DC2626' },
  disabledText: { opacity: 0.6 },
  optionSub: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  feedbackBanner: {
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    padding: 12,
    marginBottom: 12,
  },
  feedbackText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#065F46',
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 12,
    marginBottom: 12,
  },
  errorBannerText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#991B1B',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 8, 38, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: '#E2C9F9',
  },
  modalTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.brandPrimary,
    marginBottom: 8,
  },
  modalMessage: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F3EAFF',
  },
  modalCancelText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  modalConfirmBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#DC2626',
  },
  modalConfirmText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
    marginTop: 8,
  },
  checkbox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: '#9CA4AF',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxBoxChecked: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
  checkboxText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
    lineHeight: 18,
  },
  checkboxLabel: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textSecondary,
  },
  itemSub: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  itemTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    backgroundColor: '#FAF5FF',
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textPrimary,
    marginBottom: 16,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  smallPrimaryBtn: {
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: 'center',
  },
  smallPrimaryText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: '#FFFFFF',
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: '#BE123C',
    marginBottom: 8,
  },
  unblockText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.brandSecondary,
  },
  reasonPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    backgroundColor: '#FAF5FF',
  },
  reasonPillActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: '#F3E8FF',
  },
});