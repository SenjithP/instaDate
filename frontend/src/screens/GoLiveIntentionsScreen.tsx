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
  PRIMARY_INTENTIONS,
  type R1IntentionOption,
} from '../schemas/intentAvailabilitySchema';
import { authApi } from '../services/authApi';
import { colors, fonts, radii, shadows } from '../theme/tokens';

const extendedSet = new Set<string>(EXTENDED_INTENTIONS);

export function GoLiveIntentionsScreen() {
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

  const toggleIntention = (option: R1IntentionOption) => {
    setErrorMsg(null);
    setSelected((prev) => {
      if (prev.includes(option)) {
        return prev.filter((item) => item !== option);
      }
      if (prev.length >= MAX_INTENTIONS_SELECTION) {
        setErrorMsg(
          `You can select up to ${MAX_INTENTIONS_SELECTION} intentions across all options.`
        );
        return prev;
      }
      return [...prev, option];
    });
  };

  const handleNext = async () => {
    if (selected.length === 0 || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await authApi.updateIntentions(selected);
      updateGoLiveDraft({ intentions: selected });
      router.push('/go-live/more-intentions' as never);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to save intentions. Please try again.'
      );
    } finally {
      setSaving(false);
    }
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
            onPress={() => router.replace('/(tabs)' as never)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Back to Home"
            testID="go-live-intentions-back"
            style={styles.backBtn}
          >
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <View style={styles.stepIndicator}>
            <Text style={styles.stepText}>Step 1 of 4</Text>
          </View>
          <View style={styles.topActions}>
            <Pressable
              onPress={() => router.push('/help-center' as never)}
              hitSlop={8}
              accessibilityRole="button"
              testID="go-live-intentions-help"
              style={styles.textActionBtn}
            >
              <Text style={styles.textActionLabel}>Help</Text>
            </Pressable>
            <Pressable
              onPress={() => router.replace('/(tabs)' as never)}
              hitSlop={8}
              accessibilityRole="button"
              testID="go-live-intentions-exit"
              style={styles.textActionBtn}
            >
              <Text style={styles.textActionLabel}>Exit</Text>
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
          <Text style={styles.heading}>What are you looking for?</Text>
          <Text style={styles.subtext}>
            Pick up to {MAX_INTENTIONS_SELECTION} intentions before going Live.
            {extendedSelectedCount > 0
              ? ` (${extendedSelectedCount} selected on More Intentions)`
              : ''}
          </Text>

          <View style={styles.grid}>
            {PRIMARY_INTENTIONS.map((option) => {
              const active = selected.includes(option);
              return (
                <Pressable
                  key={option}
                  onPress={() => toggleIntention(option)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  testID={`intention-chip-${option}`}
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

          <View style={styles.privacyBanner}>
            <Text style={styles.privacyText}>
              Selecting an intention helps match expectations and is never
              consent to intimacy.
            </Text>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
              <Pressable
                onPress={() => void handleNext()}
                testID="go-live-intentions-retry"
                style={styles.retryBtn}
              >
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.ctaWrap}>
            <PrimaryGradientButton
              label={saving ? 'Saving...' : 'Next'}
              onPress={() => void handleNext()}
              disabled={selected.length === 0 || saving}
              isDisabledStyle={selected.length === 0 || saving}
              testID="go-live-intentions-next"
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
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  textActionBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  textActionLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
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
  privacyBanner: {
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderRadius: radii.md,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.borderSheet,
    marginBottom: 18,
  },
  privacyText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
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
