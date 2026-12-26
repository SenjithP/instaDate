import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { useDiscovery } from '../context/DiscoveryContext';
import {
  EXTENDED_INTENTIONS,
  MAX_INTENTIONS_SELECTION,
  type R1IntentionOption,
} from '../schemas/intentAvailabilitySchema';
import { authApi } from '../services/authApi';
import { colors, fonts, radii, shadows } from '../theme/tokens';

const extendedSet = new Set<string>(EXTENDED_INTENTIONS);

export function GoLiveMoreIntentionsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { goLiveDraft, updateGoLiveDraft } = useDiscovery();

  const [selected, setSelected] = useState<R1IntentionOption[]>(
    () => goLiveDraft.intentions
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const extendedSelectedCount = selected.filter((item) =>
    extendedSet.has(item)
  ).length;

  const toggleExtended = (option: R1IntentionOption) => {
    setErrorMsg(null);
    setSelected((prev) => {
      if (prev.includes(option)) {
        return prev.filter((item) => item !== option);
      }
      const extendedCount = prev.filter((item) => extendedSet.has(item)).length;
      if (extendedCount >= MAX_INTENTIONS_SELECTION) {
        setErrorMsg(
          `You can select up to ${MAX_INTENTIONS_SELECTION} intentions on this page.`
        );
        return prev;
      }
      return [...prev, option];
    });
  };

  const handleSave = async () => {
    if (selected.length === 0 || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await authApi.updateIntentions(selected);
      updateGoLiveDraft({ intentions: selected });
      router.push('/go-live/preferences' as never);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to save extended intentions. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = () => {
    // Preserve previous Step 1 selections without saving unconfirmed extended changes
    router.push('/go-live/preferences' as never);
  };

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <MediaPromptsBackground topSparkleOffset={32} />
      <SafeAreaView style={styles.safeArea}>
        <View style={[styles.topBar, { paddingHorizontal: horizontalPadding }]}>
          <Pressable
            onPress={() => {
              updateGoLiveDraft({ intentions: selected });
              router.replace('/go-live/intentions' as never);
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Back to Intentions"
            testID="go-live-more-intentions-back"
            style={styles.backBtn}
          >
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <View style={styles.stepIndicator}>
            <Text style={styles.stepText}>Step 2 of 4 · Optional</Text>
          </View>
          <View style={styles.topActions}>
            <Pressable
              onPress={handleSkip}
              hitSlop={8}
              accessibilityRole="button"
              testID="go-live-more-intentions-skip"
              style={styles.skipBtn}
            >
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/help-center' as never)}
              hitSlop={8}
              accessibilityRole="button"
              testID="go-live-more-intentions-help"
              style={styles.skipBtn}
            >
              <Text style={styles.skipText}>Help</Text>
            </Pressable>
            <Pressable
              onPress={() => router.replace('/(tabs)' as never)}
              hitSlop={8}
              accessibilityRole="button"
              testID="go-live-more-intentions-exit"
              style={styles.skipBtn}
            >
              <Text style={styles.skipText}>Exit</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingHorizontal: horizontalPadding },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.heading}>More intentions</Text>
          <Text style={styles.subtext}>
            Add optional depth to what you are open to ({extendedSelectedCount}/
            {MAX_INTENTIONS_SELECTION} selected on this page).
          </Text>

          <View style={styles.grid}>
            {EXTENDED_INTENTIONS.map((option) => {
              const active = selected.includes(option);
              return (
                <Pressable
                  key={option}
                  onPress={() => toggleExtended(option)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  testID={`more-intention-chip-${option}`}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text
                    style={[styles.chipText, active && styles.chipTextActive]}
                  >
                    {option}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
              <Pressable
                onPress={() => void handleSave()}
                testID="go-live-more-intentions-retry"
                style={styles.retryBtn}
              >
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.ctaWrap}>
            <PrimaryGradientButton
              label={saving ? 'Saving...' : 'Save & Continue'}
              onPress={() => void handleSave()}
              disabled={selected.length === 0 || saving}
              isDisabledStyle={selected.length === 0 || saving}
              testID="go-live-more-intentions-save"
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safeArea: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.75)',
  },
  stepIndicator: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255,255,255,0.8)',
  },
  stepText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  skipBtn: {
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  skipText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  content: {
    paddingTop: 14,
    paddingBottom: 36,
  },
  heading: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.textPrimary,
    marginBottom: 8,
  },
  subtext: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
    marginBottom: 22,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 22,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceWhiteTranslucent,
    borderWidth: 1.5,
    borderColor: colors.borderInput,
    ...shadows.card,
  },
  chipActive: {
    backgroundColor: '#F6E8FF',
    borderColor: colors.brandPrimary,
  },
  chipText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  chipTextActive: {
    color: colors.brandPrimary,
  },
  errorBox: {
    backgroundColor: '#FFF0F3',
    borderColor: '#B91C1C',
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 12,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#B91C1C',
  },
  retryBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: '#B91C1C',
  },
  retryText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  ctaWrap: {
    marginTop: 8,
  },
});
