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
import { PurpleToggleSwitch } from '../components/PurpleToggleSwitch';
import { SelectablePillChip } from '../components/aboutMe/SelectablePillChip';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { useAuth } from '../context/AuthContext';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

const GENDER_OPTIONS = ['Man', 'Women', 'Others'] as const;
const INTERESTED_IN_OPTIONS = ['Men', 'Women', 'Everyone'] as const;
const NAME_ALLOWED_REGEX = /^[\p{L}\s'-]+$/u;

export default function EditEssentialsRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, refreshProfile } = useAuth();

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [gender, setGender] = useState<string>(user?.gender ?? 'Man');
  const [showGenderOnProfile, setShowGenderOnProfile] = useState<boolean>(
    (user as { showGenderOnProfile?: boolean } | null)?.showGenderOnProfile ?? true
  );
  const [interestedIn, setInterestedIn] = useState<string>(
    user?.interestedIn ?? 'Everyone'
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const validate = (): string | null => {
    const trimmed = displayName.trim();
    if (!trimmed) return 'Name is required.';
    if (trimmed.length < 2) return 'Name must be at least 2 characters.';
    if (trimmed.length > 50) return 'Name must be 50 characters or fewer.';
    if (!NAME_ALLOWED_REGEX.test(trimmed)) {
      return 'Name can only contain letters, spaces, hyphens, and apostrophes.';
    }
    return null;
  };

  const handleSave = async () => {
    if (saving) return;
    const validationError = validate();
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await datingApi.editProfile({
        displayName: displayName.trim(),
        gender,
        showGenderOnProfile,
        interestedIn,
      });
      await refreshProfile();
      Alert.alert('Saved', 'Your profile essentials have been updated.');
      router.back();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save essentials.'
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
          testID="edit-essentials-back-btn"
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
          <Text style={styles.title} testID="edit-essentials-title">
            Edit Essentials
          </Text>

          <View style={styles.section}>
            <Text style={styles.label}>Display Name</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Your name"
              maxLength={50}
              style={styles.input}
              testID="edit-essentials-name-input"
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Gender</Text>
            <View style={styles.chipsWrap}>
              {GENDER_OPTIONS.map((opt) => (
                <SelectablePillChip
                  key={opt}
                  label={opt}
                  selected={gender === opt}
                  onPress={() => setGender(opt)}
                />
              ))}
            </View>
          </View>

          <View style={styles.toggleRow}>
            <Text style={styles.label}>Show gender on profile</Text>
            <PurpleToggleSwitch
              value={showGenderOnProfile}
              onValueChange={setShowGenderOnProfile}
              accessibilityLabel="Show gender on profile"
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.label}>Interested In</Text>
            <View style={styles.chipsWrap}>
              {INTERESTED_IN_OPTIONS.map((opt) => (
                <SelectablePillChip
                  key={opt}
                  label={opt}
                  selected={interestedIn === opt}
                  onPress={() => setInterestedIn(opt)}
                />
              ))}
            </View>
          </View>

          {errorMsg ? (
            <View style={styles.errorBox} testID="edit-essentials-error-box">
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.footer}>
          <PrimaryGradientButton
            label="Save Essentials"
            onPress={() => void handleSave()}
            isLoading={saving}
            testID="edit-essentials-save-btn"
          />
          <Pressable
            onPress={() => router.back()}
            style={styles.cancelBtn}
            testID="edit-essentials-cancel-btn"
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
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  form: { gap: 18 },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    color: colors.brandPrimary,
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
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 10,
  },
  errorText: { fontFamily: fonts.medium, fontSize: 13, color: '#991B1B' },
  footer: { gap: 8, marginTop: 24 },
  cancelBtn: { alignItems: 'center', paddingVertical: 8 },
  cancelText: { fontFamily: fonts.semiBold, fontSize: 14, color: colors.textSecondary },
});
