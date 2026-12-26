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
  RELATIONSHIP_STRUCTURES,
  type R1IntentionOption,
  type RelationshipStructureOption,
} from '../schemas/intentAvailabilitySchema';
import { authApi } from '../services/authApi';
import { colors, fonts, radii, shadows } from '../theme/tokens';

const primarySet = new Set<string>(PRIMARY_INTENTIONS);
const extendedSet = new Set<string>(EXTENDED_INTENTIONS);

export function GoLiveIntentionsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { goLiveDraft, updateGoLiveDraft } = useDiscovery();

  const [selected, setSelected] = useState<R1IntentionOption[]>(
    () => goLiveDraft.intentions
  );
  const [structure, setStructure] = useState<
    RelationshipStructureOption | undefined
  >(() => goLiveDraft.relationshipStructure);
  const [reciprocal, setReciprocal] = useState<RelationshipStructureOption[]>(
    () => goLiveDraft.reciprocalPreferences
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const primaryCount = selected.filter((item) => primarySet.has(item)).length;
  const extendedCount = selected.filter((item) => extendedSet.has(item)).length;

  const togglePrimary = (option: R1IntentionOption) => {
    setErrorMsg(null);
    setSelected((prev) => {
      if (prev.includes(option)) {
        return prev.filter((item) => item !== option);
      }
      const count = prev.filter((item) => primarySet.has(item)).length;
      if (count >= MAX_INTENTIONS_SELECTION) {
        setErrorMsg(
          `You can select up to ${MAX_INTENTIONS_SELECTION} intentions in this section.`
        );
        return prev;
      }
      return [...prev, option];
    });
  };

  const toggleExtended = (option: R1IntentionOption) => {
    setErrorMsg(null);
    setSelected((prev) => {
      if (prev.includes(option)) {
        return prev.filter((item) => item !== option);
      }
      const count = prev.filter((item) => extendedSet.has(item)).length;
      if (count >= MAX_INTENTIONS_SELECTION) {
        setErrorMsg(
          `You can select up to ${MAX_INTENTIONS_SELECTION} intentions in this section.`
        );
        return prev;
      }
      return [...prev, option];
    });
  };

  const toggleStructure = (option: RelationshipStructureOption) => {
    setErrorMsg(null);
    setStructure((prev) => (prev === option ? undefined : option));
  };

  const toggleReciprocal = (option: RelationshipStructureOption) => {
    setErrorMsg(null);
    setReciprocal((prev) =>
      prev.includes(option)
        ? prev.filter((item) => item !== option)
        : [...prev, option]
    );
  };

  const handleNext = async () => {
    if (saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await Promise.all([
        authApi.updateIntentions(selected),
        authApi.updateRelationshipPreferences({
          relationshipStructure: structure ?? null,
          reciprocalPreferences: reciprocal,
        }),
      ]);
      updateGoLiveDraft({
        intentions: selected,
        relationshipStructure: structure,
        reciprocalPreferences: reciprocal,
      });
      router.push('/go-live/availability' as never);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to save preferences. Please try again.'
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
            <Text style={styles.stepText}>Step 1 of 2</Text>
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
          <Text style={styles.heading}>Your preferences</Text>
          <Text style={styles.subtext}>
            All questions below are optional.
          </Text>

          <View style={styles.infoBanner}>
            <Text style={styles.infoTitle}>How matching works</Text>
            <Text style={styles.infoBody}>
              If you don&apos;t select any options, everyone nearby will be
              shown to you. If you select preferences below, people will be
              filtered based on your preferences.
            </Text>
          </View>

          <Text style={styles.sectionLabel}>
            What are you looking for? · Optional ({primaryCount}/
            {MAX_INTENTIONS_SELECTION})
          </Text>
          <View style={styles.grid}>
            {PRIMARY_INTENTIONS.map((option) => {
              const active = selected.includes(option);
              return (
                <Pressable
                  key={option}
                  onPress={() => togglePrimary(option)}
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

          <Text style={styles.sectionLabel}>
            More intentions · Optional ({extendedCount}/
            {MAX_INTENTIONS_SELECTION})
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

          <Text style={styles.sectionLabel}>
            Your relationship style · Optional
          </Text>
          <View style={styles.grid}>
            {RELATIONSHIP_STRUCTURES.map((option) => {
              const active = structure === option;
              return (
                <Pressable
                  key={`own-${option}`}
                  onPress={() => toggleStructure(option)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  testID={`structure-option-${option}`}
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

          <Text style={styles.sectionLabel}>
            Comfortable with in another person · Optional
          </Text>
          <View style={styles.grid}>
            {RELATIONSHIP_STRUCTURES.map((option) => {
              const active = reciprocal.includes(option);
              return (
                <Pressable
                  key={`recip-${option}`}
                  onPress={() => toggleReciprocal(option)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  testID={`reciprocal-option-${option}`}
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
              disabled={saving}
              isDisabledStyle={saving}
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
    marginBottom: 6,
  },
  subtext: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
    marginBottom: 14,
  },
  infoBanner: {
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    borderRadius: radii.md,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.2)',
    marginBottom: 22,
  },
  infoTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
    marginBottom: 4,
  },
  infoBody: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textPrimary,
  },
  sectionLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    letterSpacing: 0.4,
    color: colors.textMuted,
    textTransform: 'uppercase',
    marginBottom: 10,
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
