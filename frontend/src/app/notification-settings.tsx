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
import { PurpleToggleSwitch } from '../components/PurpleToggleSwitch';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { ErrorState } from '../components/recovery/ErrorState';
import { useKeyedSafeSubmission } from '../hooks/useSafeSubmission';
import { useUserSettings } from '../hooks/useUserSettings';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

export default function NotificationSettingsRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { settings, error, loadSettings, updatePartialSettings } =
    useUserSettings();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const [pendingPatches, setPendingPatches] = useState<
    Record<string, Parameters<typeof updatePartialSettings>[0]>
  >({});

  const qh = settings.notifications.quietHours ?? {
    enabled: false,
    startHour: 22,
    startMinute: 0,
    endHour: 7,
    endMinute: 0,
    timezone: 'UTC',
  };

  const [startHour, setStartHour] = useState(String(qh.startHour));
  const [endHour, setEndHour] = useState(String(qh.endHour));
  const [timezone, setTimezone] = useState(qh.timezone);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const { submitForKey, isKeySubmitting } = useKeyedSafeSubmission(
    async (
      key: string,
      patch: Parameters<typeof updatePartialSettings>[0]
    ) => {
      setSaveErrors((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setPendingPatches((prev) => ({ ...prev, [key]: patch }));
      try {
        await updatePartialSettings(patch);
        setPendingPatches((prev) => {
          if (!(key in prev)) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to save notification setting.';
        setSaveErrors((prev) => ({ ...prev, [key]: msg }));
      }
    }
  );

  const updateNotif = (
    key: string,
    patch: Parameters<typeof updatePartialSettings>[0]
  ) => submitForKey(key, key, patch);

  const savingQuietHours = isKeySubmitting('quietHours');

  const submitQuietHours = (enabled: boolean) => {
    const parsedStart = Math.min(23, Math.max(0, Number(startHour) || 0));
    const parsedEnd = Math.min(23, Math.max(0, Number(endHour) || 0));
    const patch: Parameters<typeof updatePartialSettings>[0] = {
      notifications: {
        quietHours: {
          enabled,
          startHour: parsedStart,
          startMinute: 0,
          endHour: parsedEnd,
          endMinute: 0,
          timezone: timezone.trim() || 'UTC',
        },
      },
    };
    return updateNotif('quietHours', patch);
  };

  const failedEntries = Object.entries(saveErrors)
    .map(([key, message]) => ({
      key,
      message,
      patch: pendingPatches[key],
    }))
    .filter(
      (
        entry
      ): entry is {
        key: string;
        message: string;
        patch: Parameters<typeof updatePartialSettings>[0];
      } => Boolean(entry.patch)
    );

  const combinedSaveError =
    failedEntries.length > 0
      ? failedEntries.map((entry) => entry.message).join(' ')
      : null;

  const handleRetry = () => {
    if (failedEntries.length > 0) {
      for (const entry of failedEntries) {
        void updateNotif(entry.key, entry.patch);
      }
    } else {
      void loadSettings();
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
          testID="notifications-back-btn"
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <Text
          style={[
            styles.headerTitle,
            { fontSize: scaleFont(19, textScale), color: a11y.textPrimary },
          ]}
          testID="notifications-screen-title"
        >
          Notifications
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
        {(error || combinedSaveError) ? (
          <View testID="notifications-error-banner">
            <ErrorState
              message={
                combinedSaveError ??
                error ??
                'Unable to update notification settings.'
              }
              onRetry={handleRetry}
              onBack={() => router.back()}
              testID="notifications"
            />
          </View>
        ) : null}

        <View
          style={[
            styles.rowCard,
            {
              backgroundColor: a11y.cardBackground,
              borderColor: a11y.cardBorder,
              borderWidth: highContrast ? 1.5 : 1,
            },
          ]}
        >
          <View style={styles.rowCopy}>
            <Text style={[styles.rowTitle, { fontSize: scaleFont(15, textScale), color: a11y.textPrimary }]}>
              Match notifications
            </Text>
            <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
              Alerts when you get a new match
            </Text>
          </View>
          <PurpleToggleSwitch
            value={settings.notifications.matches}
            onValueChange={(next) =>
              void updateNotif('matches', { notifications: { matches: next } })
            }
            accessibilityLabel="Match notifications"
          />
        </View>

        <View
          style={[
            styles.rowCard,
            {
              backgroundColor: a11y.cardBackground,
              borderColor: a11y.cardBorder,
              borderWidth: highContrast ? 1.5 : 1,
            },
          ]}
        >
          <View style={styles.rowCopy}>
            <Text style={[styles.rowTitle, { fontSize: scaleFont(15, textScale), color: a11y.textPrimary }]}>
              Date invitation notifications
            </Text>
            <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
              Alerts for date proposals & updates
            </Text>
          </View>
          <PurpleToggleSwitch
            value={settings.notifications.invites}
            onValueChange={(next) =>
              void updateNotif('invites', { notifications: { invites: next } })
            }
            accessibilityLabel="Date invitation notifications"
          />
        </View>

        <View
          style={[
            styles.rowCard,
            {
              backgroundColor: a11y.cardBackground,
              borderColor: a11y.cardBorder,
              borderWidth: highContrast ? 1.5 : 1,
            },
          ]}
        >
          <View style={styles.rowCopy}>
            <Text style={[styles.rowTitle, { fontSize: scaleFont(15, textScale), color: a11y.textPrimary }]}>
              Chat message notifications
            </Text>
            <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
              Alerts for new chat messages
            </Text>
          </View>
          <PurpleToggleSwitch
            value={settings.notifications.messages}
            onValueChange={(next) =>
              void updateNotif('messages', { notifications: { messages: next } })
            }
            accessibilityLabel="Chat message notifications"
          />
        </View>

        <View
          style={[
            styles.rowCard,
            {
              backgroundColor: a11y.cardBackground,
              borderColor: a11y.cardBorder,
              borderWidth: highContrast ? 1.5 : 1,
            },
          ]}
        >
          <View style={styles.rowCopy}>
            <Text style={[styles.rowTitle, { fontSize: scaleFont(15, textScale), color: a11y.textPrimary }]}>
              Promotional notifications
            </Text>
            <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
              Occasional product updates & tips
            </Text>
          </View>
          <PurpleToggleSwitch
            value={Boolean(settings.notifications.promotions)}
            onValueChange={(next) =>
              void updateNotif('promotions', {
                notifications: { promotions: next },
              })
            }
            accessibilityLabel="Promotional notifications"
          />
        </View>

        <View
          style={[
            styles.card,
            {
              backgroundColor: a11y.cardBackground,
              borderColor: a11y.cardBorder,
              borderWidth: highContrast ? 1.5 : 1,
            },
          ]}
        >
          <View style={styles.qhHeader}>
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { fontSize: scaleFont(15, textScale), color: a11y.textPrimary }]}>
                Quiet hours
              </Text>
              <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
                Pause non-emergency alerts during overnight or scheduled hours
              </Text>
            </View>
            <PurpleToggleSwitch
              value={Boolean(qh.enabled)}
              onValueChange={(next) => void submitQuietHours(next)}
              accessibilityLabel="Quiet hours"
            />
          </View>

          <View style={styles.qhRow}>
            <View style={styles.qhField}>
              <Text style={[styles.fieldLabel, { fontSize: scaleFont(12, textScale), color: a11y.textPrimary }]}>
                Start Hour (0-23)
              </Text>
              <TextInput
                value={startHour}
                onChangeText={setStartHour}
                keyboardType="number-pad"
                style={[styles.input, { fontSize: scaleFont(14, textScale), color: a11y.textPrimary, borderColor: a11y.cardBorder }]}
                testID="quiet-hours-start-input"
              />
            </View>
            <View style={styles.qhField}>
              <Text style={[styles.fieldLabel, { fontSize: scaleFont(12, textScale), color: a11y.textPrimary }]}>
                End Hour (0-23)
              </Text>
              <TextInput
                value={endHour}
                onChangeText={setEndHour}
                keyboardType="number-pad"
                style={[styles.input, { fontSize: scaleFont(14, textScale), color: a11y.textPrimary, borderColor: a11y.cardBorder }]}
                testID="quiet-hours-end-input"
              />
            </View>
          </View>

          <Text style={[styles.fieldLabel, { fontSize: scaleFont(12, textScale), color: a11y.textPrimary }]}>
            Timezone (IANA)
          </Text>
          <TextInput
            value={timezone}
            onChangeText={setTimezone}
            placeholder="e.g. Asia/Kolkata"
            style={[styles.input, { fontSize: scaleFont(14, textScale), color: a11y.textPrimary, borderColor: a11y.cardBorder }]}
            testID="quiet-hours-timezone-input"
          />

          <Pressable
            onPress={() => void submitQuietHours(Boolean(qh.enabled))}
            disabled={savingQuietHours}
            style={[styles.saveBtn, savingQuietHours && { opacity: 0.6 }]}
            testID="quiet-hours-save-btn"
          >
            <Text style={[styles.saveBtnText, { fontSize: scaleFont(14, textScale) }]}>
              {savingQuietHours ? 'Saving Quiet Hours...' : 'Save Quiet Hours'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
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
    gap: 10,
  },
  qhHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  qhRow: { flexDirection: 'row', gap: 10 },
  qhField: { flex: 1, gap: 4 },
  fieldLabel: { fontFamily: fonts.semiBold, fontSize: 12, color: colors.textSecondary },
  input: {
    backgroundColor: '#FBF7FF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textPrimary,
  },
  saveBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  saveBtnText: { fontFamily: fonts.bold, fontSize: 13, color: '#FFFFFF' },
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
});
