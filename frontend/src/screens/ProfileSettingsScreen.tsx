import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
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
import { CheckBadgeIcon, ChevronRightIcon } from '../components/MediaPromptsIcons';
import { EmergencyContactModal } from '../components/proximity/EmergencyContactModal';
import { PurpleToggleSwitch } from '../components/PurpleToggleSwitch';
import { useAuth } from '../context/AuthContext';
import { useDiscovery } from '../context/DiscoveryContext';
import { proximityApi, type UserSettingsPayload } from '../services/proximityApi';
import { disconnectSocket } from '../services/socketClient';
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
  const { user, logout } = useAuth();
  const { emergencyContact } = useDiscovery();
  const [isPaused, setIsPaused] = useState(false);
  const [settings, setSettings] = useState<UserSettingsPayload['settings']>({
    notifications: { matches: true, invites: true, messages: true, mutedMatchIds: [] },
    privacy: { hideAge: false, hideDistance: false, incognito: false },
    verifiedOnly: false,
    womenFirstOnly: false,
  });
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [exitReason, setExitReason] = useState('');

  useEffect(() => {
    void proximityApi
      .getSettings()
      .then((res) => {
        setSettings(res.settings);
        setIsPaused(res.isPaused);
      })
      .catch(() => {
        // Non-blocking initial load
      });
  }, []);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const age = computeLocalAge(user?.dateOfBirth);
  const primaryPhoto = user?.media?.[0]?.url;

  const handleTogglePause = async (next: boolean) => {
    setIsPaused(next);
    try {
      await proximityApi.updateSettings({ isPaused: next });
    } catch {
      setIsPaused(!next);
    }
  };

  const updatePartialSettings = async (
    patch: Parameters<typeof proximityApi.updateSettings>[0]
  ) => {
    try {
      const res = await proximityApi.updateSettings(patch);
      setSettings(res.settings);
    } catch (err) {
      Alert.alert(
        'Update failed',
        err instanceof Error ? err.message : 'Could not update setting.'
      );
    }
  };

  const confirmDeleteAccount = async () => {
    try {
      await proximityApi.deleteAccount(exitReason.trim() || undefined);
      setShowDeleteModal(false);
      disconnectSocket();
      await logout();
      router.replace('/');
    } catch (err) {
      Alert.alert(
        'Delete failed',
        err instanceof Error ? err.message : 'Could not delete account.'
      );
    }
  };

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
          <Pressable
            onPress={() => router.push('/edit-profile')}
            style={styles.rowCard}
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Edit profile</Text>
              <Text style={styles.rowSub}>Photos and prompts</Text>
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

          <View style={styles.rowCard}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Verified-only radar</Text>
              <Text style={styles.rowSub}>Only show photo-verified profiles</Text>
            </View>
            <PurpleToggleSwitch
              value={settings.verifiedOnly}
              onValueChange={(next) =>
                void updatePartialSettings({ verifiedOnly: next })
              }
              accessibilityLabel="Verified-only radar"
            />
          </View>

          <View style={styles.rowCard}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Women-first control</Text>
              <Text style={styles.rowSub}>Prioritize women-first safety mode</Text>
            </View>
            <PurpleToggleSwitch
              value={settings.womenFirstOnly}
              onValueChange={(next) =>
                void updatePartialSettings({ womenFirstOnly: next })
              }
              accessibilityLabel="Women-first control"
            />
          </View>

          <View style={styles.rowCard}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Match & invite notifications</Text>
              <Text style={styles.rowSub}>Instant alerts for nearby matches</Text>
            </View>
            <PurpleToggleSwitch
              value={settings.notifications.matches}
              onValueChange={(next) =>
                void updatePartialSettings({
                  notifications: { matches: next, invites: next },
                })
              }
              accessibilityLabel="Match notifications"
            />
          </View>

          <View style={styles.rowCard}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Chat message notifications</Text>
              <Text style={styles.rowSub}>Alerts for new messages</Text>
            </View>
            <PurpleToggleSwitch
              value={settings.notifications.messages}
              onValueChange={(next) =>
                void updatePartialSettings({ notifications: { messages: next } })
              }
              accessibilityLabel="Message notifications"
            />
          </View>

          <View style={styles.rowCard}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Incognito mode</Text>
              <Text style={styles.rowSub}>Browse quietly when Discovery is ON</Text>
            </View>
            <PurpleToggleSwitch
              value={settings.privacy.incognito}
              onValueChange={(next) =>
                void updatePartialSettings({ privacy: { incognito: next } })
              }
              accessibilityLabel="Incognito mode"
            />
          </View>

          <View style={styles.rowCard}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Hide distance</Text>
              <Text style={styles.rowSub}>Mask exact distance band</Text>
            </View>
            <PurpleToggleSwitch
              value={settings.privacy.hideDistance}
              onValueChange={(next) =>
                void updatePartialSettings({ privacy: { hideDistance: next } })
              }
              accessibilityLabel="Hide distance"
            />
          </View>

          <Pressable
            onPress={() => router.push('/safety-center')}
            style={styles.rowCard}
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Blocked list & Safety Center</Text>
              <Text style={styles.rowSub}>Manage blocked profiles</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/device-sessions')}
            style={styles.rowCard}
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Device sessions</Text>
              <Text style={styles.rowSub}>Manage active sessions on all devices</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <View style={styles.rowCard}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Pause account</Text>
              <Text style={styles.rowSub}>Hide your profile from Radar</Text>
            </View>
            <PurpleToggleSwitch
              value={isPaused}
              onValueChange={(next) => void handleTogglePause(next)}
              accessibilityLabel="Pause account"
            />
          </View>

          <Pressable
            onPress={() => {
              disconnectSocket();
              void logout();
            }}
            style={styles.rowCard}
          >
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Log out</Text>
              <Text style={styles.rowSub}>Sign out of this device</Text>
            </View>
            <ChevronRightIcon size={20} color={colors.brandPrimary} />
          </Pressable>

          <Pressable
            onPress={() => setShowDeleteModal(true)}
            style={[styles.rowCard, styles.dangerCard]}
          >
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, styles.dangerText]}>
                Delete account
              </Text>
              <Text style={styles.rowSub}>Remove all data</Text>
            </View>
            <ChevronRightIcon size={20} color="#BE123C" />
          </Pressable>
        </View>
      </ScrollView>

      <EmergencyContactModal
        visible={showEmergencyModal}
        onClose={() => setShowEmergencyModal(false)}
      />

      <Modal
        visible={showDeleteModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDeleteModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.deleteModalCard}>
            <Text style={styles.deleteTitle}>Delete account?</Text>
            <Text style={styles.deleteSub}>
              Optional: tell us why you&apos;re leaving so we can improve.
            </Text>
            <TextInput
              value={exitReason}
              onChangeText={setExitReason}
              placeholder="e.g. Met someone, taking a break..."
              placeholderTextColor={colors.textPlaceholder}
              style={styles.exitInput}
            />
            <Pressable
              onPress={() => void confirmDeleteAccount()}
              style={styles.confirmDeleteBtn}
            >
              <Text style={styles.confirmDeleteText}>
                Permanently Delete Account
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setShowDeleteModal(false)}
              style={styles.cancelDeleteBtn}
            >
              <Text style={styles.cancelDeleteText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
