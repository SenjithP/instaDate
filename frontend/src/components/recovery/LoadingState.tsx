import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccessibility } from '../../providers/AccessibilityProvider';
import { colors, fonts, getAccessibleColors, scaleFont } from '../../theme/tokens';

export interface LoadingStateProps {
  message?: string;
  cancelLabel?: string;
  canCancel?: boolean;
  onCancel?: () => void;
  testID?: string;
}

export function LoadingState({
  message = 'Working on it...',
  cancelLabel = 'Cancel',
  canCancel = false,
  onCancel,
  testID = 'shared-loading-state',
}: LoadingStateProps) {
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: a11y.cardBackground,
          borderColor: a11y.cardBorder,
          borderWidth: highContrast ? 1.5 : 1,
        },
      ]}
      accessibilityRole="progressbar"
      testID={testID}
    >
      <ActivityIndicator size="small" color={colors.brandPrimary} />
      <Text
        style={[
          styles.message,
          { fontSize: scaleFont(14, textScale), color: a11y.textPrimary },
        ]}
      >
        {message}
      </Text>
      {canCancel && onCancel ? (
        <Pressable
          onPress={onCancel}
          style={[styles.cancelBtn, { borderColor: a11y.cardBorder }]}
          accessibilityRole="button"
          testID={`${testID}-cancel-btn`}
        >
          <Text
            style={[
              styles.cancelText,
              { fontSize: scaleFont(13, textScale), color: a11y.textPrimary },
            ]}
          >
            {cancelLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  message: {
    fontFamily: fonts.semiBold,
    textAlign: 'center',
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 2,
  },
  cancelText: {
    fontFamily: fonts.bold,
  },
});
