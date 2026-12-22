import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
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
import { useAccessibility } from '../providers/AccessibilityProvider';
import { colors, fonts, layout } from '../theme/tokens';

interface PrimaryGradientButtonProps {
  label: string;
  onPress: () => void;
  isLoading?: boolean;
  isDisabledStyle?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

export function PrimaryGradientButton({
  label,
  onPress,
  isLoading = false,
  isDisabledStyle = false,
  disabled = false,
  accessibilityLabel,
  testID,
}: PrimaryGradientButtonProps) {
  const systemReducedMotion = useReducedMotion();
  const {
    reducedMotion: userReducedMotion,
    textScale,
    highContrast,
    hapticsEnabled,
  } = useAccessibility();
  const reducedMotion = Boolean(systemReducedMotion || userReducedMotion);
  const scale = useSharedValue(1);
  const shimmerX = useSharedValue(-160);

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

  useEffect(() => {
    if (reducedMotion || isMuted) {
      shimmerX.value = -160;
      return;
    }

    shimmerX.value = withDelay(
      400,
      withRepeat(
        withSequence(
          withTiming(420, { duration: 1150, easing: Easing.inOut(Easing.ease) }),
          withDelay(2800, withTiming(-160, { duration: 0 }))
        ),
        -1,
        false
      )
    );
  }, [isMuted, reducedMotion, shimmerX]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shimmerX.value }, { skewX: '-20deg' }],
  }));

  const handlePressIn = () => {
    if (isActuallyDisabled || reducedMotion) return;
    scale.set(withSpring(0.975, { damping: 18, stiffness: 320 }));
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    scale.set(withSpring(1, { damping: 16, stiffness: 280 }));
  };

  const gradientColors: readonly [string, string, string] = isMuted
    ? colors.primaryCtaDisabledGradient
    : colors.primaryCtaGradient;

  return (
    <Animated.View style={[styles.wrapper, animatedStyle]}>
      <Pressable
        onPress={() => {
          if (hapticsEnabled && Platform.OS !== 'web') {
            void import('expo-haptics')
              .then((Haptics) => Haptics.selectionAsync())
              .catch(() => {});
          }
          onPress();
        }}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={isActuallyDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: isActuallyDisabled, busy: isLoading }}
        testID={testID}
        style={[
          styles.pressable,
          highContrast && { borderWidth: 2, borderColor: colors.white },
          isMuted && styles.muted,
        ]}
      >
        <LinearGradient
          colors={gradientColors}
          start={{ x: 0, y: 0.2 }}
          end={{ x: 1, y: 0.8 }}
          style={styles.gradient}
        >
          {!reducedMotion && !isMuted && (
            <Animated.View
              pointerEvents="none"
              style={[styles.shimmerOverlay, shimmerStyle]}
            >
              <LinearGradient
                colors={colors.ctaShimmerColors}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          )}
          {isLoading ? (
            <ActivityIndicator color={colors.white} size="small" />
          ) : (
            <Text
              style={[styles.label, { fontSize: Math.round(16 * textScale) }]}
              maxFontSizeMultiplier={1.2}
            >
              {label}
            </Text>
          )}
        </LinearGradient>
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
    ...Platform.select({
      ios: {
        shadowColor: colors.brandPrimary,
        shadowOpacity: 0.28,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 5 },
      },
      android: {
        elevation: 4,
        shadowColor: colors.brandPrimary,
      },
      default: {
        shadowColor: colors.brandPrimary,
        shadowOpacity: 0.28,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 5 },
      },
    }),
  },
  muted: {
    opacity: 0.62,
    ...Platform.select({
      ios: { shadowOpacity: 0.08 },
      android: { elevation: 1 },
      default: { shadowOpacity: 0.08 },
    }),
  },
  gradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    overflow: 'hidden',
  },
  shimmerOverlay: {
    position: 'absolute',
    top: -10,
    bottom: -10,
    left: 0,
    width: 76,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.white,
    letterSpacing: 0.2,
  },
});
