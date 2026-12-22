import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccessibility } from '../../providers/AccessibilityProvider';
import { colors, fonts, getAccessibleColors, scaleFont } from '../../theme/tokens';

export interface ErrorStateProps {
  title?: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
  onBack?: () => void;
  showHelp?: boolean;
  testID?: string;
}

export function sanitizeRecoveryErrorMessage(raw: string): string {
  const trimmed = (raw || '').trim();
  if (
    !trimmed ||
    trimmed.includes('at ') ||
    trimmed.includes('TypeError:') ||
    trimmed.includes('SyntaxError:')
  ) {
    return 'Something went wrong. Your progress is safe — please try again.';
  }
  return trimmed;
}

export function ErrorState({
  title = 'Unable to complete action',
  message,
  retryLabel = 'Retry',
  onRetry,
  onBack,
  showHelp = true,
  testID = 'shared-error-state',
}: ErrorStateProps) {
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);
  const safeMessage = sanitizeRecoveryErrorMessage(message);

  return (
    <View
      style={[
        styles.box,
        {
          borderColor: highContrast ? '#991B1B' : '#FECACA',
          borderWidth: highContrast ? 1.5 : 1,
        },
      ]}
      accessibilityRole="alert"
      testID={testID}
    >
      <Text style={[styles.title, { fontSize: scaleFont(14, textScale) }]}>{title}</Text>
      <Text style={[styles.message, { fontSize: scaleFont(13, textScale) }]}>
        {safeMessage}
      </Text>
      <View style={styles.actions}>
        {onRetry ? (
          <Pressable
            onPress={onRetry}
            style={styles.retryBtn}
            accessibilityRole="button"
            testID={`${testID}-retry-btn`}
          >
            <Text style={[styles.retryText, { fontSize: scaleFont(13, textScale) }]}>
              {retryLabel}
            </Text>
          </Pressable>
        ) : null}
        {onBack ? (
          <Pressable
            onPress={onBack}
            style={[styles.secondaryBtn, { borderColor: a11y.cardBorder }]}
            accessibilityRole="button"
            testID={`${testID}-back-btn`}
          >
            <Text
              style={[
                styles.secondaryText,
                { fontSize: scaleFont(13, textScale), color: a11y.textPrimary },
              ]}
            >
              Back
            </Text>
          </Pressable>
        ) : null}
        {showHelp ? (
          <Pressable
            onPress={() => router.push('/help-center' as never)}
            style={[styles.secondaryBtn, { borderColor: a11y.cardBorder }]}
            accessibilityRole="button"
            testID={`${testID}-help-btn`}
          >
            <Text
              style={[
                styles.secondaryText,
                { fontSize: scaleFont(13, textScale), color: a11y.textPrimary },
              ]}
            >
              Help
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 14,
    padding: 14,
    backgroundColor: '#FEF2F2',
    gap: 8,
  },
  title: {
    fontFamily: fonts.bold,
    color: '#991B1B',
  },
  message: {
    fontFamily: fonts.medium,
    color: '#7F1D1D',
    lineHeight: 19,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  retryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryText: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  secondaryBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  secondaryText: {
    fontFamily: fonts.semiBold,
  },
});
