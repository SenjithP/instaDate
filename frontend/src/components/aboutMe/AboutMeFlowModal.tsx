import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  aboutMeDetailsSchema,
  type AboutMeDetails,
  type AboutMeDraft,
} from '../../schemas/mediaPromptsSchema';
import { colors } from '../../theme/tokens';
import { MediaPromptsBackground } from '../MediaPromptsBackground';
import { PrimaryGradientButton } from '../PrimaryGradientButton';
import { BackArrowIcon } from './AboutMeIcons';
import { AboutMeStepDetails } from './AboutMeStepDetails';
import { AboutMeStepGoal } from './AboutMeStepGoal';
import { AboutMeStepLifestyle } from './AboutMeStepLifestyle';

interface AboutMeFlowModalProps {
  visible: boolean;
  initialValue?: AboutMeDetails | null;
  onComplete: (details: AboutMeDetails) => void;
  onClose: () => void;
}

type StepNumber = 1 | 2 | 3;

function toInitialDraft(initialValue?: AboutMeDetails | null): AboutMeDraft {
  return {
    ...(initialValue?.relationshipGoal
      ? { relationshipGoal: initialValue.relationshipGoal }
      : {}),
    ...(initialValue?.drinking ? { drinking: initialValue.drinking } : {}),
    ...(initialValue?.smoking ? { smoking: initialValue.smoking } : {}),
    ...(initialValue?.workout ? { workout: initialValue.workout } : {}),
    ...(initialValue?.pets ? { pets: initialValue.pets } : {}),
    ...(initialValue?.diet ? { diet: initialValue.diet } : {}),
    ...(initialValue?.personalityType
      ? { personalityType: initialValue.personalityType }
      : {}),
    occupation: initialValue?.occupation ?? '',
    livesIn: initialValue?.livesIn ?? '',
    languages: initialValue?.languages ? [...initialValue.languages] : [],
  };
}

export function AboutMeFlowModal({
  visible,
  initialValue,
  onComplete,
  onClose,
}: AboutMeFlowModalProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const [step, setStep] = useState<StepNumber>(1);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const [draft, setDraft] = useState<AboutMeDraft>(() =>
    toInitialDraft(initialValue)
  );

  const isWideScreen = width >= 600;
  const horizontalPadding = isWideScreen
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const updateDraft = (patch: Partial<AboutMeDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const isStep1Valid = Boolean(draft.relationshipGoal);
  const isStep2Valid = Boolean(
    draft.drinking && draft.smoking && draft.workout && draft.pets
  );
  const isStep3Valid = useMemo(
    () => aboutMeDetailsSchema.safeParse(draft).success,
    [draft]
  );

  const isCurrentStepValid =
    step === 1 ? isStep1Valid : step === 2 ? isStep2Valid : isStep3Valid;

  const handleBack = () => {
    if (step > 1) {
      setDirection('back');
      setStep((prev) => (prev - 1) as StepNumber);
      return;
    }
    onClose();
  };

  const handlePrimaryPress = () => {
    if (!isCurrentStepValid) return;

    if (step === 1) {
      setDirection('forward');
      setStep(2);
      return;
    }

    if (step === 2) {
      setDirection('forward');
      setStep(3);
      return;
    }

    const parsed = aboutMeDetailsSchema.safeParse(draft);
    if (!parsed.success) return;
    onComplete(parsed.data);
  };

  const enteringAnim = reducedMotion
    ? undefined
    : direction === 'forward'
      ? SlideInRight.duration(260).easing(Easing.out(Easing.cubic))
      : SlideInLeft.duration(260).easing(Easing.out(Easing.cubic));

  const exitingAnim = reducedMotion
    ? undefined
    : direction === 'forward'
      ? SlideOutLeft.duration(200).easing(Easing.in(Easing.cubic))
      : SlideOutRight.duration(200).easing(Easing.in(Easing.cubic));

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleBack}
    >
      <LinearGradient
        colors={colors.canvasGradient}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.root}
      >
        <MediaPromptsBackground topSparkleOffset={insets.top + 56} />

        {/* Top Navigation & 3-Segment Progress Bar */}
        <View
          style={[
            styles.topBar,
            {
              paddingTop: insets.top + 10,
              paddingHorizontal: horizontalPadding,
            },
          ]}
        >
          <Pressable
            onPress={handleBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={step > 1 ? 'Previous step' : 'Back to prompts'}
            style={styles.backButton}
          >
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>

          <View
            style={styles.progressRow}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 1, max: 3, now: step }}
          >
            {([1, 2, 3] as const).map((segment) => {
              const active = segment <= step;
              return (
                <View
                  key={segment}
                  style={[
                    styles.progressSegment,
                    active
                      ? styles.progressSegmentActive
                      : styles.progressSegmentInactive,
                  ]}
                />
              );
            })}
          </View>

          <View style={styles.backPlaceholder} />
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
                paddingHorizontal: horizontalPadding,
                paddingBottom: Math.max(insets.bottom, 20) + 22,
              },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Animated.View
              key={`about-me-step-${step}`}
              entering={
                enteringAnim ??
                (reducedMotion ? undefined : FadeIn.duration(180))
              }
              exiting={
                exitingAnim ??
                (reducedMotion ? undefined : FadeOut.duration(120))
              }
              style={styles.stepContent}
            >
              {step === 1 && (
                <AboutMeStepGoal
                  value={draft.relationshipGoal}
                  onChange={(relationshipGoal) =>
                    updateDraft({ relationshipGoal })
                  }
                />
              )}

              {step === 2 && (
                <AboutMeStepLifestyle
                  draft={draft}
                  onUpdate={updateDraft}
                />
              )}

              {step === 3 && (
                <AboutMeStepDetails draft={draft} onUpdate={updateDraft} />
              )}
            </Animated.View>

            <View style={styles.ctaContainer}>
              <PrimaryGradientButton
                label={step === 3 ? 'Continue' : 'Next'}
                onPress={handlePrimaryPress}
                isDisabledStyle={!isCurrentStepValid}
                disabled={!isCurrentStepValid}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    zIndex: 10,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceTranslucentChip,
    borderWidth: 1,
    borderColor: colors.borderInput,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backPlaceholder: {
    width: 36,
  },
  progressRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 22,
  },
  progressSegment: {
    flex: 1,
    height: 5,
    borderRadius: 999,
  },
  progressSegmentActive: {
    backgroundColor: colors.brandSecondary,
  },
  progressSegmentInactive: {
    backgroundColor: colors.progressInactive,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingTop: 42,
  },
  stepContent: {
    width: '100%',
  },
  ctaContainer: {
    width: '100%',
    marginTop: 26,
  },
});
