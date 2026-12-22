import React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useAccessibility } from '../../providers/AccessibilityProvider';

interface AnimatedPressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  children: React.ReactNode;
}

const SPRING_CONFIG = { damping: 18, stiffness: 260, mass: 0.8 };

export function AnimatedPressable({
  style,
  scaleTo = 0.97,
  disabled,
  onPress,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: AnimatedPressableProps) {
  const { reducedMotion, hapticsEnabled } = useAccessibility();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const flat = StyleSheet.flatten(style) ?? {};
  const outerLayoutStyle: ViewStyle = {
    ...(flat.flex !== undefined ? { flex: flat.flex } : {}),
    ...(flat.flexGrow !== undefined ? { flexGrow: flat.flexGrow } : {}),
    ...(flat.flexShrink !== undefined ? { flexShrink: flat.flexShrink } : {}),
    ...(flat.flexBasis !== undefined ? { flexBasis: flat.flexBasis } : {}),
    ...(flat.alignSelf !== undefined ? { alignSelf: flat.alignSelf } : {}),
    ...(flat.width !== undefined ? { width: flat.width } : {}),
    ...(flat.minWidth !== undefined ? { minWidth: flat.minWidth } : {}),
    ...(flat.maxWidth !== undefined ? { maxWidth: flat.maxWidth } : {}),
  };

  return (
    <Pressable
      disabled={disabled}
      style={outerLayoutStyle}
      onPress={(e) => {
        if (hapticsEnabled && !disabled && Platform.OS !== 'web') {
          void import('expo-haptics')
            .then((Haptics) => Haptics.selectionAsync())
            .catch(() => {});
        }
        onPress?.(e);
      }}
      onPressIn={(e) => {
        if (!reducedMotion && !disabled) {
          scale.set(withSpring(scaleTo, SPRING_CONFIG));
          opacity.set(withSpring(0.92, SPRING_CONFIG));
        }
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reducedMotion) {
          scale.set(withSpring(1, SPRING_CONFIG));
          opacity.set(withSpring(1, SPRING_CONFIG));
        }
        onPressOut?.(e);
      }}
      {...rest}
    >
      <Animated.View
        style={[
          style,
          { flex: undefined, flexGrow: undefined, flexShrink: undefined },
          animatedStyle,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}
