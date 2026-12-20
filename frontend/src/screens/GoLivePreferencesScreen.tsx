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
  RELATIONSHIP_STRUCTURES,
  type RelationshipStructureOption,
} from '../schemas/intentAvailabilitySchema';
import { authApi } from '../services/authApi';
import { colors, fonts, radii, shadows } from '../theme/tokens';

export function GoLivePreferencesScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { goLiveDraft, updateGoLiveDraft } = useDiscovery();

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

  const selectStructure = (option: RelationshipStructureOption) => {
    setErrorMsg(null);
    setStructure(option);
    setReciprocal((prev) => (prev.length === 0 ? [option] : prev));
  };

  const toggleReciprocal = (option: RelationshipStructureOption) => {
    setErrorMsg(null);
    setReciprocal((prev) =>
      prev.includes(option)
        ? prev.filter((item) => item !== option)
        : [...prev, option]
    );
  };

  const isValid = Boolean(structure && reciprocal.length > 0);

  const handleSave = async () => {
    if (!structure || reciprocal.length === 0 || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await authApi.updateRelationshipPreferences({
        relationshipStructure: structure,
        reciprocalPreferences: reciprocal,
      });
      updateGoLiveDraft({
        relationshipStructure: structure,
        reciprocalPreferences: reciprocal,
      });
      router.push('/go-live/availability' as never);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to save relationship preferences. Please try again.'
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
            onPress={() => {
              updateGoLiveDraft({
                relationshipStructure: structure,
                reciprocalPreferences: reciprocal,
              });
              router.replace('/go-live/more-intentions' as never);
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Back to More Intentions"
            testID="go-live-preferences-back"
            style={styles.backBtn}
          >
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <View style={styles.stepIndicator}>
            <Text style={styles.stepText}>Step 3 of 4</Text>
          </View>
          <View style={styles.topActions}>
            <Pressable
              onPress={() => router.push('/help-center' as never)}
              hitSlop={8}
              accessibilityRole="button"
              testID="go-live-preferences-help"
              style={styles.textActionBtn}
            >
              <Text style={styles.textActionLabel}>Help</Text>
            </Pressable>
            <Pressable
              onPress={() => router.replace('/(tabs)' as never)}
              hitSlop={8}
              accessibilityRole="button"
              testID="go-live-preferences-exit"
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
          <Text style={styles.heading}>Relationship preferences</Text>
          <Text style={styles.subtext}>
            Choose your relationship style and what you are comfortable with in
            someone nearby.
          </Text>

          <Text style={styles.sectionLabel}>Your preference</Text>
          <View style={styles.stack}>
            {RELATIONSHIP_STRUCTURES.map((option) => {
              const active = structure === option;
              return (
                <Pressable
                  key={`own-${option}`}
                  onPress={() => selectStructure(option)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  testID={`structure-option-${option}`}
                  style={[styles.cardOption, active && styles.cardOptionActive]}
                >
                  <Text
                    style={[
                      styles.cardOptionText,
                      active && styles.cardOptionTextActive,
                    ]}
                  >
                    {option}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.sectionLabel}>
            Comfortable with in another person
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

          <View style={styles.privacyBanner}>
            <Text style={styles.privacyText}>
              Preferences are kept private and used only for mutual
              compatibility.
            </Text>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
              <Pressable
                onPress={() => void handleSave()}
                testID="go-live-preferences-retry"
                style={styles.retryBtn}
              >
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.ctaWrap}>
            <PrimaryGradientButton
              label={saving ? 'Saving...' : 'Save'}
              onPress={() => void handleSave()}
              disabled={!isValid || saving}
              isDisabledStyle={!isValid || saving}
              testID="go-live-preferences-save"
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
    paddingVertical: 14,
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
  cardOptionText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  cardOptionTextActive: {
    color: colors.brandPrimary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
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
