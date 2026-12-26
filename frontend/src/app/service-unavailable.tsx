import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { useAccessibility } from '../providers/AccessibilityProvider';
import {
  checkServiceReadiness,
  consumeServiceOutageReturnRoute,
} from '../services/serviceHealth';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

export default function ServiceUnavailableRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  const [checking, setChecking] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string>('Service temporarily unavailable (503)');

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const handleRetry = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const res = await checkServiceReadiness();
      if (res.ready) {
        const target = consumeServiceOutageReturnRoute();
        router.replace(target as never);
      } else {
        setStatusLabel(
          res.status === 'degraded'
            ? 'Service is still recovering. Please wait a moment and retry.'
            : 'Unable to reach PurpleFlag servers. Check your connection and retry.'
        );
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 24} />
      <View
        style={[
          styles.container,
          {
            paddingTop: insets.top + 32,
            paddingBottom: Math.max(insets.bottom, 24) + 24,
            paddingHorizontal: horizontalPadding,
          },
        ]}
      >
        <View
          style={[
            styles.card,
            { backgroundColor: a11y.cardBackground, borderColor: a11y.cardBorder },
          ]}
          testID="service-unavailable-card"
        >
          <View style={styles.badge} testID="service-status-badge">
            <Text style={[styles.badgeText, { fontSize: scaleFont(11.5, textScale) }]}>
              Service Status
            </Text>
          </View>
          <Text
            style={[styles.title, { fontSize: scaleFont(22, textScale), color: a11y.textPrimary }]}
            testID="service-unavailable-title"
          >
            Temporarily Unavailable
          </Text>
          <Text
            style={[styles.body, { fontSize: scaleFont(14, textScale), color: a11y.textSecondary }]}
            testID="service-unavailable-status"
          >
            {statusLabel}. Your session and drafts remain safely preserved.
          </Text>

          <PrimaryGradientButton
            label={checking ? 'Checking Service...' : 'Retry'}
            onPress={() => void handleRetry()}
            isLoading={checking}
            testID="service-unavailable-retry-btn"
          />

          <Pressable
            onPress={() => router.push('/help-center' as never)}
            style={[styles.supportBtn, { borderColor: a11y.cardBorder }]}
            testID="service-unavailable-support-btn"
          >
            <Text style={[styles.supportText, { fontSize: scaleFont(14, textScale), color: a11y.textPrimary }]}>
              Support & Offline Help
            </Text>
          </Pressable>
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { flex: 1, justifyContent: 'center' },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 22,
    gap: 14,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontFamily: fonts.bold, color: '#92400E' },
  title: { fontFamily: fonts.extraBold },
  body: { fontFamily: fonts.medium, lineHeight: 20 },
  supportBtn: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  supportText: { fontFamily: fonts.bold },
});
