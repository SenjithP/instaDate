import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React from 'react';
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
import { useAccessibility } from '../providers/AccessibilityProvider';
import {
  colors,
  fonts,
  getAccessibleColors,
  scaleFont,
} from '../theme/tokens';

const TEXT_SIZES: { value: 'small' | 'medium' | 'large'; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
];

export default function AccessibilityRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const {
    reducedMotion,
    textSize,
    textScale,
    highContrast,
    hapticsEnabled,
    syncPending,
    updateAccessibility,
  } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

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
          testID="accessibility-back-btn"
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <BackArrowIcon size={22} color={a11y.textPrimary} />
        </Pressable>
        <Text
          style={[
            styles.headerTitle,
            { fontSize: scaleFont(18, textScale), color: a11y.textPrimary },
          ]}
          testID="accessibility-screen-title"
        >
          Accessibility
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
        {syncPending ? (
          <View style={styles.pendingBanner} testID="accessibility-sync-pending">
            <Text style={[styles.pendingText, { fontSize: scaleFont(12, textScale) }]}>
              Saved offline — will sync automatically when online.
            </Text>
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
          <Text
            style={[
              styles.rowTitle,
              { fontSize: scaleFont(15, textScale), color: a11y.textPrimary },
            ]}
          >
            Text Size
          </Text>
          <Text
            style={[
              styles.rowSub,
              { fontSize: scaleFont(12, textScale), color: a11y.textSecondary },
            ]}
          >
            Adjust typography scale across screens
          </Text>
          <View style={styles.chipsRow}>
            {TEXT_SIZES.map((opt) => (
              <SelectablePillChip
                key={opt.value}
                label={opt.label}
                selected={textSize === opt.value}
                onPress={() => void updateAccessibility({ textSize: opt.value })}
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
            <Text
              style={[
                styles.rowTitle,
                { fontSize: scaleFont(15, textScale), color: a11y.textPrimary },
              ]}
            >
              Reduced Motion
            </Text>
            <Text
              style={[
                styles.rowSub,
                { fontSize: scaleFont(12, textScale), color: a11y.textSecondary },
              ]}
            >
              Minimize animations and transitions
            </Text>
          </View>
          <PurpleToggleSwitch
            value={reducedMotion}
            onValueChange={(next) =>
              void updateAccessibility({ reducedMotion: next })
            }
            accessibilityLabel="Reduced Motion"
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
            <Text
              style={[
                styles.rowTitle,
                { fontSize: scaleFont(15, textScale), color: a11y.textPrimary },
              ]}
            >
              High Contrast
            </Text>
            <Text
              style={[
                styles.rowSub,
                { fontSize: scaleFont(12, textScale), color: a11y.textSecondary },
              ]}
            >
              Increase contrast for text and borders
            </Text>
          </View>
          <PurpleToggleSwitch
            value={highContrast}
            onValueChange={(next) =>
              void updateAccessibility({ highContrast: next })
            }
            accessibilityLabel="High Contrast"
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
            <Text
              style={[
                styles.rowTitle,
                { fontSize: scaleFont(15, textScale), color: a11y.textPrimary },
              ]}
            >
              Haptics
            </Text>
            <Text
              style={[
                styles.rowSub,
                { fontSize: scaleFont(12, textScale), color: a11y.textSecondary },
              ]}
            >
              Tactile feedback on interactions
            </Text>
          </View>
          <PurpleToggleSwitch
            value={hapticsEnabled}
            onValueChange={(next) =>
              void updateAccessibility({ hapticsEnabled: next })
            }
            accessibilityLabel="Haptics"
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
  pendingBanner: {
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  pendingText: { fontFamily: fonts.semiBold, fontSize: 12, color: '#92400E' },
});
