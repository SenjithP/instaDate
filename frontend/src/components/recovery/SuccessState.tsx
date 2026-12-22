import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccessibility } from '../../providers/AccessibilityProvider';
import { colors, fonts, getAccessibleColors, scaleFont } from '../../theme/tokens';

export interface SuccessStateProps {
  title?: string;
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
  doneLabel?: string;
  onDone?: () => void;
  testID?: string;
}

export function SuccessState({
  title = 'Confirmed',
  message,
  undoLabel = 'Undo',
  onUndo,
  doneLabel = 'Done',
  onDone,
  testID = 'shared-success-state',
}: SuccessStateProps) {
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  return (
    <View
      style={[
        styles.box,
        {
          borderColor: highContrast ? '#166534' : '#BBF7D0',
          borderWidth: highContrast ? 1.5 : 1,
        },
      ]}
      testID={testID}
    >
      <Text style={[styles.title, { fontSize: scaleFont(14, textScale) }]}>{title}</Text>
      <Text style={[styles.message, { fontSize: scaleFont(13, textScale) }]}>{message}</Text>
      {(onUndo || onDone) ? (
        <View style={styles.actions}>
          {onUndo ? (
            <Pressable
              onPress={onUndo}
              style={[styles.secondaryBtn, { borderColor: a11y.cardBorder }]}
              accessibilityRole="button"
              testID={`${testID}-undo-btn`}
            >
              <Text
                style={[
                  styles.secondaryText,
                  { fontSize: scaleFont(13, textScale), color: a11y.textPrimary },
                ]}
              >
                {undoLabel}
              </Text>
            </Pressable>
          ) : null}
          {onDone ? (
            <Pressable
              onPress={onDone}
              style={styles.doneBtn}
              accessibilityRole="button"
              testID={`${testID}-done-btn`}
            >
              <Text style={[styles.doneText, { fontSize: scaleFont(13, textScale) }]}>
                {doneLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 14,
    padding: 14,
    backgroundColor: '#F0FDF4',
    gap: 6,
  },
  title: {
    fontFamily: fonts.bold,
    color: '#166534',
  },
  message: {
    fontFamily: fonts.medium,
    color: '#14532D',
    lineHeight: 19,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  secondaryBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  secondaryText: {
    fontFamily: fonts.semiBold,
  },
  doneBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
  },
  doneText: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
});
