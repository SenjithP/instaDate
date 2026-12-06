import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import type { DateVibesDraft } from '../../schemas/mediaPromptsSchema';
import { colors, fonts } from '../../theme/tokens';
import { HeartOutlineIcon } from '../MediaPromptsIcons';
import { UserOutlineIcon } from '../ProfileFieldIcons';
import { MapPinOutlineIcon } from '../aboutMe/AboutMeIcons';

interface DateVibesStepFinishLineProps {
  draft: DateVibesDraft;
  onUpdate: (patch: Partial<DateVibesDraft>) => void;
}

interface FinishLineInputProps {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  minLength: number;
  maxLength: number;
  icon: React.ReactNode;
}

function FinishLineInput({
  label,
  placeholder,
  value,
  onChangeText,
  minLength,
  maxLength,
  icon,
}: FinishLineInputProps) {
  const [focused, setFocused] = useState(false);
  const trimmedLen = value.trim().length;
  const showTooShort = value.length > 0 && trimmedLen < minLength;

  return (
    <View style={styles.fieldGroup}>
      <View style={styles.labelRow}>
        <Text style={styles.questionLabel} maxFontSizeMultiplier={1.2}>
          {label}
        </Text>
        <Text style={styles.counterText}>
          {trimmedLen}/{maxLength}
        </Text>
      </View>

      <View
        style={[
          styles.inputCard,
          focused && styles.inputCardFocused,
          showTooShort && styles.inputCardError,
        ]}
      >
        <View style={styles.iconBadge}>{icon}</View>
        <TextInput
          value={value}
          onChangeText={(next) => onChangeText(next.slice(0, maxLength))}
          placeholder={placeholder}
          placeholderTextColor="#9A71C4"
          maxLength={maxLength}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.textInput}
          accessibilityLabel={label}
        />
      </View>

      {showTooShort && (
        <Text style={styles.errorText}>
          Please write at least {minLength} characters
        </Text>
      )}
    </View>
  );
}

export function DateVibesStepFinishLine({
  draft,
  onUpdate,
}: DateVibesStepFinishLineProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading} maxFontSizeMultiplier={1.2}>
        Finish the line
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
        A line that starts the conversation.
      </Text>

      <View style={styles.fieldsStack}>
        <FinishLineInput
          label="1. My perfect first date is..."
          placeholder="Finish the line"
          value={draft.perfectFirstDate}
          onChangeText={(perfectFirstDate) => onUpdate({ perfectFirstDate })}
          minLength={3}
          maxLength={150}
          icon={<HeartOutlineIcon size={20} color="#5B1F99" />}
        />

        <FinishLineInput
          label="2. My go-to date spot is..."
          placeholder="A place you love"
          value={draft.goToDateSpot}
          onChangeText={(goToDateSpot) => onUpdate({ goToDateSpot })}
          minLength={2}
          maxLength={120}
          icon={<MapPinOutlineIcon size={20} color="#5B1F99" />}
        />

        <FinishLineInput
          label="3. You'll win me over if..."
          placeholder="Tell us what works"
          value={draft.winMeOver}
          onChangeText={(winMeOver) => onUpdate({ winMeOver })}
          minLength={3}
          maxLength={150}
          icon={<UserOutlineIcon size={20} color="#5B1F99" />}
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
    fontSize: 25,
    lineHeight: 31,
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
  fieldsStack: {
    marginTop: 22,
    gap: 16,
  },
  fieldGroup: {
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  questionLabel: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: colors.brandPrimary,
  },
  counterText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#8E60C6',
  },
  inputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    paddingHorizontal: 12,
    paddingVertical: 8,
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.05,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
      android: {
        elevation: 1,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.05,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
    }),
  },
  inputCardFocused: {
    borderColor: '#7D09C7',
    borderWidth: 1.5,
  },
  inputCardError: {
    borderColor: '#D92D69',
    borderWidth: 1.4,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3E7FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  textInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14.5,
    color: colors.brandPrimary,
    paddingVertical: 2,
  },
  errorText: {
    marginTop: 4,
    marginLeft: 10,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#D92D69',
  },
});
