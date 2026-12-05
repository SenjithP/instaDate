import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  RELATIONSHIP_GOAL_OPTIONS,
  type RelationshipGoalOption,
} from '../../schemas/mediaPromptsSchema';
import { colors, fonts } from '../../theme/tokens';
import { SelectablePillChip } from './SelectablePillChip';

interface AboutMeStepGoalProps {
  value: RelationshipGoalOption | undefined;
  onChange: (value: RelationshipGoalOption) => void;
}

export function AboutMeStepGoal({ value, onChange }: AboutMeStepGoalProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading} maxFontSizeMultiplier={1.2}>
        Tell us who you are!
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
        A little personality goes a long way.
      </Text>

      <Text style={styles.questionLabel} maxFontSizeMultiplier={1.2}>
        1. What&apos;s your relationship goal?
      </Text>

      <View style={styles.optionsStack}>
        {RELATIONSHIP_GOAL_OPTIONS.map((option) => (
          <SelectablePillChip
            key={option}
            label={option}
            selected={value === option}
            onPress={() => onChange(option)}
            fullWidth
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  heading: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    lineHeight: 32,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 6,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  questionLabel: {
    marginTop: 26,
    marginBottom: 14,
    fontFamily: fonts.bold,
    fontSize: 15.5,
    color: colors.brandPrimary,
  },
  optionsStack: {
    gap: 11,
  },
});
