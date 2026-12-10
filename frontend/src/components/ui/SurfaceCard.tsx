import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  FadeInDown,
  useReducedMotion,
} from 'react-native-reanimated';
import { colors, radii, shadows, spacing } from '../../theme/tokens';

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
  const reducedMotion = useReducedMotion();

  return (
    <Animated.View
      entering={
        reducedMotion
          ? undefined
          : FadeInDown.delay(delayMs).duration(280).springify().damping(18)
      }
      style={[styles.card, elevated && shadows.card, style]}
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
