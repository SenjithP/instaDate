import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ALL_R1_INTENTIONS,
  type R1IntentionOption,
} from '../../schemas/intentAvailabilitySchema';
import type { DiscoveryFilters } from '../../services/datingApi';
import { colors, fonts } from '../../theme/tokens';
import { MediaPromptsBackground } from '../MediaPromptsBackground';
import { PrimaryGradientButton } from '../PrimaryGradientButton';
import { PurpleToggleSwitch } from '../PurpleToggleSwitch';
import { BackArrowIcon } from '../aboutMe/AboutMeIcons';
import { SelectablePillChip } from '../aboutMe/SelectablePillChip';

interface FiltersModalProps {
  visible: boolean;
  initialFilters: DiscoveryFilters;
  onApply: (filters: DiscoveryFilters) => Promise<void>;
  onClose: () => void;
}

const DISTANCE_PRESETS = [1, 2, 3] as const;

export function FiltersModal({
  visible,
  initialFilters,
  onApply,
  onClose,
}: FiltersModalProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [filters, setFilters] = useState<DiscoveryFilters>({
    ...initialFilters,
    maxDistanceKm: Math.min(3, Math.max(1, initialFilters.maxDistanceKm)),
  });
  const [saving, setSaving] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const handleApply = async () => {
    if (saving) return;
    setSaving(true);
    setApplyError(null);
    try {
      await onApply(filters);
      onClose();
    } catch (err) {
      setApplyError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to save filters right now. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <LinearGradient
        colors={colors.canvasGradient}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.root}
      >
        <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

        <View
          style={[
            styles.topBar,
            {
              paddingTop: insets.top + 10,
              paddingHorizontal: horizontalPadding,
            },
          ]}
        >
          <Pressable
            onPress={onClose}
            hitSlop={10}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="Close filters"
            testID="filters-back-button"
          >
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <View style={styles.topActionsRow}>
            <Pressable
              onPress={() => {
                onClose();
                router.push('/help-center' as never);
              }}
              style={styles.topActionBtn}
              accessibilityRole="button"
              testID="filters-help-button"
            >
              <Text style={styles.topActionBtnText}>Help</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onClose();
                router.replace('/(tabs)' as never);
              }}
              style={styles.topActionBtn}
              accessibilityRole="button"
              testID="filters-exit-button"
            >
              <Text style={styles.topActionBtnText}>Exit</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.content,
            {
              paddingHorizontal: horizontalPadding,
              paddingBottom: Math.max(insets.bottom, 16) + 22,
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View>
            <Text style={styles.title} maxFontSizeMultiplier={1.2}>
              Filters
            </Text>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>
                1. Distance: {filters.maxDistanceKm} km
              </Text>
              <View style={styles.chipsRow}>
                {DISTANCE_PRESETS.map((km) => (
                  <SelectablePillChip
                    key={km}
                    label={`${km} km`}
                    selected={filters.maxDistanceKm === km}
                    onPress={() =>
                      setFilters((prev) => ({ ...prev, maxDistanceKm: km }))
                    }
                    style={styles.presetChip}
                  />
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>
                2. Age: {filters.minAge}–{filters.maxAge}
              </Text>
              <View style={styles.ageRow}>
                <View style={styles.ageCard}>
                  <Text style={styles.ageCardLabel}>Min age</Text>
                  <View style={styles.stepperRow}>
                    <Pressable
                      onPress={() =>
                        setFilters((p) => ({
                          ...p,
                          minAge: Math.max(18, p.minAge - 1),
                        }))
                      }
                      style={styles.stepBtn}
                    >
                      <Text style={styles.stepBtnText}>-</Text>
                    </Pressable>
                    <Text style={styles.ageValue}>{filters.minAge}</Text>
                    <Pressable
                      onPress={() =>
                        setFilters((p) => ({
                          ...p,
                          minAge: Math.min(p.maxAge, p.minAge + 1),
                        }))
                      }
                      style={styles.stepBtn}
                    >
                      <Text style={styles.stepBtnText}>+</Text>
                    </Pressable>
                  </View>
                </View>

                <View style={styles.ageCard}>
                  <Text style={styles.ageCardLabel}>Max age</Text>
                  <View style={styles.stepperRow}>
                    <Pressable
                      onPress={() =>
                        setFilters((p) => ({
                          ...p,
                          maxAge: Math.max(p.minAge, p.maxAge - 1),
                        }))
                      }
                      style={styles.stepBtn}
                    >
                      <Text style={styles.stepBtnText}>-</Text>
                    </Pressable>
                    <Text style={styles.ageValue}>{filters.maxAge}</Text>
                    <Pressable
                      onPress={() =>
                        setFilters((p) => ({
                          ...p,
                          maxAge: Math.min(75, p.maxAge + 1),
                        }))
                      }
                      style={styles.stepBtn}
                    >
                      <Text style={styles.stepBtnText}>+</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.toggleCard}>
              <View style={styles.toggleCopy}>
                <Text style={styles.toggleTitle}>Free now only</Text>
                <Text style={styles.toggleSubtitle}>
                  Show people available today
                </Text>
              </View>
              <PurpleToggleSwitch
                value={filters.freeNowOnly}
                onValueChange={(freeNowOnly) =>
                  setFilters((prev) => ({ ...prev, freeNowOnly }))
                }
                accessibilityLabel="Free now only"
              />
            </View>

            <View style={[styles.section, { marginTop: 18 }]}>
              <Text style={styles.sectionLabel}>
                4. Intentions (optional)
              </Text>
              <View style={styles.chipsRow}>
                {ALL_R1_INTENTIONS.map((intent) => {
                  const selectedList = filters.intentions ?? [];
                  const isSelected = selectedList.includes(intent);
                  return (
                    <SelectablePillChip
                      key={intent}
                      label={intent}
                      selected={isSelected}
                      onPress={() =>
                        setFilters((prev) => {
                          const curr = prev.intentions ?? [];
                          const next: R1IntentionOption[] = curr.includes(intent)
                            ? curr.filter((i) => i !== intent)
                            : [...curr, intent];
                          return {
                            ...prev,
                            intentions: next.length > 0 ? next : undefined,
                          };
                        })
                      }
                      style={styles.presetChip}
                    />
                  );
                })}
              </View>
            </View>
          </View>

          <View style={styles.ctaContainer}>
            {applyError ? (
              <View style={styles.errorBanner} testID="filters-error-banner">
                <Text style={styles.errorBannerText}>{applyError}</Text>
                <Pressable
                  onPress={() => void handleApply()}
                  style={styles.retryBtn}
                  testID="filters-retry-button"
                >
                  <Text style={styles.retryBtnText}>Retry</Text>
                </Pressable>
              </View>
            ) : null}
            <PrimaryGradientButton
              label="Apply"
              onPress={() => void handleApply()}
              isLoading={saving}
              testID="filters-apply-button"
            />
          </View>
        </ScrollView>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backPlaceholder: { width: 36, height: 36 },
  topActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  topActionBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  topActionBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    alignItems: 'center',
    gap: 8,
  },
  errorBannerText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#B91C1C',
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: '#B91C1C',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 999,
  },
  retryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 22,
  },
  section: {
    marginBottom: 22,
  },
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 10,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    minWidth: '18%',
    flexGrow: 1,
  },
  ageRow: {
    flexDirection: 'row',
    gap: 12,
  },
  ageCard: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 12,
    alignItems: 'center',
  },
  ageCardLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 12.5,
    color: colors.textSecondary,
    marginBottom: 8,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3E7FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepBtnText: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.brandPrimary,
  },
  ageValue: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    color: colors.brandPrimary,
  },
  toggleCard: {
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
  toggleCopy: { flex: 1, paddingRight: 12 },
  toggleTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  toggleSubtitle: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  ctaContainer: {
    marginTop: 24,
  },
});
