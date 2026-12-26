import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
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

interface AuthButtonProps {
  label: string;
  icon: React.ReactNode;
  variant?: 'outlined' | 'elevated';
  onPress?: () => void;
  accessibilityLabel?: string;
  shimmerDelayMs?: number;
}

export function AuthButton({
  label,
  icon,
  variant = 'elevated',
  onPress,
  accessibilityLabel,
  shimmerDelayMs = 800,
}: AuthButtonProps) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const shimmerX = useSharedValue(-160);

  useEffect(() => {
    if (reducedMotion) return;

    shimmerX.value = withDelay(
      shimmerDelayMs,
      withRepeat(
        withSequence(
          withTiming(380, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
          withDelay(3200, withTiming(-160, { duration: 0 }))
        ),
        -1,
        false
      )
    );
  }, [reducedMotion, shimmerDelayMs, shimmerX]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shimmerX.value }, { skewX: '-20deg' }],
  }));

  const handlePressIn = () => {
    if (reducedMotion) {
      opacity.set(0.85);
      return;
    }
    scale.set(withSpring(0.975, { damping: 18, stiffness: 320 }));
    opacity.set(withTiming(0.92, { duration: 100 }));
  };

  const handlePressOut = () => {
    if (reducedMotion) {
      opacity.set(1);
      return;
    }
    scale.set(withSpring(1, { damping: 16, stiffness: 280 }));
    opacity.set(withTiming(1, { duration: 140 }));
  };

  return (
    <Animated.View style={[styles.wrapper, animatedStyle]}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        style={[
          styles.button,
          variant === 'outlined' ? styles.outlined : styles.elevated,
        ]}
      >
        {!reducedMotion && (
          <Animated.View
            pointerEvents="none"
            style={[styles.shimmerOverlay, shimmerStyle]}
          >
            <LinearGradient
              colors={colors.shimmerColors}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        )}
        <View style={styles.content}>
          <View style={styles.iconContainer}>{icon}</View>
          <Text
            style={styles.label}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {label}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    maxWidth: layout.buttonMaxWidth,
    alignSelf: 'center',
  },
  button: {
    width: '100%',
    minHeight: 50,
    borderRadius: layout.pillRadius,
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
    overflow: 'hidden',
  },
  shimmerOverlay: {
    position: 'absolute',
    top: -10,
    bottom: -10,
    left: 0,
    width: 72,
  },
  outlined: {
    borderWidth: 1.25,
    borderColor: colors.borderAuthOutlined,
    backgroundColor: colors.white,
    ...Platform.select({
      ios: {
        shadowColor: colors.whatsappBorder,
        shadowOpacity: 0.08,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
      android: {
        elevation: 2,
      },
      default: {
        shadowColor: colors.whatsappBorder,
        shadowOpacity: 0.08,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
    }),
  },
  elevated: {
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.14)',
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.11,
        shadowRadius: 11,
        shadowOffset: { width: 0, height: 4 },
      },
      android: {
        elevation: 3,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.11,
        shadowRadius: 11,
        shadowOffset: { width: 0, height: 4 },
      },
    }),
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    width: 232,
  },
  iconContainer: {
    width: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textBrandMedium,
    letterSpacing: -0.1,
  },
});
