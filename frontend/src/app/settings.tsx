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
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

export default function SettingsRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { logout } = useAuth();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);
  const {
    isPaused,
    error: settingsError,
    pauseError,
    pausePending,
    loadSettings,
    togglePause,
  } = useUserSettings();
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
          testID="settings-back-btn"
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
          testID="settings-screen-title"
        >
          Settings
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
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.rowsStack}>
          {settingsError ? (
            <View
              style={[styles.rowCard, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
              testID="settings-error-banner"
            >
              <View style={styles.rowCopy}>
                <Text style={[styles.rowTitle, { color: '#991B1B' }]}>
                  Offline or connection issue
                </Text>
                <Text style={[styles.rowSub, { color: '#B91C1C' }]}>{settingsError}</Text>
              </View>
              <Pressable
                onPress={() => void loadSettings()}
                testID="settings-retry-btn"
                style={styles.retryBtn}
              >
                <Text style={styles.retryBtnText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <Pressable accessibilityRole="button" onPress={() => router.push('/legal')} style={styles.rowCard}>
            <Text style={styles.rowTitle}>Terms, privacy and account deletion</Text>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/privacy-settings' as never)}
            style={styles.rowCard}
            testID="settings-privacy-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Privacy</Text>
              <Text style={styles.rowSub}>
                Visibility, Invisible Mode, distance & activity
              </Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/notification-settings' as never)}
            style={styles.rowCard}
            testID="settings-notifications-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Notifications</Text>
              <Text style={styles.rowSub}>
                Matches, invitations, messages, promotions & quiet hours
              </Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/accessibility' as never)}
            style={styles.rowCard}
            testID="settings-accessibility-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Accessibility</Text>
              <Text style={styles.rowSub}>
                Reduced motion, text size, high contrast & haptics
              </Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/blocked-users' as never)}
            style={styles.rowCard}
            testID="settings-blocked-users-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Blocked users</Text>
              <Text style={styles.rowSub}>Review and manage blocked profiles</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/device-sessions')}
            style={styles.rowCard}
            testID="settings-device-sessions-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Device sessions</Text>
              <Text style={styles.rowSub}>Manage active sessions on all devices</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/export-data' as never)}
            style={styles.rowCard}
            testID="settings-export-data-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Export my data</Text>
              <Text style={styles.rowSub}>Request a copy of your account data</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/account-settings' as never)}
            style={styles.rowCard}
            testID="settings-account-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Account</Text>
              <Text style={styles.rowSub}>
                Blocked users, sessions, pause, logout & deletion
              </Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/help-center')}
            style={styles.rowCard}
            testID="settings-help-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Help</Text>
              <Text style={styles.rowSub}>Help Center & support tickets</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/safety-center')}
            style={styles.rowCard}
            testID="settings-safety-center-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Safety Center</Text>
              <Text style={styles.rowSub}>Trusted contacts, reporting & safety guides</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/premium' as never)}
            style={styles.rowCard}
            testID="settings-premium-preview-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>PurpleFlag Access & Preview</Text>
              <Text style={styles.rowSub}>Free access details & optional research preview</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <View style={styles.rowCard}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Pause account</Text>
              <Text style={styles.rowSub}>
                {pausePending ? 'Updating pause status...' : 'Hide your profile from Radar'}
              </Text>
            </View>
            <PurpleToggleSwitch
              value={isPaused}
              onValueChange={(next) => void togglePause(next)}
              accessibilityLabel="Pause account"
            />
          </View>

          {pauseError ? (
            <View
              style={[styles.rowCard, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
              testID="settings-pause-error-banner"
            >
              <View style={styles.rowCopy}>
                <Text style={[styles.rowTitle, { color: '#991B1B' }]}>
                  Pause update failed
                </Text>
                <Text style={[styles.rowSub, { color: '#B91C1C' }]}>{pauseError}</Text>
              </View>
              <Pressable
                onPress={() => void togglePause(!isPaused)}
                disabled={pausePending}
                testID="settings-pause-retry-btn"
                style={styles.retryBtn}
              >
                <Text style={styles.retryBtnText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <Pressable
            onPress={() => setShowLogoutModal(true)}
            disabled={loggingOut}
            style={styles.rowCard}
            testID="settings-logout-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Log out</Text>
              <Text style={styles.rowSub}>Sign out of this device only</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/delete-account' as never)}
            style={[styles.rowCard, styles.dangerCard]}
            testID="settings-delete-account-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, styles.dangerText]}>Delete account</Text>
              <Text style={styles.rowSub}>Deactivate & schedule removal</Text>
            </View>
            <ChevronRightIcon size={20} color="#BE123C" />
          </Pressable>
        </View>
      </ScrollView>

      <Modal
        visible={showLogoutModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLogoutModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard} testID="logout-confirm-modal">
            <Text style={styles.modalTitle}>Log out of this device?</Text>
            <Text style={styles.modalSub}>
              Other signed-in devices will remain active.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setShowLogoutModal(false)}
                disabled={loggingOut}
                style={styles.cancelBtn}
                testID="logout-cancel-btn"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void confirmLogout()}
                disabled={loggingOut}
                style={styles.confirmBtn}
                testID="logout-confirm-btn"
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
  content: { paddingTop: 6 },
  rowsStack: { gap: 10 },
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
  retryBtn: {
    backgroundColor: '#991B1B',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  retryBtnText: { fontFamily: fonts.bold, fontSize: 12, color: '#FFFFFF' },
  dangerCard: { borderColor: '#FECDD3' },
  dangerText: { color: '#BE123C' },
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
