import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useAccessibility } from '../../providers/AccessibilityProvider';
import {
  colors,
  getAccessibleColors,
  radii,
  shadows,
  spacing,
} from '../../theme/tokens';

interface SurfaceCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  delayMs?: number;
  elevated?: boolean;
}

export function SurfaceCard({
  children,
  style,
  delayMs = 0,
  elevated = true,
}: SurfaceCardProps) {
  const { reducedMotion, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  return (
    <Animated.View
      entering={
        reducedMotion || typeof FadeInDown?.delay !== 'function'
          ? undefined
          : FadeInDown.delay(delayMs).duration(280).springify().damping(18)
      }
      style={[
        styles.card,
        {
          backgroundColor: a11y.cardBackground,
          borderColor: a11y.cardBorder,
          borderWidth: highContrast ? 1.5 : 1,
        },
        elevated && shadows.card,
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceWhiteTranslucent,
    borderRadius: radii.card,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderSheet,
  },
});
