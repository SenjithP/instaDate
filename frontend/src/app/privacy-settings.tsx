import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PurpleToggleSwitch } from '../components/PurpleToggleSwitch';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { SelectablePillChip } from '../components/aboutMe/SelectablePillChip';
import { ErrorState } from '../components/recovery/ErrorState';
import { useKeyedSafeSubmission } from '../hooks/useSafeSubmission';
import { useUserSettings } from '../hooks/useUserSettings';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

const VISIBILITY_OPTIONS: {
  value: 'public' | 'contacts-only' | 'hidden';
  label: string;
}[] = [
  { value: 'public', label: 'Public' },
  { value: 'contacts-only', label: 'Contacts Only' },
  { value: 'hidden', label: 'Hidden' },
];

export default function PrivacySettingsRoute() {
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

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const { submitForKey } = useKeyedSafeSubmission(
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
          err instanceof Error ? err.message : 'Unable to save privacy setting.';
        setSaveErrors((prev) => ({ ...prev, [key]: msg }));
      }
    }
  );

  const updatePrivacy = (
    key: string,
    patch: Parameters<typeof updatePartialSettings>[0]
  ) => submitForKey(key, key, patch);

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
        void updatePrivacy(entry.key, entry.patch);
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
          testID="privacy-back-btn"
        >
          <BackArrowIcon size={22} color={a11y.textPrimary} />
        </Pressable>
        <Text
          style={[
            styles.headerTitle,
            { fontSize: scaleFont(19, textScale), color: a11y.textPrimary },
          ]}
          testID="privacy-screen-title"
        >
          Privacy Settings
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
          <View testID="privacy-error-banner">
            <ErrorState
              message={
                combinedSaveError ?? error ?? 'Unable to update privacy settings.'
              }
              onRetry={handleRetry}
              onBack={() => router.back()}
              testID="privacy"
            />
          </View>
        ) : null}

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
          <Text style={[styles.rowTitle, { fontSize: scaleFont(15, textScale), color: a11y.textPrimary }]}>
            Profile Visibility
          </Text>
          <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
            Control who can discover your profile
          </Text>
          <View style={styles.chipsRow}>
            {VISIBILITY_OPTIONS.map((opt) => (
              <SelectablePillChip
                key={opt.value}
                label={opt.label}
                selected={settings.privacy.visibility === opt.value}
                onPress={() =>
                  void updatePrivacy('visibility', {
                    privacy: { visibility: opt.value },
                  })
                }
              />
            ))}
          </View>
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
              Invisible Mode
            </Text>
            <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
              Browse without appearing in Radar or Discover
            </Text>
          </View>
          <PurpleToggleSwitch
            value={Boolean(
              settings.privacy.invisibleMode ?? settings.privacy.incognito
            )}
            onValueChange={(next) =>
              void updatePrivacy('invisibleMode', {
                privacy: { incognito: next, invisibleMode: next },
              })
            }
            accessibilityLabel="Invisible Mode"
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
              Show Last Active
            </Text>
            <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
              Display recent activity status to matches
            </Text>
          </View>
          <PurpleToggleSwitch
            value={Boolean(settings.privacy.showLastActive)}
            onValueChange={(next) =>
              void updatePrivacy('showLastActive', {
                privacy: { showLastActive: next },
              })
            }
            accessibilityLabel="Show Last Active"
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
              Hide Distance
            </Text>
            <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
              Mask distance band across Radar and Discover
            </Text>
          </View>
          <PurpleToggleSwitch
            value={settings.privacy.hideDistance}
            onValueChange={(next) =>
              void updatePrivacy('hideDistance', {
                privacy: { hideDistance: next },
              })
            }
            accessibilityLabel="Hide Distance"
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
              Hide Age
            </Text>
            <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
              Hide age on discovery cards
            </Text>
          </View>
          <PurpleToggleSwitch
            value={settings.privacy.hideAge}
            onValueChange={(next) =>
              void updatePrivacy('hideAge', { privacy: { hideAge: next } })
            }
            accessibilityLabel="Hide Age"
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
              Verified-only radar
            </Text>
            <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
              Only show photo-verified profiles
            </Text>
          </View>
          <PurpleToggleSwitch
            value={settings.verifiedOnly}
            onValueChange={(next) =>
              void updatePrivacy('verifiedOnly', { verifiedOnly: next })
            }
            accessibilityLabel="Verified-only radar"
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
              Women-first control
            </Text>
            <Text style={[styles.rowSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]}>
              Prioritize women-first safety mode
            </Text>
          </View>
          <PurpleToggleSwitch
            value={settings.womenFirstOnly}
            onValueChange={(next) =>
              void updatePrivacy('womenFirstOnly', { womenFirstOnly: next })
            }
            accessibilityLabel="Women-first control"
          />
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
    gap: 8,
  },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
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
