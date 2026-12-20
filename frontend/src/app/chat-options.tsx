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
  View,
  Switch,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { datingApi } from '../services/datingApi';
import { proximityApi } from '../services/proximityApi';
import { colors, fonts } from '../theme/tokens';

export default function ChatOptionsRoute() {
  const { peerId, peerName, matchId } = useLocalSearchParams<{
    peerId?: string;
    peerName?: string;
    matchId?: string;
  }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [isMuted, setIsMuted] = useState(false);
  const [loadingMute, setLoadingMute] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [unmatching, setUnmatching] = useState(false);
  const [matchVerified, setMatchVerified] = useState(false);
  const [resolvedPeerId, setResolvedPeerId] = useState<string>(peerId ?? '');
  const [resolvedPeerName, setResolvedPeerName] = useState<string>(peerName ?? 'this user');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    action: 'report' | 'block' | 'unmatch';
    title: string;
    message: string;
    confirmLabel: string;
  } | null>(null);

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
      setFeedbackMsg(!isMuted ? 'Notifications muted for this chat.' : 'Notifications unmuted.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please try again.';
      setErrorMsg(msg);
      Alert.alert('Failed to update mute', msg);
    } finally {
      setLoadingMute(false);
    }
  };

  const executeReport = async () => {
    const targetId = peerId || resolvedPeerId;
    if (!targetId || reporting) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setReporting(true);
    try {
      await datingApi.reportUser({
        targetUserId: targetId,
        reason: 'Unsafe',
        details: 'Reported from chat options',
      });
      setFeedbackMsg('Thank you for reporting. Our team will review.');
      Alert.alert('Reported', 'Thank you for reporting. Our team will review.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit report.';
      setErrorMsg(msg);
      Alert.alert('Report failed', msg);
    } finally {
      setReporting(false);
    }
  };

  const executeBlock = async () => {
    const targetId = peerId || resolvedPeerId;
    if (!targetId || blocked) return;
    setErrorMsg(null);
    setFeedbackMsg(null);
    setBlocked(true);
    try {
      await datingApi.blockUser({
        targetUserId: targetId,
        reason: 'Blocked from chat options',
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
      await proximityApi.unmatch(matchId);
      Alert.alert('Unmatched', 'You are no longer matched.');
      router.replace('/(tabs)/chats');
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
    if (!targetId || reporting) return;
    setPendingConfirm({
      action: 'report',
      title: 'Report User',
      message: `Report ${resolvedPeerName} for inappropriate behavior?`,
      confirmLabel: 'Report',
    });
  };

  const handleBlock = () => {
    const targetId = peerId || resolvedPeerId;
    if (!targetId || blocked) return;
    setPendingConfirm({
      action: 'block',
      title: 'Block User',
      message: `Block ${resolvedPeerName}? They will no longer see you in Discover, Likes, or Chats.`,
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
    setPendingConfirm(null);
    if (action === 'report') await executeReport();
    else if (action === 'block') await executeBlock();
    else if (action === 'unmatch') await executeUnmatch();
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
          <View style={styles.feedbackBanner}>
            <Text style={styles.feedbackText}>{feedbackMsg}</Text>
          </View>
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
              disabled={loadingMute}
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
            disabled={reporting}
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
});