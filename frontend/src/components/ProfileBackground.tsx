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
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { colors } from '../theme/tokens';
import { SparkleIcon } from './SparkleIcon';

/**
 * Decorative lavender background with soft organic shapes, top-right arc,
 * and animated 4-point sparkles matching the onboarding design system.
 */
export function ProfileBackground() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const blobFloatY = useSharedValue(0);
  const blobFloatX = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      blobFloatY.value = 0;
      blobFloatX.value = 0;
      return;
    }

    blobFloatY.value = withRepeat(
      withSequence(
        withTiming(-7, { duration: 3800, easing: Easing.inOut(Easing.sin) }),
        withTiming(5, { duration: 3800, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    blobFloatX.value = withRepeat(
      withSequence(
        withTiming(4, { duration: 4600, easing: Easing.inOut(Easing.sin) }),
        withTiming(-4, { duration: 4600, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
  }, [blobFloatX, blobFloatY, reducedMotion]);

  const blobDriftStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: blobFloatY.value },
      { translateX: blobFloatX.value },
    ],
  }));

  const topZoneHeight = Math.max(96, Math.min(Math.round(height * 0.145), 140));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Full-canvas soft radial glows and organic lavender blobs */}
      <Animated.View style={[StyleSheet.absoluteFill, blobDriftStyle]}>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 390 844"
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
        >
        <Defs>
          <RadialGradient id="profileTopGlow" cx="50%" cy="16%" r="48%">
            <Stop offset="0%" stopColor={colors.glowWhite} stopOpacity="0.95" />
            <Stop offset="100%" stopColor={colors.glowFade} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="profileTopRightGlow" cx="85%" cy="4%" r="36%">
            <Stop offset="0%" stopColor={colors.glowTopRightAlt} stopOpacity="0.58" />
            <Stop offset="100%" stopColor={colors.glowFade} stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="leftOrganicBlob" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={colors.blobRightStart} stopOpacity="0.46" />
            <Stop offset="100%" stopColor={colors.blobLeftEnd} stopOpacity="0.28" />
          </LinearGradient>
          <LinearGradient id="rightOrganicBlob" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={colors.blobRightSoftStart} stopOpacity="0.44" />
            <Stop offset="100%" stopColor={colors.blobLeftEnd} stopOpacity="0.24" />
          </LinearGradient>
          <LinearGradient id="bottomBlob" x1="0.5" y1="0" x2="0.5" y2="1">
            <Stop offset="0%" stopColor={colors.blobBottomStart} stopOpacity="0.48" />
            <Stop offset="100%" stopColor={colors.blobBottomEnd} stopOpacity="0.68" />
          </LinearGradient>
        </Defs>

        <Path d="M0 0H390V280H0Z" fill="url(#profileTopGlow)" />
        <Path d="M110 0H390V200H110Z" fill="url(#profileTopRightGlow)" />

        {/* Left organic shape behind Name / DOB */}
        <Path
          d="M-20 112C48 134 94 206 102 288C110 364 68 440 8 474C-8 482 -16 486 -20 488Z"
          fill="url(#leftOrganicBlob)"
        />

        {/* Right organic circular blob behind DOB / Gender */}
        <Circle cx="364" cy="316" r="88" fill="url(#rightOrganicBlob)" />

        {/* Bottom-left & bottom-right soft organic clouds */}
        <Path
          d="M-10 788C44 794 94 814 128 848H-10Z"
          fill="url(#bottomBlob)"
        />
          <Path
            d="M310 848C334 804 364 780 396 768V848Z"
            fill="url(#bottomBlob)"
          />
        </Svg>
      </Animated.View>

      {/* Top-right curved arc */}
      <View style={[styles.topZone, { height: topZoneHeight }]}>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 390 120"
          preserveAspectRatio="none"
        >
          <Path
            d="M162 -4C204 58 282 108 396 92"
            stroke={colors.waveStroke}
            strokeWidth={1.6}
            strokeOpacity={0.78}
            fill="none"
          />
        </Svg>
      </View>

      {/* Top-right sparkle near curved arc */}
      <View
        style={[
          styles.sparkle,
          {
            top: Math.max(insets.top + 32, Math.round(topZoneHeight * 0.68)),
            right: Math.round(width * 0.055),
          },
        ]}
      >
        <SparkleIcon size={26} color={colors.sparkleLavender} animated delayMs={200} />
      </View>

      {/* Top-center sparkle above title */}
      <View
        style={[
          styles.sparkle,
          {
            top: insets.top + 48,
            alignSelf: 'center',
          },
        ]}
      >
        <SparkleIcon size={24} color={colors.sparkleLavender} animated delayMs={0} />
      </View>

      {/* Left-middle sparkle */}
      <View
        style={[
          styles.sparkle,
          {
            top: Math.round(height * 0.245),
            left: Math.round(width * 0.05),
          },
        ]}
      >
        <SparkleIcon size={18} color={colors.sparkleLavender} animated delayMs={450} />
      </View>

      {/* Right-middle sparkle */}
      <View
        style={[
          styles.sparkle,
          {
            top: Math.round(height * 0.43),
            right: Math.round(width * 0.045),
          },
        ]}
      >
        <SparkleIcon size={18} color={colors.sparkleLavender} animated delayMs={700} />
      </View>

      {/* Bottom-right sparkle near Continue button */}
      <View
        style={[
          styles.sparkle,
          {
            bottom: Math.max(insets.bottom + 96, Math.round(height * 0.135)),
            right: Math.round(width * 0.045),
          },
        ]}
      >
        <SparkleIcon size={20} color={colors.sparkleLavender} animated delayMs={950} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topZone: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  sparkle: {
    position: 'absolute',
    zIndex: 1,
  },
});
