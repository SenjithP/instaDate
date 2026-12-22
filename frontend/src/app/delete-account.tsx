import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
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
import { ReauthModal } from '../components/ReauthModal';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { useAuth } from '../context/AuthContext';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { proximityApi } from '../services/proximityApi';
import { disconnectSocket } from '../services/socketClient';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

export default function DeleteAccountRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { logout } = useAuth();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);
  const [exitReason, setExitReason] = useState('');
  const [showReauth, setShowReauth] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const executeDelete = async (reauthToken: string) => {
    setShowReauth(false);
    if (deleting) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      await proximityApi.deleteAccount(
        reauthToken,
        exitReason.trim() || undefined
      );
      disconnectSocket();
      await logout();
      router.replace('/');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to delete account.'
      );
    } finally {
      setDeleting(false);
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
          testID="delete-account-back-btn"
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <Text
          style={[
            styles.headerTitle,
            { fontSize: scaleFont(19, textScale), color: a11y.textPrimary },
          ]}
          testID="delete-account-title"
        >
          Delete Account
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
        <View style={styles.card}>
          <Text style={styles.warningTitle}>30-Day Deletion Grace Period</Text>
          <Text style={styles.cardSub}>
            Deleting your account immediately deactivates your profile, revokes
            all active sessions, and removes you from Radar and Discover. Your
            data enters a 30-day soft-delete grace period before permanent
            purge, while legally required safety records are retained per policy.
          </Text>

          <Text style={styles.label}>Optional reason for leaving (max 500 chars)</Text>
          <TextInput
            value={exitReason}
            onChangeText={setExitReason}
            maxLength={500}
            multiline
            placeholder="Tell us why you are leaving (optional)"
            placeholderTextColor="#9A8CB5"
            style={styles.input}
            testID="delete-account-reason-input"
          />

          {errorMsg ? (
            <Text style={styles.errorText} testID="delete-account-error-text">
              {errorMsg}
            </Text>
          ) : null}

          <View style={styles.actionsRow}>
            <Pressable
              onPress={() => router.back()}
              disabled={deleting}
              style={styles.cancelBtn}
              testID="delete-account-cancel-btn"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => setShowReauth(true)}
              disabled={deleting}
              style={styles.deleteBtn}
              testID="delete-account-confirm-btn"
            >
              <Text style={styles.deleteText}>
                {deleting ? 'Deleting...' : 'Delete Account'}
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      <ReauthModal
        visible={showReauth}
        action="DELETE_ACCOUNT"
        title="Confirm Account Deletion"
        subtitle="Fresh identity confirmation is required before deleting your account."
        onCancel={() => setShowReauth(false)}
        onSuccess={(token) => void executeDelete(token)}
      />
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
  headerTitle: { fontFamily: fonts.bold, fontSize: 18, color: '#BE123C' },
  placeholder: { width: 36 },
  content: { paddingTop: 6, gap: 12 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FECDD3',
    padding: 16,
    gap: 10,
  },
  warningTitle: { fontFamily: fonts.extraBold, fontSize: 16, color: '#BE123C' },
  cardSub: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  label: { fontFamily: fonts.semiBold, fontSize: 12, color: colors.textSecondary },
  input: {
    backgroundColor: '#FBF7FF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 72,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textPrimary,
    textAlignVertical: 'top',
  },
  errorText: { fontFamily: fonts.semiBold, fontSize: 12, color: '#B91C1C' },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F5ECFF',
    alignItems: 'center',
  },
  cancelText: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
  deleteBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#BE123C',
    alignItems: 'center',
  },
  deleteText: { fontFamily: fonts.bold, fontSize: 14, color: '#FFFFFF' },
});
