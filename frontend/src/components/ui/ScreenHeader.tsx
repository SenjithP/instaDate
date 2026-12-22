import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAccessibility } from '../../providers/AccessibilityProvider';
import {
  colors,
  fonts,
  getAccessibleColors,
  scaleFont,
  shadows,
  spacing,
} from '../../theme/tokens';
import { BackArrowIcon } from '../aboutMe/AboutMeIcons';
import { AnimatedPressable } from './AnimatedPressable';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
}

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  rightSlot,
}: ScreenHeaderProps) {
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  return (
    <View style={styles.header}>
      {onBack ? (
        <AnimatedPressable
          onPress={onBack}
          style={[
            styles.backBtn,
            shadows.card,
            { borderColor: a11y.cardBorder },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <BackArrowIcon size={20} color={a11y.textPrimary} />
        </AnimatedPressable>
      ) : null}
      <View style={styles.titleWrap}>
        <Text
          style={[
            styles.title,
            { fontSize: scaleFont(22, textScale), color: a11y.textPrimary },
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[
              styles.subtitle,
              { fontSize: scaleFont(13, textScale), color: a11y.textSecondary },
            ]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {rightSlot ?? null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  titleWrap: {
    flex: 1,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    color: colors.brandPrimary,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 1,
  },
});
