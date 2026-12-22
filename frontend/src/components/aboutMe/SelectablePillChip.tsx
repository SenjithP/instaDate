import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { useAccessibility } from '../../providers/AccessibilityProvider';
import { colors, fonts, layout } from '../../theme/tokens';

interface SelectablePillChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: ViewStyle;
}

export function SelectablePillChip({
  label,
  selected,
  onPress,
  disabled = false,
  fullWidth = false,
  style,
}: SelectablePillChipProps) {
  const systemReducedMotion = useReducedMotion();
  const {
    reducedMotion: userReducedMotion,
    textScale,
    highContrast,
  } = useAccessibility();
  const reducedMotion = Boolean(systemReducedMotion || userReducedMotion);
  const scale = useSharedValue(1);
  const wasSelectedRef = useRef(selected);

  useEffect(() => {
    if (selected && !wasSelectedRef.current && !reducedMotion) {
      scale.set(
        withSequence(
          withSpring(1.045, { damping: 12, stiffness: 360 }),
          withSpring(1, { damping: 14, stiffness: 280 })
        )
      );
    }
    wasSelectedRef.current = selected;
  }, [reducedMotion, scale, selected]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (disabled || reducedMotion) return;
    scale.set(withSpring(0.96, { damping: 18, stiffness: 320 }));
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    scale.set(withSpring(1, { damping: 16, stiffness: 280 }));
  };

  return (
    <Animated.View
      style={[fullWidth && styles.fullWidthWrapper, animatedStyle, style]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ selected, disabled }}
        accessibilityLabel={label}
        style={[
          styles.chip,
          selected ? styles.chipSelectedShadow : styles.chipUnselected,
          highContrast && { borderWidth: 2, borderColor: colors.brandPrimary },
          disabled && !selected && styles.chipDisabled,
        ]}
      >
        {selected ? (
          <LinearGradient
            colors={colors.chipSelectedGradient}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.selectedGradient}
          >
            <Text
              style={[styles.textSelected, { fontSize: Math.round(13.5 * textScale) }]}
              maxFontSizeMultiplier={1.2}
            >
              {label}
            </Text>
          </LinearGradient>
        ) : (
          <Text
            style={[styles.textUnselected, { fontSize: Math.round(13.5 * textScale) }]}
            maxFontSizeMultiplier={1.2}
          >
            {label}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fullWidthWrapper: {
    width: '100%',
  },
  chip: {
    minHeight: 42,
    borderRadius: layout.pillRadius,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 1.1,
  },
  chipUnselected: {
    backgroundColor: colors.surfaceWhiteTranslucent,
    borderColor: colors.borderChipWhite,
    paddingHorizontal: 14,
    paddingVertical: 9,
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.05,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 2 },
      },
      android: {
        elevation: 1,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.05,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  chipSelectedShadow: {
    borderColor: colors.borderChipSelected,
    ...Platform.select({
      ios: {
        shadowColor: colors.brandPrimary,
        shadowOpacity: 0.22,
        shadowRadius: 7,
        shadowOffset: { width: 0, height: 3 },
      },
      android: {
        elevation: 3,
        shadowColor: colors.brandPrimary,
      },
      default: {
        shadowColor: colors.brandPrimary,
        shadowOpacity: 0.22,
        shadowRadius: 7,
        shadowOffset: { width: 0, height: 3 },
      },
    }),
  },
  chipDisabled: {
    opacity: 0.45,
  },
  selectedGradient: {
    width: '100%',
    minHeight: 42,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  textUnselected: {
    fontFamily: fonts.semiBold,
    fontSize: 13.5,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  textSelected: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.white,
    textAlign: 'center',
  },
});
