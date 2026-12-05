import React, { useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { colors, fonts, layout } from '../theme/tokens';

interface PillTextInputProps extends Omit<TextInputProps, 'style'> {
  label: string;
  icon: React.ReactNode;
  errorMessage?: string;
}

export function PillTextInput({
  label,
  icon,
  errorMessage,
  onFocus,
  onBlur,
  ...textInputProps
}: PillTextInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const reducedMotion = useReducedMotion();
  const focusScale = useSharedValue(1);
  const hasError = Boolean(errorMessage);

  const animatedContainerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: focusScale.value }],
  }));

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>

      <Animated.View
        style={[
          styles.pillContainer,
          isFocused && styles.pillFocused,
          hasError && styles.pillError,
          animatedContainerStyle,
        ]}
      >
        <View style={styles.iconWrapper}>{icon}</View>
        <TextInput
          {...textInputProps}
          style={styles.input}
          placeholderTextColor={colors.textPlaceholder}
          accessibilityLabel={textInputProps.accessibilityLabel ?? label}
          onFocus={(e) => {
            setIsFocused(true);
            if (!reducedMotion) {
              focusScale.set(withSpring(1.012, { damping: 18, stiffness: 320 }));
            }
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            if (!reducedMotion) {
              focusScale.set(withSpring(1, { damping: 18, stiffness: 300 }));
            }
            onBlur?.(e);
          }}
        />
      </Animated.View>

      {hasError && (
        <Animated.Text
          entering={reducedMotion ? undefined : FadeInDown.duration(180)}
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
    marginBottom: 8,
  },
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    borderRadius: layout.pillRadius,
    backgroundColor: colors.white,
    borderWidth: 1.2,
    borderColor: colors.borderInput,
    paddingHorizontal: 18,
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
      android: {
        elevation: 2,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
    }),
  },
  pillFocused: {
    borderColor: colors.borderInputFocused,
    borderWidth: 1.5,
  },
  pillError: {
    borderColor: colors.error,
    borderWidth: 1.4,
  },
  iconWrapper: {
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15.5,
    color: colors.brandPrimary,
    paddingVertical: 0,
    height: '100%',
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
