import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  CHAT_PREFERENCE_OPTIONS,
  HUMOR_OPTIONS,
  REPLY_SPEED_OPTIONS,
  type LetsChatAboutDraft,
} from '../../schemas/mediaPromptsSchema';
import { colors, fonts } from '../../theme/tokens';
import { SelectablePillChip } from '../aboutMe/SelectablePillChip';

interface LetsChatStepStyleProps {
  draft: LetsChatAboutDraft;
  onUpdate: (patch: Partial<LetsChatAboutDraft>) => void;
}

interface StyleSectionProps<T extends string> {
  title: string;
  options: readonly T[];
  value: T | undefined;
  onSelect: (value: T) => void;
}

function StyleSection<T extends string>({
  title,
  options,
  value,
  onSelect,
}: StyleSectionProps<T>) {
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

export function LetsChatStepStyle({
  draft,
  onUpdate,
}: LetsChatStepStyleProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading} maxFontSizeMultiplier={1.2}>
        Your chat style
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
        Help matches know how to talk to you.
      </Text>

      <View style={styles.sectionsStack}>
        <StyleSection
          title="1. How do you like to chat?"
          options={CHAT_PREFERENCE_OPTIONS}
          value={draft.chatPreference}
          onSelect={(chatPreference) => onUpdate({ chatPreference })}
        />

        <StyleSection
          title="2. How fast do you reply?"
          options={REPLY_SPEED_OPTIONS}
          value={draft.replySpeed}
          onSelect={(replySpeed) => onUpdate({ replySpeed })}
        />

        <StyleSection
          title="3. Your humor"
          options={HUMOR_OPTIONS}
          value={draft.humor}
          onSelect={(humor) => onUpdate({ humor })}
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
    fontSize: 26,
    lineHeight: 32,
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
    marginBottom: 9,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipItem: {
    minWidth: '22%',
    flexGrow: 1,
  },
});
