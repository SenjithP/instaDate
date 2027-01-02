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
import Svg, { Circle } from 'react-native-svg';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { CheckBadgeIcon, ChevronRightIcon } from '../components/MediaPromptsIcons';
import { EmergencyContactModal } from '../components/proximity/EmergencyContactModal';
import { useAuth } from '../context/AuthContext';
import { useDiscovery } from '../context/DiscoveryContext';
import { useUserSettings } from '../hooks/useUserSettings';
import { colors, fonts } from '../theme/tokens';
import { getMissingGoLiveRequirements } from '../utils/communityRulesFlow';

function computeProfileCompletion(user: ReturnType<typeof useAuth>['user']): {
  percentage: number;
  isFullyComplete: boolean;
  nextRoute: string;
} {
  const missingReqs = getMissingGoLiveRequirements(user);
  const hasPhoto = Boolean(user?.media && user.media.length > 0);
  const totalSteps = 5;
  const completedSteps =
    (missingReqs.some((r) => r.key === 'basicDetails') ? 0 : 1) +
    (hasPhoto ? 1 : 0) +
    (missingReqs.some((r) => r.key === 'communityRules') ? 0 : 1) +
    (missingReqs.some((r) => r.key === 'photoVerification') ? 0 : 1) +
    (missingReqs.some((r) => r.key === 'ageAssurance') ? 0 : 1);
  const percentage = Math.round((completedSteps / totalSteps) * 100);
  const nextRoute = !hasPhoto
    ? '/manage-photos'
    : (missingReqs[0]?.route ?? '/edit-profile');
  return {
    percentage,
    isFullyComplete: completedSteps === totalSteps,
    nextRoute,
  };
}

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
  const completion = computeProfileCompletion(user);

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
          <Pressable
            onPress={() => {
              if (completion.isFullyComplete) {
                router.push('/edit-profile');
                return;
              }
              router.push(completion.nextRoute as never);
            }}
            style={styles.avatarRingWrap}
            accessibilityRole={completion.isFullyComplete ? 'image' : 'progressbar'}
            accessibilityValue={
              completion.isFullyComplete
                ? undefined
                : { min: 0, max: 100, now: completion.percentage }
            }
            testID={
              completion.isFullyComplete
                ? 'profile-verified-avatar'
                : 'profile-completion-progress'
            }
          >
            <Svg width={116} height={116} style={styles.progressSvg}>
              <Circle
                cx={58}
                cy={58}
                r={53}
                stroke="rgba(124, 58, 237, 0.16)"
                strokeWidth={5}
                fill="none"
              />
              <Circle
                cx={58}
                cy={58}
                r={53}
                stroke={colors.brandPrimary}
                strokeWidth={5}
                strokeLinecap="round"
                fill="none"
                strokeDasharray={2 * Math.PI * 53}
                strokeDashoffset={
                  2 * Math.PI * 53 * (1 - completion.percentage / 100)
                }
                rotation={-90}
                origin="58, 58"
              />
            </Svg>
            <View style={styles.avatarCircle}>
              {primaryPhoto ? (
                <Image source={{ uri: primaryPhoto }} style={styles.avatarImg} />
              ) : null}
            </View>
            {!completion.isFullyComplete && (
              <View style={styles.percentPill}>
                <Text style={styles.percentPillText}>
                  {completion.percentage}%
                </Text>
              </View>
            )}
          </Pressable>

          <Text style={styles.name}>
            {user?.displayName ?? 'Your name'}
            {age !== null ? `, ${age}` : ''}
          </Text>

          {completion.isFullyComplete ? (
            <View style={styles.verifiedRow} testID="profile-verified-badge">
              <CheckBadgeIcon size={15} color={colors.brandSecondary} />
              <Text style={styles.verifiedText}>Verified</Text>
            </View>
          ) : (
            <Pressable
              onPress={() => router.push(completion.nextRoute as never)}
              style={styles.completeProfilePill}
              testID="profile-complete-cta"
            >
              <Text style={styles.completeProfilePillText}>
                Complete my profile
              </Text>
            </Pressable>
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
              <Text style={styles.rowTitle}>Enhance &amp; preview profile</Text>
              <Text style={styles.rowSub}>Edit details, photos &amp; view how others see you</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/go-live/intentions' as never)}
            style={styles.rowCard}
            testID="me-live-preferences-btn"
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Live preferences</Text>
              <Text style={styles.rowSub}>Set intentions, vibe &amp; availability for one-tap Go Live</Text>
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

          {!user?.isAgeVerified && (
            <Pressable
              onPress={() => router.push('/age-assurance?fromProfile=1' as never)}
              style={styles.rowCard}
              testID="me-verify-id-btn"
            >
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>Verify Government ID</Text>
                <Text style={styles.rowSub}>
                  Complete before your first swipe to unlock discovery
                </Text>
              </View>
              <ChevronRightIcon size={20} color={colors.brandPrimary} />
            </Pressable>
          )}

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
  avatarRingWrap: {
    width: 116,
    height: 116,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  progressSvg: {
    position: 'absolute',
    top: 0,
    left: 0,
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
  percentPill: {
    position: 'absolute',
    bottom: -4,
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: colors.brandPrimary,
    shadowColor: colors.brandPrimary,
    shadowOpacity: 0.14,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  percentPillText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.brandPrimary,
  },
  completeProfilePill: {
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(124, 58, 237, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.25)',
  },
  completeProfilePillText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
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
