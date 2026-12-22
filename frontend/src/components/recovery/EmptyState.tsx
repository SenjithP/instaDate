import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccessibility } from '../../providers/AccessibilityProvider';
import { colors, fonts, getAccessibleColors, scaleFont } from '../../theme/tokens';

export interface EmptyStateAction {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  testID?: string;
}

export interface EmptyStateProps {
  title: string;
  description: string;
  actions?: EmptyStateAction[];
  testID?: string;
}

export function EmptyState({
  title,
  description,
  actions = [],
  testID = 'shared-empty-state',
}: EmptyStateProps) {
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
      {actions.length > 0 ? (
        <View style={styles.actions}>
          {actions.map((action, idx) => {
            const isPrimary = action.variant !== 'secondary' && idx === 0;
            return (
              <Pressable
                key={action.label}
                onPress={action.onPress}
                style={[
                  isPrimary ? styles.primaryBtn : styles.secondaryBtn,
                  !isPrimary && { borderColor: a11y.cardBorder },
                ]}
                accessibilityRole="button"
                testID={action.testID}
              >
                <Text
                  style={[
                    isPrimary ? styles.primaryText : styles.secondaryText,
                    !isPrimary && { color: a11y.textPrimary },
                    { fontSize: scaleFont(13, textScale) },
                  ]}
                >
                  {action.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    padding: 18,
    gap: 8,
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.bold,
    textAlign: 'center',
  },
  description: {
    fontFamily: fonts.regular,
    textAlign: 'center',
    lineHeight: 19,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: 6,
  },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
  },
  primaryText: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  secondaryBtn: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  secondaryText: {
    fontFamily: fonts.semiBold,
  },
});
