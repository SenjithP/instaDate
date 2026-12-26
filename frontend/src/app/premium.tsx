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
import { CrownIcon } from '../components/AppIcons';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

export default function GoPremiumRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const handleDismiss = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/settings' as never);
    }
  };

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <MediaPromptsBackground topSparkleOffset={insets.top + 56} />

      <View
        style={[
          styles.header,
          { paddingTop: insets.top + 10, paddingHorizontal: horizontalPadding },
        ]}
      >
        <Pressable
          onPress={handleDismiss}
          style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.65 }]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <BackArrowIcon size={24} color={colors.brandPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>PurpleFlag Access</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: horizontalPadding, paddingBottom: insets.bottom + 36 },
        ]}
      >
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <CrownIcon size={32} color={colors.brandPrimary} />
          </View>
          <Text style={[styles.title, { fontSize: scaleFont(22, textScale), color: a11y.textPrimary }]}>
            Everything Is Included
          </Text>
          <Text style={[styles.subtitle, { fontSize: scaleFont(15, textScale), color: a11y.textSecondary }]}>
            PurpleFlag Release 1 has no paywalls, subscriptions, or daily like limits.
            All nearby discovery, likes, messaging, and safety features are completely free.
          </Text>
        </View>

        <View style={styles.previewCard} testID="premium-research-preview-card">
          <Text style={[styles.previewTitle, { fontSize: scaleFont(17, textScale), color: a11y.textPrimary }]}>
            Optional Research Preview
          </Text>
          <Text style={[styles.previewCopy, { fontSize: scaleFont(14, textScale), color: a11y.textSecondary }]}>
            Optional future features may be explored in later research previews. Release 1 never
            requires payment, purchases, or subscriptions to use PurpleFlag.
          </Text>
          <Pressable
            onPress={handleDismiss}
            style={styles.previewDismissBtn}
            testID="premium-preview-dismiss-btn"
          >
            <Text style={styles.previewDismissText}>Dismiss</Text>
          </Pressable>
        </View>

        <View style={styles.ctaWrap}>
          <PrimaryGradientButton label="Back to App" onPress={handleDismiss} />
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.brandPrimary,
  },
  content: {
    paddingTop: 28,
    gap: 24,
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.88)',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    gap: 14,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#F3EAFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
    textAlign: 'center',
  },
  ctaWrap: {
    marginTop: 8,
  },
  previewCard: {
    backgroundColor: 'rgba(255,255,255,0.88)',
    borderRadius: 20,
    padding: 20,
    gap: 10,
  },
  previewTitle: {
    fontFamily: fonts.bold,
    color: colors.brandPrimary,
  },
  previewCopy: {
    fontFamily: fonts.regular,
    lineHeight: 20,
  },
  previewDismissBtn: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D8B4FE',
    backgroundColor: '#FAF5FF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    marginTop: 4,
  },
  previewDismissText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
});
