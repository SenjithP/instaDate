import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  MEETING_PLACE_OPTIONS,
  READY_WITHIN_OPTIONS,
  TRAVEL_DISTANCE_OPTIONS,
  WHO_PAYS_OPTIONS,
  type DateVibesDraft,
  type MeetingPlaceOption,
  type ReadyWithinOption,
  type TravelDistanceOption,
  type WhoPaysOption,
} from '../../schemas/mediaPromptsSchema';
import { colors, fonts } from '../../theme/tokens';
import { SelectablePillChip } from '../aboutMe/SelectablePillChip';

interface DateVibesStepLogisticsProps {
  draft: DateVibesDraft;
  onUpdate: (patch: Partial<DateVibesDraft>) => void;
}

interface LogisticsSectionProps<T extends string> {
  title: string;
  options: readonly T[];
  value: T | undefined;
  onSelect: (value: T) => void;
}

function LogisticsSection<T extends string>({
  title,
  options,
  value,
  onSelect,
}: LogisticsSectionProps<T>) {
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

export function DateVibesStepLogistics({
  draft,
  onUpdate,
}: DateVibesStepLogisticsProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading} maxFontSizeMultiplier={1.2}>
        Date style &amp; Logistics
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
        Makes planning an instant date easier.
      </Text>

      <View style={styles.sectionsStack}>
        <LogisticsSection<TravelDistanceOption>
          title="1. How far will you travel?"
          options={TRAVEL_DISTANCE_OPTIONS}
          value={draft.travelDistance}
          onSelect={(travelDistance) => onUpdate({ travelDistance })}
        />

        <LogisticsSection<WhoPaysOption>
          title="2. Who pays?"
          options={WHO_PAYS_OPTIONS}
          value={draft.whoPays}
          onSelect={(whoPays) => onUpdate({ whoPays })}
        />

        <LogisticsSection<MeetingPlaceOption>
          title="3. Where do you like to meet?"
          options={MEETING_PLACE_OPTIONS}
          value={draft.meetingPlace}
          onSelect={(meetingPlace) => onUpdate({ meetingPlace })}
        />

        <LogisticsSection<ReadyWithinOption>
          title="4. Ready for a date within"
          options={READY_WITHIN_OPTIONS}
          value={draft.readyWithin}
          onSelect={(readyWithin) => onUpdate({ readyWithin })}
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
    flexGrow: 1,
    minWidth: '22%',
  },
});
