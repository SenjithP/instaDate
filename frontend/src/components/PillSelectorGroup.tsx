import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { colors, fonts, layout } from '../theme/tokens';

interface PillChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  variant: 'soft' | 'white';
  hasError?: boolean;
}

function PillChip({ label, selected, onPress, variant, hasError }: PillChipProps) {
  const reducedMotion = useReducedMotion();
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
    if (!reducedMotion) {
      scale.set(withSpring(0.96, { damping: 18, stiffness: 320 }));
    }
  };

  const handlePressOut = () => {
    if (!reducedMotion) {
      scale.set(withSpring(1, { damping: 16, stiffness: 280 }));
    }
  };

  return (
    <Animated.View style={[styles.chipWrapper, animatedStyle]}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={label}
        style={[
          styles.chipBase,
          variant === 'soft' ? styles.chipSoft : styles.chipWhite,
          hasError && !selected && styles.chipErrorBorder,
          selected && styles.chipSelectedShadow,
        ]}
      >
        {selected ? (
          <LinearGradient
            colors={colors.chipSelectedGradient}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.chipSelectedGradient}
          >
            <Text style={styles.chipTextSelected} maxFontSizeMultiplier={1.2}>
              {label}
            </Text>
          </LinearGradient>
        ) : (
          <Text style={styles.chipTextUnselected} maxFontSizeMultiplier={1.2}>
            {label}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

interface PillSelectorGroupProps<T extends string> {
  label: string;
  helperText?: string;
  options: readonly T[];
  value: T | undefined;
  onChange: (value: T) => void;
  errorMessage?: string;
  chipVariant?: 'soft' | 'white';
}

export function PillSelectorGroup<T extends string>({
  label,
  helperText,
  options,
  value,
  onChange,
  errorMessage,
  chipVariant = 'soft',
}: PillSelectorGroupProps<T>) {
  const hasError = Boolean(errorMessage);

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>

      {helperText ? (
        <Text style={styles.helperText} maxFontSizeMultiplier={1.2}>
          {helperText}
        </Text>
      ) : null}

      <View
        style={[
          styles.row,
          options.length === 2 ? styles.rowTwoCols : styles.rowThreeCols,
        ]}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
      >
        {options.map((option) => (
          <PillChip
            key={option}
            label={option}
            selected={value === option}
            onPress={() => onChange(option)}
            variant={chipVariant}
            hasError={hasError}
          />
        ))}
      </View>

      {hasError && (
        <Animated.Text
          entering={FadeInDown.duration(180)}
          style={styles.errorText}
          accessibilityRole="alert"
        >
          {errorMessage}
        </Animated.Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fieldGroup: {
    width: '100%',
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.brandPrimary,
  },
  helperText: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textHelperPurple,
    marginTop: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 9,
  },
  rowThreeCols: {
    gap: 10,
  },
  rowTwoCols: {
    gap: 12,
  },
  chipWrapper: {
    flex: 1,
  },
  chipBase: {
    height: 44,
    borderRadius: layout.pillRadius,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 1,
  },
  chipSoft: {
    backgroundColor: colors.surfaceSoftLavender,
    borderColor: colors.borderChipSoft,
  },
  chipWhite: {
    backgroundColor: colors.surfaceWhiteTranslucent,
    borderColor: colors.borderChipWhite,
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.05,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
      android: {
        elevation: 1,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.05,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  chipErrorBorder: {
    borderColor: colors.error,
  },
  chipSelectedShadow: {
    borderColor: colors.borderChipSelected,
    ...Platform.select({
      ios: {
        shadowColor: colors.brandPrimary,
        shadowOpacity: 0.24,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
      android: {
        elevation: 3,
        shadowColor: colors.brandPrimary,
      },
      default: {
        shadowColor: colors.brandPrimary,
        shadowOpacity: 0.24,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
    }),
  },
  chipSelectedGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  chipTextUnselected: {
    fontFamily: fonts.semiBold,
    fontSize: 14.5,
    color: colors.brandPrimary,
  },
  chipTextSelected: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: colors.white,
  },
  errorText: {
    marginTop: 5,
    marginLeft: 12,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 16,
    color: colors.error,
  },
});
