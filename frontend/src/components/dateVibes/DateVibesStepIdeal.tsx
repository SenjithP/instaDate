import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  BEST_TIME_OF_DAY_OPTIONS,
  BUDGET_VIBE_OPTIONS,
  IDEAL_FIRST_DATE_OPTIONS,
  type BestTimeOfDayOption,
  type BudgetVibeOption,
  type DateVibesDraft,
  type IdealFirstDateOption,
} from '../../schemas/mediaPromptsSchema';
import { colors, fonts } from '../../theme/tokens';
import { SelectablePillChip } from '../aboutMe/SelectablePillChip';

interface DateVibesStepIdealProps {
  draft: DateVibesDraft;
  onUpdate: (patch: Partial<DateVibesDraft>) => void;
}

export function DateVibesStepIdeal({
  draft,
  onUpdate,
}: DateVibesStepIdealProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading} maxFontSizeMultiplier={1.2}>
        Date vibes
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
        What&apos;s your ideal date like?
      </Text>

      <View style={styles.sectionsStack}>
        {/* 1. Your ideal first date (3-column wrapped grid) */}
        <View style={styles.section}>
          <Text style={styles.questionLabel} maxFontSizeMultiplier={1.2}>
            1. Your ideal first date
          </Text>
          <View style={styles.threeColGrid}>
            {IDEAL_FIRST_DATE_OPTIONS.map((option: IdealFirstDateOption) => (
              <SelectablePillChip
                key={option}
                label={option}
                selected={draft.idealFirstDate === option}
                onPress={() => onUpdate({ idealFirstDate: option })}
                style={styles.threeColItem}
              />
            ))}
          </View>
        </View>

        {/* 2. Best time of day */}
        <View style={styles.section}>
          <Text style={styles.questionLabel} maxFontSizeMultiplier={1.2}>
            2. Best time of day
          </Text>
          <View style={styles.chipsRow}>
            {BEST_TIME_OF_DAY_OPTIONS.map((option: BestTimeOfDayOption) => (
              <SelectablePillChip
                key={option}
                label={option}
                selected={draft.bestTimeOfDay === option}
                onPress={() => onUpdate({ bestTimeOfDay: option })}
                style={styles.flexChip}
              />
            ))}
          </View>
        </View>

        {/* 3. Budget vibe */}
        <View style={styles.section}>
          <Text style={styles.questionLabel} maxFontSizeMultiplier={1.2}>
            3. Budget vibe
          </Text>
          <View style={styles.chipsRow}>
            {BUDGET_VIBE_OPTIONS.map((option: BudgetVibeOption) => (
              <SelectablePillChip
                key={option}
                label={option}
                selected={draft.budgetVibe === option}
                onPress={() => onUpdate({ budgetVibe: option })}
                style={styles.flexChip}
              />
            ))}
          </View>
        </View>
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
  sectionsStack: {
    marginTop: 22,
    gap: 18,
  },
  section: {
    width: '100%',
  },
  questionLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 10,
  },
  threeColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  threeColItem: {
    width: '31.2%',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  flexChip: {
    flexGrow: 1,
    minWidth: '22%',
  },
});
