import React, { useEffect } from 'react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme/tokens';

interface SparkleIconProps {
  size?: number;
  color?: string;
  opacity?: number;
  animated?: boolean;
  delayMs?: number;
}

export function SparkleIcon({
  size = 22,
  color = colors.sparkleLavender,
  opacity = 1,
  animated = false,
  delayMs = 0,
}: SparkleIconProps) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const pulseOpacity = useSharedValue(opacity);

  useEffect(() => {
    if (!animated || reducedMotion) {
      scale.value = 1;
      pulseOpacity.value = opacity;
      return;
    }

    scale.value = withDelay(
      delayMs,
      withRepeat(
        withSequence(
          withTiming(1.14, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.92, { duration: 1500, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        true
      )
    );

    pulseOpacity.value = withDelay(
      delayMs,
      withRepeat(
        withSequence(
          withTiming(opacity, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
          withTiming(Math.max(0.5, opacity * 0.72), {
            duration: 1500,
            easing: Easing.inOut(Easing.sin),
          })
        ),
        -1,
        true
      )
    );
  }, [animated, delayMs, opacity, pulseOpacity, reducedMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: pulseOpacity.value,
  }));

  return (
    <Animated.View style={animatedStyle} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 1C12.7 7.4 16.6 11.3 23 12C16.6 12.7 12.7 16.6 12 23C11.3 16.6 7.4 12.7 1 12C7.4 11.3 11.3 7.4 12 1Z"
          fill={color}
        />
      </Svg>
    </Animated.View>
  );
}
