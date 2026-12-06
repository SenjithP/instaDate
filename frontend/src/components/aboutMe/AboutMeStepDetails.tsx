import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  PRESET_LANGUAGE_OPTIONS,
  type AboutMeDraft,
} from '../../schemas/mediaPromptsSchema';
import { colors, fonts, layout } from '../../theme/tokens';
import { PillTextInput } from '../PillTextInput';
import { BriefcaseOutlineIcon, MapPinOutlineIcon } from './AboutMeIcons';
import { SelectablePillChip } from './SelectablePillChip';

interface AboutMeStepDetailsProps {
  draft: AboutMeDraft;
  onUpdate: (patch: Partial<AboutMeDraft>) => void;
}

const MAX_LANGUAGES = 5;

export function AboutMeStepDetails({
  draft,
  onUpdate,
}: AboutMeStepDetailsProps) {
  const [languageQuery, setLanguageQuery] = useState('');

  const allLanguageTags = useMemo(() => {
    const merged = [...PRESET_LANGUAGE_OPTIONS, ...draft.languages];
    const seen = new Set<string>();
    const unique: string[] = [];
    for (const item of merged) {
      const key = item.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(item);
      }
    }
    const query = languageQuery.trim().toLowerCase();
    if (!query) return unique;
    return unique.filter((lang) => lang.toLowerCase().includes(query));
  }, [draft.languages, languageQuery]);

  const isSelected = (lang: string) =>
    draft.languages.some((l) => l.toLowerCase() === lang.toLowerCase());

  const toggleLanguage = (lang: string) => {
    const exists = isSelected(lang);
    if (exists) {
      onUpdate({
        languages: draft.languages.filter(
          (l) => l.toLowerCase() !== lang.toLowerCase()
        ),
      });
      return;
    }
    if (draft.languages.length >= MAX_LANGUAGES) {
      return;
    }
    onUpdate({ languages: [...draft.languages, lang] });
  };

  const trimmedQuery = languageQuery.trim();
  const canAddCustom =
    trimmedQuery.length >= 2 &&
    trimmedQuery.length <= 40 &&
    !allLanguageTags.some(
      (l) => l.toLowerCase() === trimmedQuery.toLowerCase()
    ) &&
    draft.languages.length < MAX_LANGUAGES;

  const handleAddCustomLanguage = () => {
    if (!canAddCustom) return;
    onUpdate({ languages: [...draft.languages, trimmedQuery] });
    setLanguageQuery('');
  };

  const occupationTrimmed = draft.occupation.trim();
  const livesInTrimmed = draft.livesIn.trim();

  return (
    <View style={styles.container}>
      <Text style={styles.heading} maxFontSizeMultiplier={1.2}>
        More personal details worth adding
      </Text>
      <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
        A little personality goes a long way
      </Text>

      <View style={styles.fieldsStack}>
        <PillTextInput
          label="1. Occupation"
          placeholder="What do you do?"
          icon={<BriefcaseOutlineIcon size={20} color={colors.iconPrimary} />}
          value={draft.occupation}
          onChangeText={(occupation) => onUpdate({ occupation })}
          maxLength={80}
          autoCapitalize="words"
          errorMessage={
            draft.occupation.length > 0 && occupationTrimmed.length < 2
              ? 'Occupation must be at least 2 characters'
              : undefined
          }
        />

        <PillTextInput
          label="2. Lives in"
          placeholder="City you are living in"
          icon={<MapPinOutlineIcon size={20} color={colors.iconPrimary} />}
          value={draft.livesIn}
          onChangeText={(livesIn) => onUpdate({ livesIn })}
          maxLength={80}
          autoCapitalize="words"
          errorMessage={
            draft.livesIn.length > 0 && livesInTrimmed.length < 2
              ? 'City must be at least 2 characters'
              : undefined
          }
        />

        <View style={styles.languagesSection}>
          <View style={styles.languagesHeader}>
            <Text style={styles.label} maxFontSizeMultiplier={1.2}>
              3. Languages I speak
            </Text>
            <Text style={styles.countText}>
              {draft.languages.length}/{MAX_LANGUAGES}
            </Text>
          </View>

          <View style={styles.searchRow}>
            <TextInput
              value={languageQuery}
              onChangeText={setLanguageQuery}
              placeholder="Search or add a language..."
              placeholderTextColor={colors.textPlaceholder}
              maxLength={40}
              style={styles.searchInput}
              returnKeyType="done"
              onSubmitEditing={handleAddCustomLanguage}
            />
            {canAddCustom && (
              <Pressable
                onPress={handleAddCustomLanguage}
                style={styles.addBtn}
                accessibilityRole="button"
                accessibilityLabel={`Add ${trimmedQuery}`}
              >
                <Text style={styles.addBtnText}>Add</Text>
              </Pressable>
            )}
          </View>

          <View style={styles.chipsWrap}>
            {allLanguageTags.map((lang) => {
              const selected = isSelected(lang);
              const limitReached =
                !selected && draft.languages.length >= MAX_LANGUAGES;
              return (
                <SelectablePillChip
                  key={lang}
                  label={lang}
                  selected={selected}
                  disabled={limitReached}
                  onPress={() => toggleLanguage(lang)}
                />
              );
            })}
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
  fieldsStack: {
    marginTop: 20,
    gap: 16,
  },
  languagesSection: {
    width: '100%',
  },
  languagesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  countText: {
    fontFamily: fonts.semiBold,
    fontSize: 12.5,
    color: colors.textCardSubtitle,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderRadius: layout.pillRadius,
    backgroundColor: colors.surfaceWhiteTranslucent,
    borderWidth: 1.2,
    borderColor: colors.borderInput,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.brandPrimary,
    paddingVertical: 0,
  },
  addBtn: {
    backgroundColor: colors.textSubtlePurple,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  addBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.white,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
