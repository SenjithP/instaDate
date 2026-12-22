import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccessibility } from '../../providers/AccessibilityProvider';
import { colors, fonts, getAccessibleColors, scaleFont } from '../../theme/tokens';

export interface PermissionDeniedStateProps {
  title: string;
  description: string;
  onRetryPermission?: () => void;
  onOpenSettings?: () => void;
  onBack?: () => void;
  testID?: string;
}

export function PermissionDeniedState({
  title,
  description,
  onRetryPermission,
  onOpenSettings,
  onBack,
  testID = 'shared-permission-denied-state',
}: PermissionDeniedStateProps) {
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  const handleOpenSettings = () => {
    if (onOpenSettings) {
      onOpenSettings();
      return;
    }
    void Linking.openSettings().catch(() => {});
  };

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
      testID={testID}
    >
      <Text style={[styles.title, { fontSize: scaleFont(16, textScale), color: a11y.textPrimary }]}>
        {title}
      </Text>
      <Text
        style={[
          styles.description,
          { fontSize: scaleFont(13, textScale), color: a11y.textSecondary },
        ]}
      >
        {description}
      </Text>
      <View style={styles.actions}>
        <Pressable
          onPress={handleOpenSettings}
          style={styles.primaryBtn}
          accessibilityRole="button"
          testID={`${testID}-settings-btn`}
        >
          <Text style={[styles.primaryText, { fontSize: scaleFont(13, textScale) }]}>
            Open Settings
          </Text>
        </Pressable>
        {onRetryPermission ? (
          <Pressable
            onPress={onRetryPermission}
            style={[styles.secondaryBtn, { borderColor: a11y.cardBorder }]}
            accessibilityRole="button"
            testID={`${testID}-retry-btn`}
          >
            <Text
              style={[
                styles.secondaryText,
                { fontSize: scaleFont(13, textScale), color: a11y.textPrimary },
              ]}
            >
              Try Again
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  title: {
    fontFamily: fonts.bold,
  },
  description: {
    fontFamily: fonts.regular,
    lineHeight: 19,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  primaryText: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  secondaryBtn: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  secondaryText: {
    fontFamily: fonts.semiBold,
  },
});
