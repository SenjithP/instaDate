import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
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
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { ChevronRightIcon } from '../components/MediaPromptsIcons';
import { PurpleToggleSwitch } from '../components/PurpleToggleSwitch';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { useAuth } from '../context/AuthContext';
import { useUserSettings } from '../hooks/useUserSettings';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { disconnectSocket } from '../services/socketClient';
import { colors, fonts } from '../theme/tokens';

export default function AccountSettingsRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { logout } = useAuth();
  const { textScale, highContrast } = useAccessibility();
  const { isPaused, pauseError, pausePending, togglePause } = useUserSettings();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const confirmLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      disconnectSocket();
      await logout();
      setShowLogoutModal(false);
      router.replace('/');
    } finally {
      setLoggingOut(false);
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
          testID="account-settings-back-btn"
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <Text
          style={[styles.headerTitle, { fontSize: Math.round(18 * textScale) }]}
          testID="account-settings-title"
        >
          Account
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
        <Pressable
          onPress={() => router.push('/blocked-users' as never)}
          style={[styles.rowCard, highContrast && styles.highContrastCard]}
          testID="account-blocked-users-btn"
        >
          <View style={styles.rowCopy}>
            <Text style={[styles.rowTitle, { fontSize: Math.round(15 * textScale) }]}>
              Blocked users
            </Text>
            <Text style={styles.rowSub}>Review and unblock profiles</Text>
          </View>
          <ChevronRightIcon size={20} color={colors.brandPrimary} />
        </Pressable>

        <Pressable
          onPress={() => router.push('/device-sessions')}
          style={[styles.rowCard, highContrast && styles.highContrastCard]}
          testID="account-device-sessions-btn"
        >
          <View style={styles.rowCopy}>
            <Text style={[styles.rowTitle, { fontSize: Math.round(15 * textScale) }]}>
              Device sessions
            </Text>
            <Text style={styles.rowSub}>Manage signed-in devices</Text>
          </View>
          <ChevronRightIcon size={20} color={colors.brandPrimary} />
        </Pressable>

        <View style={[styles.rowCard, highContrast && styles.highContrastCard]}>
          <View style={styles.rowCopy}>
            <Text style={[styles.rowTitle, { fontSize: Math.round(15 * textScale) }]}>
              Pause account
            </Text>
            <Text style={styles.rowSub}>
              {pausePending ? 'Updating pause status...' : 'Hide your profile from discovery'}
            </Text>
          </View>
          <PurpleToggleSwitch
            value={isPaused}
            onValueChange={(next) => void togglePause(next)}
            accessibilityLabel="Pause account"
          />
        </View>

        {pauseError ? (
          <View style={styles.errorBox} testID="account-pause-error-banner">
            <Text style={styles.errorText}>{pauseError}</Text>
            <Pressable
              onPress={() => void togglePause(!isPaused)}
              disabled={pausePending}
              testID="account-pause-retry-btn"
            >
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        <Pressable
          onPress={() => setShowLogoutModal(true)}
          style={[styles.rowCard, highContrast && styles.highContrastCard]}
          testID="account-logout-btn"
        >
          <View style={styles.rowCopy}>
            <Text style={[styles.rowTitle, { fontSize: Math.round(15 * textScale) }]}>
              Log out
            </Text>
            <Text style={styles.rowSub}>Sign out of this device only</Text>
          </View>
          <ChevronRightIcon size={20} color={colors.brandPrimary} />
        </Pressable>

        <Pressable
          onPress={() => router.push('/delete-account' as never)}
          style={[styles.rowCard, styles.dangerCard]}
          testID="account-delete-btn"
        >
          <View style={styles.rowCopy}>
            <Text style={[styles.rowTitle, styles.dangerText, { fontSize: Math.round(15 * textScale) }]}>
              Delete account
            </Text>
            <Text style={styles.rowSub}>Deactivate & schedule removal</Text>
          </View>
          <ChevronRightIcon size={20} color="#BE123C" />
        </Pressable>
      </ScrollView>

      <Modal
        visible={showLogoutModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLogoutModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard} testID="account-logout-modal">
            <Text style={styles.modalTitle}>Log out of this device?</Text>
            <Text style={styles.modalSub}>
              Other signed-in devices will remain active.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setShowLogoutModal(false)}
                disabled={loggingOut}
                style={styles.cancelBtn}
                testID="account-logout-cancel-btn"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void confirmLogout()}
                disabled={loggingOut}
                style={styles.confirmBtn}
                testID="account-logout-confirm-btn"
              >
                <Text style={styles.confirmText}>
                  {loggingOut ? 'Logging out...' : 'Confirm'}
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
  highContrastCard: { borderColor: colors.brandPrimary, borderWidth: 2 },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  rowSub: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary },
  dangerCard: { borderColor: '#FECDD3' },
  dangerText: { color: '#BE123C' },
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
