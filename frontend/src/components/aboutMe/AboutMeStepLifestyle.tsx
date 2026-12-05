import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  DIET_OPTIONS,
  DRINKING_OPTIONS,
  PERSONALITY_TYPE_OPTIONS,
  PETS_OPTIONS,
  SMOKING_OPTIONS,
  WORKOUT_OPTIONS,
  type AboutMeDraft,
  type DietOption,
  type DrinkingOption,
  type PersonalityTypeOption,
  type PetsOption,
  type SmokingOption,
  type WorkoutOption,
} from '../../schemas/mediaPromptsSchema';
import { colors, fonts } from '../../theme/tokens';
import { SelectablePillChip } from './SelectablePillChip';

interface AboutMeStepLifestyleProps {
  draft: AboutMeDraft;
  onUpdate: (patch: Partial<AboutMeDraft>) => void;
}

interface LifestyleSectionProps<T extends string> {
  title: string;
  options: readonly T[];
  value: T | undefined;
  onSelect: (value: T) => void;
}

function LifestyleSection<T extends string>({
  title,
  options,
  value,
  onSelect,
}: LifestyleSectionProps<T>) {
  return (
    <View style={styles.section}>
      <Text style={styles.questionLabel} maxFontSizeMultiplier={1.2}>
        {title}
      </Text>
      <View style={styles.chipsWrap}>
        {options.map((option) => (
          <SelectablePillChip
            key={option}
            label={option}
            selected={value === option}
            onPress={() => onSelect(option)}
            style={styles.chipItem}
          />
        ))}
      </View>
    </View>
  );
}

export function AboutMeStepLifestyle({
  draft,
  onUpdate,
}: AboutMeStepLifestyleProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading} maxFontSizeMultiplier={1.2}>
        Lifestyle &amp; Personal Preferences
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
        Help others understand your everyday lifestyle.
      </Text>

      <View style={styles.sectionsStack}>
        <LifestyleSection<DrinkingOption>
          title="1. Do you drink?"
          options={DRINKING_OPTIONS}
          value={draft.drinking}
          onSelect={(drinking) => onUpdate({ drinking })}
        />

        <LifestyleSection<SmokingOption>
          title="2. Do you smoke?"
          options={SMOKING_OPTIONS}
          value={draft.smoking}
          onSelect={(smoking) => onUpdate({ smoking })}
        />

        <LifestyleSection<WorkoutOption>
          title="3. Do you work out?"
          options={WORKOUT_OPTIONS}
          value={draft.workout}
          onSelect={(workout) => onUpdate({ workout })}
        />

        <LifestyleSection<PetsOption>
          title="4. Do you have pets?"
          options={PETS_OPTIONS}
          value={draft.pets}
          onSelect={(pets) => onUpdate({ pets })}
        />

        <LifestyleSection<DietOption>
          title="5. Dietary preference (optional)"
          options={DIET_OPTIONS}
          value={draft.diet}
          onSelect={(diet) =>
            onUpdate({ diet: draft.diet === diet ? undefined : diet })
          }
        />

        <LifestyleSection<PersonalityTypeOption>
          title="6. Are you an introvert or extrovert? (optional)"
          options={PERSONALITY_TYPE_OPTIONS}
          value={draft.personalityType}
          onSelect={(personalityType) =>
            onUpdate({
              personalityType:
                draft.personalityType === personalityType
                  ? undefined
                  : personalityType,
            })
          }
        />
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
    fontSize: 23,
    lineHeight: 29,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 6,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  sectionsStack: {
    marginTop: 20,
    gap: 16,
  },
  section: {
    width: '100%',
  },
  questionLabel: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: colors.brandPrimary,
    marginBottom: 9,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipItem: {
    minWidth: '30%',
  },
});
