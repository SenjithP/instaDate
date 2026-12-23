import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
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
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { EmptyState } from '../components/recovery/EmptyState';
import { ErrorState } from '../components/recovery/ErrorState';
import { LoadingState } from '../components/recovery/LoadingState';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { datingApi } from '../services/datingApi';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

interface BlockedUserItem {
  targetUserId: string;
  name: string;
  reason?: string;
  blockedAt: string;
}

export default function BlockedUsersRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);
  const [blocked, setBlocked] = useState<BlockedUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingUnblock, setPendingUnblock] = useState<BlockedUserItem | null>(
    null
  );
  const [unblocking, setUnblocking] = useState(false);

  const loadBlocked = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await datingApi.getBlockedUsers();
      setBlocked(res.blocked);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load blocked users.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void datingApi
      .getBlockedUsers()
      .then((res) => {
        if (active) setBlocked(res.blocked);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load blocked users.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const confirmUnblock = async () => {
    if (!pendingUnblock || unblocking) return;
    setUnblocking(true);
    setErrorMsg(null);
    try {
      await datingApi.unblockUser(pendingUnblock.targetUserId);
      setBlocked((prev) =>
        prev.filter((b) => b.targetUserId !== pendingUnblock.targetUserId)
      );
      setPendingUnblock(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to unblock user. Please retry.'
      );
    } finally {
      setUnblocking(false);
    }
  };

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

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
          testID="blocked-users-back-btn"
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <Text
          style={[
            styles.headerTitle,
            { fontSize: scaleFont(19, textScale), color: a11y.textPrimary },
          ]}
          testID="blocked-users-title"
        >
          Blocked Users
        </Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 16) + 28,
          },
        ]}
      >
        {loading ? (
          <LoadingState
            message="Loading blocked users..."
            testID="blocked-users-loading"
          />
        ) : errorMsg ? (
          <View testID="blocked-users-error-box">
            <ErrorState
              message={errorMsg}
              onRetry={() => void loadBlocked()}
              onBack={() => router.back()}
              testID="blocked-users"
            />
          </View>
        ) : blocked.length === 0 ? (
          <EmptyState
            title="No blocked users."
            description="People you block from profiles or chats appear here."
            testID="blocked-users-empty-box"
          />
        ) : (
          blocked.map((b) => (
            <View
              key={b.targetUserId}
              style={styles.rowCard}
              testID={`blocked-user-row-${b.targetUserId}`}
            >
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{b.name}</Text>
                {b.reason ? <Text style={styles.rowSub}>{b.reason}</Text> : null}
              </View>
              <Pressable
                onPress={() => setPendingUnblock(b)}
                style={styles.unblockBtn}
                testID={`blocked-user-unblock-${b.targetUserId}`}
              >
                <Text style={styles.unblockText}>Unblock</Text>
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>

      <Modal
        visible={Boolean(pendingUnblock)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingUnblock(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard} testID="unblock-confirm-modal">
            <Text style={styles.modalTitle}>Unblock {pendingUnblock?.name}?</Text>
            <Text style={styles.modalSub}>
              Unblocking allows future discovery if eligible, but never restores old
              matches or location sharing.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setPendingUnblock(null)}
                disabled={unblocking}
                style={styles.cancelBtn}
                testID="unblock-cancel-btn"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void confirmUnblock()}
                disabled={unblocking}
                style={styles.confirmBtn}
                testID="unblock-confirm-btn"
              >
                <Text style={styles.confirmText}>
                  {unblocking ? 'Unblocking...' : 'Confirm'}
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
    paddingBottom: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.brandPrimary },
  placeholder: { width: 36 },
  content: { paddingTop: 6, gap: 10 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EDE2FA',
    padding: 16,
  },
  emptyText: { fontFamily: fonts.medium, fontSize: 14, color: colors.textSecondary },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EDE2FA',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  rowSub: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary },
  unblockBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F5ECFF',
  },
  unblockText: { fontFamily: fonts.bold, fontSize: 13, color: colors.brandPrimary },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 12,
  },
  errorText: { flex: 1, fontFamily: fonts.medium, fontSize: 12, color: '#991B1B' },
  retryText: { fontFamily: fonts.bold, fontSize: 12, color: '#991B1B', marginLeft: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 10, 46, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 22,
    gap: 12,
  },
  modalTitle: { fontFamily: fonts.extraBold, fontSize: 18, color: colors.brandPrimary },
  modalSub: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F5ECFF',
  },
  cancelText: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
  confirmBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.brandPrimary,
  },
  confirmText: { fontFamily: fonts.bold, fontSize: 14, color: '#FFFFFF' },
});
