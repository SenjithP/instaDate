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
  AVAILABILITY_OPTIONS,
  type AvailabilityWindowOption,
} from '../schemas/intentAvailabilitySchema';
import { ApiError } from '../services/apiClient';
import type { DiscoveryVibe } from '../services/proximityApi';
import { colors, fonts, radii, shadows } from '../theme/tokens';
import { isCommunityRulesEligibilityError } from '../utils/communityRulesFlow';
import { safeImpact } from '../utils/safeHaptics';

const ACTIVITY_OPTIONS: DiscoveryVibe[] = [
  'Coffee now',
  'Walk',
  'Just chat',
  'Quick bite',
];

export function GoLiveAvailabilityScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const {
    selectedVibe,
    setSelectedVibe,
    goLiveDraft,
    updateGoLiveDraft,
    startDiscovery,
    isLoadingState,
  } = useDiscovery();

  const [availability, setAvailability] = useState<AvailabilityWindowOption>(
    () => goLiveDraft.availabilityWindow ?? 'NOW'
  );
  const [activity, setActivity] = useState<DiscoveryVibe>(() => selectedVibe);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const handleGoLive = async () => {
    if (isLoadingState) return;
    setErrorMsg(null);
    updateGoLiveDraft({ availabilityWindow: availability });
    setSelectedVibe(activity);

    try {
      await safeImpact('medium');
      await startDiscovery(activity, availability);
      router.replace('/(tabs)/radar' as never);
    } catch (err) {
      if (isCommunityRulesEligibilityError(err)) {
        router.push('/community-rules' as never);
        return;
      }
      if (
        err instanceof ApiError &&
        (err.code === 'LOCATION_REQUIRED' ||
          err.code === 'INACCURATE_LOCATION' ||
          err.code === 'STALE_LOCATION')
      ) {
        router.push(
          '/location-unavailable?reason=unavailable&target=live' as never
        );
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to start Live discovery.'
      );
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
            onPress={() => {
              updateGoLiveDraft({ availabilityWindow: availability });
              setSelectedVibe(activity);
              router.replace('/go-live/preferences' as never);
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Back to Relationship Preferences"
            testID="go-live-availability-back"
            style={styles.backBtn}
          >
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <View style={styles.stepIndicator}>
            <Text style={styles.stepText}>Step 4 of 4</Text>
          </View>
          <View style={styles.topActions}>
            <Pressable
              onPress={() => router.push('/help-center' as never)}
              hitSlop={8}
              accessibilityRole="button"
              testID="go-live-availability-help"
              style={styles.textActionBtn}
            >
              <Text style={styles.textActionLabel}>Help</Text>
            </Pressable>
            <Pressable
              onPress={() => router.replace('/(tabs)' as never)}
              hitSlop={8}
              accessibilityRole="button"
              testID="go-live-availability-exit"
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
          <Text style={styles.heading}>Availability & Activity</Text>
          <Text style={styles.subtext}>
            Set when you are free and what you want to do. You stay offline
            until you tap Go Live.
          </Text>

          <Text style={styles.sectionLabel}>When are you available?</Text>
          <View style={styles.stack}>
            {AVAILABILITY_OPTIONS.map((opt) => {
              const active = availability === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => {
                    setErrorMsg(null);
                    setAvailability(opt.value);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  testID={`availability-option-${opt.value}`}
                  style={[styles.cardOption, active && styles.cardOptionActive]}
                >
                  <Text
                    style={[
                      styles.cardOptionTitle,
                      active && styles.cardOptionTitleActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text style={styles.cardOptionDesc}>{opt.description}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.sectionLabel}>Activity</Text>
          <View style={styles.grid}>
            {ACTIVITY_OPTIONS.map((item) => {
              const active = activity === item;
              return (
                <Pressable
                  key={item}
                  onPress={() => {
                    setErrorMsg(null);
                    setActivity(item);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  testID={`activity-chip-${item}`}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text
                    style={[styles.chipText, active && styles.chipTextActive]}
                  >
                    {item}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.privacyBanner}>
            <Text style={styles.privacyText}>
              Live sessions run for 90 minutes within 3 km using coarse distance
              only — your exact coordinates are never shown.
            </Text>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
              <Pressable
                onPress={() => void handleGoLive()}
                testID="go-live-availability-retry"
                style={styles.retryBtn}
              >
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.ctaWrap}>
            <PrimaryGradientButton
              label={isLoadingState ? 'Going Live...' : 'Go Live'}
              onPress={() => void handleGoLive()}
              disabled={isLoadingState}
              isDisabledStyle={isLoadingState}
              testID="go-live-confirm-button"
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
    marginBottom: 20,
  },
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 10,
  },
  stack: {
    gap: 10,
    marginBottom: 20,
  },
  cardOption: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceWhiteTranslucent,
    borderWidth: 1.5,
    borderColor: colors.borderInput,
    ...shadows.card,
  },
  cardOptionActive: {
    backgroundColor: '#F6E8FF',
    borderColor: colors.brandPrimary,
  },
  cardOptionTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  cardOptionTitleActive: {
    color: colors.brandPrimary,
  },
  cardOptionDesc: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 11,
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
    fontSize: 14,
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
