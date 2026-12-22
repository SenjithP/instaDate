import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { SelectablePillChip } from '../components/aboutMe/SelectablePillChip';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { useAuth } from '../context/AuthContext';
import {
  DRINKING_OPTIONS,
  PETS_OPTIONS,
  PRESET_LANGUAGE_OPTIONS,
  SMOKING_OPTIONS,
  WORKOUT_OPTIONS,
  type AboutMeDetails,
  type DrinkingOption,
  type PetsOption,
  type SmokingOption,
  type WorkoutOption,
} from '../schemas/mediaPromptsSchema';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

export default function PersonalDetailsRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, refreshProfile } = useAuth();
  const existing = user?.prompts?.about_me;

  const [occupation, setOccupation] = useState(existing?.occupation ?? '');
  const [livesIn, setLivesIn] = useState(existing?.livesIn ?? '');
  const [languages, setLanguages] = useState<string[]>(existing?.languages ?? []);
  const [drinking, setDrinking] = useState<DrinkingOption | undefined>(
    existing?.drinking
  );
  const [smoking, setSmoking] = useState<SmokingOption | undefined>(
    existing?.smoking
  );
  const [workout, setWorkout] = useState<WorkoutOption | undefined>(
    existing?.workout
  );
  const [pets, setPets] = useState<PetsOption | undefined>(existing?.pets);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const toggleLanguage = (lang: string) => {
    setLanguages((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang].slice(0, 5)
    );
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const latestAboutMe = user?.prompts?.about_me ?? {};
      const payload: AboutMeDetails = {
        ...latestAboutMe,
        occupation: occupation.trim(),
        livesIn: livesIn.trim(),
        languages,
        drinking,
        smoking,
        workout,
        pets,
      };
      await datingApi.editProfile({ about_me: payload });
      await refreshProfile();
      Alert.alert('Saved', 'Your personal details have been updated.');
      router.back();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save personal details.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + 10, paddingHorizontal: horizontalPadding },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          hitSlop={10}
          testID="personal-details-back-btn"
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 16) + 22,
          },
        ]}
      >
        <View style={styles.form}>
          <Text style={styles.title} testID="personal-details-title">
            Personal Details
          </Text>
          <Text style={styles.subtitle}>
            All fields are optional. Leave blank or tap a selected option to clear.
          </Text>

          <View style={styles.section}>
            <Text style={styles.label}>Occupation</Text>
            <TextInput
              value={occupation}
              onChangeText={setOccupation}
              placeholder="e.g. Designer (optional)"
              maxLength={80}
              style={styles.input}
              testID="personal-details-occupation-input"
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>City</Text>
            <TextInput
              value={livesIn}
              onChangeText={setLivesIn}
              placeholder="e.g. Bengaluru (optional)"
              maxLength={80}
              style={styles.input}
              testID="personal-details-city-input"
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Languages (up to 5)</Text>
            <View style={styles.chipsWrap}>
              {PRESET_LANGUAGE_OPTIONS.map((lang) => (
                <SelectablePillChip
                  key={lang}
                  label={lang}
                  selected={languages.includes(lang)}
                  onPress={() => toggleLanguage(lang)}
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Drinking</Text>
            <View style={styles.chipsWrap}>
              {DRINKING_OPTIONS.map((opt) => (
                <SelectablePillChip
                  key={opt}
                  label={opt}
                  selected={drinking === opt}
                  onPress={() => setDrinking((p) => (p === opt ? undefined : opt))}
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Smoking</Text>
            <View style={styles.chipsWrap}>
              {SMOKING_OPTIONS.map((opt) => (
                <SelectablePillChip
                  key={opt}
                  label={opt}
                  selected={smoking === opt}
                  onPress={() => setSmoking((p) => (p === opt ? undefined : opt))}
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Workout</Text>
            <View style={styles.chipsWrap}>
              {WORKOUT_OPTIONS.map((opt) => (
                <SelectablePillChip
                  key={opt}
                  label={opt}
                  selected={workout === opt}
                  onPress={() => setWorkout((p) => (p === opt ? undefined : opt))}
                />
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Pets</Text>
            <View style={styles.chipsWrap}>
              {PETS_OPTIONS.map((opt) => (
                <SelectablePillChip
                  key={opt}
                  label={opt}
                  selected={pets === opt}
                  onPress={() => setPets((p) => (p === opt ? undefined : opt))}
                />
              ))}
            </View>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox} testID="personal-details-error-box">
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.footer}>
          <PrimaryGradientButton
            label="Save Details"
            onPress={() => void handleSave()}
            isLoading={saving}
            testID="personal-details-save-btn"
          />
          <Pressable
            onPress={() => router.back()}
            style={styles.cancelBtn}
            testID="personal-details-cancel-btn"
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholder: { width: 36, height: 36 },
  content: { flexGrow: 1, justifyContent: 'space-between', paddingTop: 10 },
  form: { gap: 16 },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  section: { gap: 8 },
  label: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
  input: {
    borderRadius: 14,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textPrimary,
  },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 10,
  },
  errorText: { fontFamily: fonts.medium, fontSize: 13, color: '#991B1B' },
  footer: { gap: 8, marginTop: 20 },
  cancelBtn: { alignItems: 'center', paddingVertical: 8 },
  cancelText: { fontFamily: fonts.semiBold, fontSize: 14, color: colors.textSecondary },
});
