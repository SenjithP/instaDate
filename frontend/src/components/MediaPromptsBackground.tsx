import React, { useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { colors } from '../theme/tokens';
import { SparkleIcon } from './SparkleIcon';

interface MediaPromptsBackgroundProps {
  topSparkleOffset?: number;
}

/**
 * Ambient lavender background for the Media & Prompts onboarding screen,
 * matching the reference top-center sparkle and delicate bottom corner accents.
 */
export function MediaPromptsBackground({
  topSparkleOffset,
}: MediaPromptsBackgroundProps = {}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const waveDriftY = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      waveDriftY.value = 0;
      return;
    }
    waveDriftY.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 4000, easing: Easing.inOut(Easing.sin) }),
        withTiming(4, { duration: 4000, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
  }, [reducedMotion, waveDriftY]);

  const waveAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: waveDriftY.value }],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, waveAnimatedStyle]}>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 390 844"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            <RadialGradient id="mediaTopGlow" cx="50%" cy="14%" r="46%">
              <Stop offset="0%" stopColor={colors.glowWhite} stopOpacity="0.96" />
              <Stop offset="100%" stopColor={colors.glowFade} stopOpacity="0" />
            </RadialGradient>
            <LinearGradient id="mediaBottomWave" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor={colors.mediaWaveStart} stopOpacity="0.48" />
              <Stop offset="100%" stopColor={colors.mediaWaveEnd} stopOpacity="0.65" />
            </LinearGradient>
          </Defs>

          <Path d="M0 0H390V260H0Z" fill="url(#mediaTopGlow)" />

          {/* Subtle bottom-left and bottom-right organic lavender shapes */}
          <Path
            d="M-10 735C52 752 108 796 154 848H-10Z"
            fill="url(#mediaBottomWave)"
          />
          <Path
            d="M235 848C284 786 334 736 396 718V848Z"
            fill="url(#mediaBottomWave)"
          />
          <Path
            d="M214 848C262 762 324 708 396 694"
            stroke={colors.waveStroke}
            strokeWidth={1.3}
            strokeOpacity={0.45}
            fill="none"
          />
        </Svg>
      </Animated.View>

      {/* Top-center 4-point sparkle above header */}
      <View
        style={[
          styles.sparkle,
          {
            top: topSparkleOffset ?? insets.top + 18,
            alignSelf: 'center',
          },
        ]}
      >
        <SparkleIcon size={28} color={colors.sparkleRoyalBlue} animated delayMs={100} />
      </View>

      {/* Bottom-left delicate lavender sparkles */}
      <View
        style={[
          styles.sparkle,
          {
            bottom: Math.max(insets.bottom + 84, Math.round(height * 0.11)),
            left: Math.round(width * 0.055),
          },
        ]}
      >
        <SparkleIcon size={20} color={colors.sparkleLavender} animated delayMs={300} />
      </View>
      <View
        style={[
          styles.sparkle,
          {
            bottom: Math.max(insets.bottom + 14, 24),
            left: Math.round(width * 0.065),
          },
        ]}
      >
        <SparkleIcon size={22} color={colors.sparkleLavender} animated delayMs={650} />
      </View>

      {/* Bottom-right delicate lavender sparkles */}
      <View
        style={[
          styles.sparkle,
          {
            bottom: Math.max(insets.bottom + 90, Math.round(height * 0.12)),
            right: Math.round(width * 0.06),
          },
        ]}
      >
        <SparkleIcon size={18} color={colors.sparkleLavender} animated delayMs={450} />
      </View>
      <View
        style={[
          styles.sparkle,
          {
            bottom: Math.max(insets.bottom + 18, 28),
            right: Math.round(width * 0.07),
          },
        ]}
      >
        <SparkleIcon size={22} color={colors.sparkleLavender} animated delayMs={800} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sparkle: {
    position: 'absolute',
    zIndex: 0,
    opacity: 0.35,
  },
});
