import React from 'react';
import {
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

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
  onPressIn,
  onPressOut,
  children,
  ...rest
}: AnimatedPressableProps) {
  const reducedMotion = useReducedMotion();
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
      onPressIn={(e) => {
        if (!reducedMotion && !disabled) {
          scale.value = withSpring(scaleTo, SPRING_CONFIG);
          opacity.value = withSpring(0.92, SPRING_CONFIG);
        }
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reducedMotion) {
          scale.value = withSpring(1, SPRING_CONFIG);
          opacity.value = withSpring(1, SPRING_CONFIG);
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
