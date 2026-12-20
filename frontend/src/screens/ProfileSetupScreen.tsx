import { zodResolver } from '@hookform/resolvers/zod';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeInUp,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { DateOfBirthField } from '../components/DateOfBirthField';
import { PillSelectorGroup } from '../components/PillSelectorGroup';
import { PillTextInput } from '../components/PillTextInput';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { ProfileBackground } from '../components/ProfileBackground';
import { UserOutlineIcon } from '../components/ProfileFieldIcons';
import {
  GENDER_OPTIONS,
  INTERESTED_IN_OPTIONS,
  profileSetupSchema,
  toCompletedProfileData,
  type CompletedProfileData,
  type GenderOption,
  type InterestedInOption,
  type ProfileSetupFormOutput,
  type ProfileSetupFormValues,
} from '../schemas/profileSetupSchema';
import { colors, fonts } from '../theme/tokens';

export interface ProfileSetupScreenProps {
  initialName?: string;
  initialProfile?: {
    name?: string;
    dateOfBirth?: string;
    gender?: GenderOption;
    showGenderOnProfile?: boolean;
    interestedIn?: InterestedInOption;
  };
  onBack?: () => void;
  onComplete: (profile: CompletedProfileData) => Promise<void> | void;
}

function parseIsoDate(raw?: string): Date | undefined {
  if (!raw) return undefined;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function ProfileSetupScreen({
  initialName,
  initialProfile,
  onBack,
  onComplete,
}: ProfileSetupScreenProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { saveDraft, getDraft, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    control,
    handleSubmit,
    reset,
    trigger,
    formState: { errors },
  } = useForm<ProfileSetupFormValues, unknown, ProfileSetupFormOutput>({
    resolver: zodResolver(profileSetupSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: {
      name: initialProfile?.name ?? initialName ?? '',
      dateOfBirth: parseIsoDate(initialProfile?.dateOfBirth),
      gender: initialProfile?.gender,
      interestedIn: initialProfile?.interestedIn,
    },
  });

  React.useEffect(() => {
    let active = true;
    void getDraft('profileSetup').then((rawDraft) => {
      if (!active || !rawDraft || typeof rawDraft !== 'object') return;
      const draft = rawDraft as Record<string, unknown>;
      const draftName = typeof draft.name === 'string' ? draft.name : undefined;
      const draftDob =
        typeof draft.dateOfBirth === 'string'
          ? parseIsoDate(draft.dateOfBirth)
          : undefined;
      const draftGender =
        typeof draft.gender === 'string' &&
        (GENDER_OPTIONS as readonly string[]).includes(draft.gender)
          ? (draft.gender as GenderOption)
          : undefined;
      const draftInterestedIn =
        typeof draft.interestedIn === 'string' &&
        (INTERESTED_IN_OPTIONS as readonly string[]).includes(draft.interestedIn)
          ? (draft.interestedIn as InterestedInOption)
          : undefined;

      if (draftName || draftDob || draftGender || draftInterestedIn) {
        reset({
          name: initialProfile?.name ?? draftName ?? initialName ?? '',
          dateOfBirth: parseIsoDate(initialProfile?.dateOfBirth) ?? draftDob,
          gender: initialProfile?.gender ?? draftGender,
          interestedIn: initialProfile?.interestedIn ?? draftInterestedIn,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [getDraft, initialName, initialProfile, reset]);

  const watchedValues = useWatch({ control });
  const isFormReady = profileSetupSchema.safeParse(watchedValues).success;

  // Save draft on form changes
  React.useEffect(() => {
    const draftData = {
      name: watchedValues.name,
      dateOfBirth: watchedValues.dateOfBirth?.toISOString?.() ?? watchedValues.dateOfBirth,
      gender: watchedValues.gender,
      interestedIn: watchedValues.interestedIn,
    };
    void saveDraft('profileSetup', draftData);
  }, [watchedValues, saveDraft]);

  const isCompactHeight = height < 700;
  const isWideScreen = width >= 600;
  const horizontalPadding = isWideScreen
    ? Math.max(36, Math.round((width - 420) / 2))
    : 24;

  const handleValidSubmit = async (data: ProfileSetupFormOutput) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    Keyboard.dismiss();

    try {
      await onComplete(toCompletedProfileData(data));
      // Clear draft on successful completion
      await saveDraft('profileSetup', {});
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to save your profile. Please try again.';
      setSubmitError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <ProfileBackground />

      <View
        style={[
          styles.topNavRow,
          { paddingTop: insets.top + 10, paddingHorizontal: horizontalPadding },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => {
            if (onBack) {
              onBack();
            } else {
              void logout();
            }
          }}
          disabled={isSubmitting || isLoggingOut}
          style={styles.topNavButton}
        >
          <Text style={styles.topNavText}>Back</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Log out"
          onPress={async () => {
            if (isLoggingOut) return;
            setIsLoggingOut(true);
            try {
              await logout();
            } finally {
              setIsLoggingOut(false);
            }
          }}
          disabled={isSubmitting || isLoggingOut}
          style={styles.topNavButton}
        >
          <Text style={styles.topNavText}>{isLoggingOut ? 'Logging out...' : 'Log out'}</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: isCompactHeight ? 18 : 28,
              paddingBottom: Math.max(insets.bottom, 16) + 24,
              paddingHorizontal: horizontalPadding,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {/* Centered Header */}
          <Animated.View
            entering={
              reducedMotion
                ? undefined
                : FadeInDown.duration(380).easing(Easing.out(Easing.cubic))
            }
            style={styles.header}
          >
            <Text
              style={[
                styles.title,
                isCompactHeight && styles.titleCompact,
              ]}
              maxFontSizeMultiplier={1.2}
            >
              {'Tell us a little\nmore about you'}
            </Text>
            <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
              Just a few details to complete your profile
            </Text>
          </Animated.View>

          {/* Form Fields */}
          <View
            style={[
              styles.formStack,
              { gap: isCompactHeight ? 14 : 18 },
            ]}
          >
            <Animated.View
              entering={
                reducedMotion
                  ? undefined
                  : FadeInUp.delay(90).duration(340).easing(Easing.out(Easing.cubic))
              }
            >
              <Controller
                control={control}
                name="name"
                render={({ field: { onChange, onBlur, value } }) => (
                  <PillTextInput
                    label="Name"
                    placeholder="Enter your name"
                    icon={<UserOutlineIcon size={20} color={colors.iconPrimary} />}
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    autoCapitalize="words"
                    autoCorrect={false}
                    autoComplete="name"
                    textContentType="name"
                    maxLength={50}
                    returnKeyType="done"
                    errorMessage={errors.name?.message}
                  />
                )}
              />
            </Animated.View>

            <Animated.View
              entering={
                reducedMotion
                  ? undefined
                  : FadeInUp.delay(145).duration(340).easing(Easing.out(Easing.cubic))
              }
            >
              <Controller
                control={control}
                name="dateOfBirth"
                render={({ field: { onChange, onBlur, value } }) => (
                  <DateOfBirthField
                    label="Date of Birth"
                    placeholder="Select date of birth"
                    value={value}
                    onChange={(date) => {
                      onChange(date);
                      void trigger('dateOfBirth');
                    }}
                    onBlur={onBlur}
                    errorMessage={errors.dateOfBirth?.message}
                  />
                )}
              />
            </Animated.View>

            <Animated.View
              entering={
                reducedMotion
                  ? undefined
                  : FadeInUp.delay(200).duration(340).easing(Easing.out(Easing.cubic))
              }
            >
              <Controller
                control={control}
                name="gender"
                render={({ field: { onChange, value } }) => (
                  <PillSelectorGroup
                    label="Gender"
                    options={GENDER_OPTIONS}
                    value={value}
                    onChange={onChange}
                    chipVariant="soft"
                    errorMessage={errors.gender?.message}
                  />
                )}
              />
            </Animated.View>

            <Animated.View
              entering={
                reducedMotion
                  ? undefined
                  : FadeInUp.delay(255).duration(340).easing(Easing.out(Easing.cubic))
              }
            >
              <Controller
                control={control}
                name="interestedIn"
                render={({ field: { onChange, value } }) => (
                  <PillSelectorGroup
                    label="Who you are interested in?"
                    options={INTERESTED_IN_OPTIONS}
                    value={value}
                    onChange={onChange}
                    chipVariant="soft"
                    errorMessage={errors.interestedIn?.message}
                  />
                )}
              />
            </Animated.View>
          </View>

          {/* Primary CTA */}
          <Animated.View
            entering={
              reducedMotion
                ? undefined
                : FadeInUp.delay(365).duration(360).easing(Easing.out(Easing.cubic))
            }
            style={styles.ctaContainer}
          >
            {submitError ? (
              <Text style={styles.submitErrorText} accessibilityRole="alert">
                {submitError}
              </Text>
            ) : null}

            <PrimaryGradientButton
              label="Continue"
              onPress={() => {
                void handleSubmit(handleValidSubmit)();
              }}
              isLoading={isSubmitting}
              isDisabledStyle={!isFormReady}
              disabled={!isFormReady || isSubmitting}
            />
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  topNavButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.85)',
  },
  topNavText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  header: {
    alignItems: 'center',
    marginBottom: 22,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 29,
    lineHeight: 35,
    letterSpacing: -0.6,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  titleCompact: {
    fontSize: 25,
    lineHeight: 31,
  },
  subtitle: {
    marginTop: 8,
    fontFamily: fonts.medium,
    fontSize: 14.5,
    lineHeight: 20,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  formStack: {
    width: '100%',
  },
  ctaContainer: {
    width: '100%',
    marginTop: 26,
  },
  submitErrorText: {
    marginBottom: 10,
    textAlign: 'center',
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.error,
  },
});
