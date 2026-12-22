import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { CheckBadgeIcon, ChevronRightIcon } from '../components/MediaPromptsIcons';
import { EmergencyContactModal } from '../components/proximity/EmergencyContactModal';
import { useAuth } from '../context/AuthContext';
import { useDiscovery } from '../context/DiscoveryContext';
import { useUserSettings } from '../hooks/useUserSettings';
import { colors, fonts } from '../theme/tokens';

function computeLocalAge(dob?: string): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  const now = new Date();
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  const m = now.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < d.getUTCDate())) age -= 1;
  return age;
}

export function ProfileSettingsScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const { emergencyContact } = useDiscovery();
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const { error: settingsError, loadSettings } = useUserSettings();

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const age = computeLocalAge(user?.dateOfBirth);
  const primaryPhoto = user?.media?.[0]?.url;

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 24,
            paddingHorizontal: horizontalPadding,
            paddingBottom: 32,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.profileHeader}>
          <View style={styles.avatarCircle}>
            {primaryPhoto ? (
              <Image source={{ uri: primaryPhoto }} style={styles.avatarImg} />
            ) : null}
          </View>
          <Text style={styles.name}>
            {user?.displayName ?? 'Your name'}
            {age !== null ? `, ${age}` : ''}
          </Text>
          {user?.isPhotoVerified && (
            <View style={styles.verifiedRow}>
              <CheckBadgeIcon size={14} color={colors.brandSecondary} />
              <Text style={styles.verifiedText}>Verified</Text>
            </View>
          )}
        </View>

        <View style={styles.rowsStack}>
          {settingsError ? (
            <View
              style={[styles.rowCard, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
              testID="me-settings-error-banner"
            >
              <View style={styles.rowCopy}>
                <Text style={[styles.rowTitle, { color: '#991B1B' }]}>
                  Offline or connection issue
                </Text>
                <Text style={[styles.rowSub, { color: '#B91C1C' }]}>{settingsError}</Text>
              </View>
              <Pressable
                onPress={() => void loadSettings()}
                testID="me-settings-retry-btn"
                style={{
                  backgroundColor: '#991B1B',
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 8,
                }}
              >
                <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: '#FFFFFF' }}>
                  Retry
                </Text>
              </Pressable>
            </View>
          ) : null}

          <Pressable
            onPress={() => router.push('/edit-profile')}
            style={styles.rowCard}
            testID="me-edit-profile-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Edit profile</Text>
              <Text style={styles.rowSub}>Essentials, prompts & personal details</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/manage-photos' as never)}
            style={styles.rowCard}
            testID="me-manage-photos-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Manage photos</Text>
              <Text style={styles.rowSub}>Add, reorder or replace photos</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/profile-preview')}
            style={styles.rowCard}
            testID="me-preview-profile-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Preview profile</Text>
              <Text style={styles.rowSub}>See how others view your profile</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/date-history' as never)}
            style={styles.rowCard}
            testID="me-date-history-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Date history</Text>
              <Text style={styles.rowSub}>Past dates & private feedback</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/safety-center')}
            style={styles.rowCard}
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Safety center</Text>
              <Text style={styles.rowSub}>Trusted contacts, SOS</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/settings' as never)}
            style={styles.rowCard}
            testID="me-settings-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Settings</Text>
              <Text style={styles.rowSub}>Discovery, notifications & privacy</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => setShowEmergencyModal(true)}
            style={styles.rowCard}
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Emergency contact</Text>
              <Text style={styles.rowSub}>
                {emergencyContact
                  ? `${emergencyContact.name} · ${emergencyContact.phone}`
                  : 'Add a trusted contact for SOS & Discovery'}
              </Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>
        </View>
      </ScrollView>

      <EmergencyContactModal
        visible={showEmergencyModal}
        onClose={() => setShowEmergencyModal(false)}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: { flexGrow: 1 },
  profileHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  avatarCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#E2C8FD',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  name: {
    marginTop: 12,
    fontFamily: fonts.extraBold,
    fontSize: 23,
    color: colors.brandPrimary,
  },
  verifiedRow: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  verifiedText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandSecondary,
  },
  rowsStack: { gap: 10 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  rowCopy: { flex: 1, paddingRight: 10 },
  rowTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  rowSub: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  dangerCard: {
    borderColor: '#FECDD3',
    backgroundColor: '#FFF5F7',
  },
  dangerText: {
    color: '#BE123C',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.backdropModal,
    justifyContent: 'center',
    padding: 20,
  },
  deleteModalCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 22,
    gap: 10,
  },
  deleteTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: '#BE123C',
  },
  deleteSub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  exitInput: {
    borderWidth: 1,
    borderColor: colors.borderInput,
    backgroundColor: colors.cardCompletedBg,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  confirmDeleteBtn: {
    height: 48,
    borderRadius: 24,
    backgroundColor: '#BE123C',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  confirmDeleteText: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  cancelDeleteBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  cancelDeleteText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.textMuted,
  },
});
