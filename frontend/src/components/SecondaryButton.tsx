import React, { useEffect, useRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { colors, fonts, layout } from '../theme/tokens';

interface SecondaryButtonProps {
  label: string;
  onPress: () => void;
  isLoading?: boolean;
  isDisabledStyle?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

export function SecondaryButton({
  label,
  onPress,
  isLoading = false,
  isDisabledStyle = false,
  disabled = false,
  accessibilityLabel,
  testID,
}: SecondaryButtonProps) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const isMuted = disabled || isDisabledStyle || isLoading;
  const isActuallyDisabled = disabled || isDisabledStyle || isLoading;
  const wasMutedRef = useRef(isMuted);

  useEffect(() => {
    if (wasMutedRef.current && !isMuted && !reducedMotion) {
      scale.set(
        withSequence(
          withSpring(1.025, { damping: 14, stiffness: 320 }),
          withSpring(1, { damping: 16, stiffness: 280 })
        )
      );
    }
    wasMutedRef.current = isMuted;
  }, [isMuted, reducedMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (isActuallyDisabled || reducedMotion) return;
    scale.set(withSpring(0.975, { damping: 18, stiffness: 320 }));
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    scale.set(withSpring(1, { damping: 16, stiffness: 280 }));
  };

  return (
    <Animated.View style={[styles.wrapper, animatedStyle]}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={isActuallyDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: isActuallyDisabled, busy: isLoading }}
        testID={testID}
        style={[styles.pressable, isMuted && styles.muted]}
      >
        {isLoading ? (
          <Text style={[styles.label, styles.loading]} maxFontSizeMultiplier={1.2}>
            {label}
          </Text>
        ) : (
          <Text style={styles.label} maxFontSizeMultiplier={1.2}>
            {label}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  pressable: {
    width: '100%',
    height: layout.buttonHeight,
    borderRadius: layout.pillRadius,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: colors.brandPrimary,
    ...Platform.select({
      ios: {
        shadowColor: colors.brandPrimary,
        shadowOpacity: 0.12,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
      android: {
        elevation: 2,
        shadowColor: colors.brandPrimary,
      },
      default: {
        shadowColor: colors.brandPrimary,
        shadowOpacity: 0.12,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
    }),
  },
  muted: {
    opacity: 0.5,
    borderColor: colors.borderChipSoft,
    ...Platform.select({
      ios: { shadowOpacity: 0.04 },
      android: { elevation: 0 },
      default: { shadowOpacity: 0.04 },
    }),
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.brandPrimary,
    letterSpacing: 0.2,
  },
  loading: {
    color: colors.textMuted,
  },
});

export default SecondaryButton;