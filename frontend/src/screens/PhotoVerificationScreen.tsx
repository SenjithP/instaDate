import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
  ZoomIn,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import {
  LiveCameraViewfinder,
  type LiveCameraHandle,
} from '../components/verification/LiveCameraViewfinder';
import {
  GestureBadgeIcon,
  VerifiedShieldCheckIcon,
} from '../components/verification/VerificationIcons';
import {
  authApi,
  type VerificationChallengeResponse,
  type VerificationGesture,
} from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

type VerificationPhase = 'loading' | 'live' | 'verifying' | 'success' | 'error';

const GESTURE_SHORT_LABEL: Record<VerificationGesture, string> = {
  VICTORY: 'Peace Sign',
  THUMB_UP: 'Thumbs Up',
  OPEN_PALM: 'Open Palm',
};

interface PhotoVerificationScreenProps {
  onRejected?: () => void;
  onVerifiedContinue: () => Promise<void> | void;
}

export function PhotoVerificationScreen({
  onVerifiedContinue,
  onRejected,
}: PhotoVerificationScreenProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const cameraRef = useRef<LiveCameraHandle | null>(null);
  const submittingRef = useRef(false);

  const [phase, setPhase] = useState<VerificationPhase>('loading');
  const [challenge, setChallenge] =
    useState<VerificationChallengeResponse | null>(null);
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [poseReady, setPoseReady] = useState(false);
  const [poseHint, setPoseHint] = useState('Center your face inside the oval');
  const [poseConfidence, setPoseConfidence] = useState(0);
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const [continuing, setContinuing] = useState(false);

  const isCompactHeight = height < 700;
  const isWideScreen = width >= 600;
  const horizontalPadding = isWideScreen
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const loadChallenge = useCallback(async () => {
    setPhase('loading');
    setErrorReason(null);
    setCapturedUri(null);
    setPoseReady(false);
    submittingRef.current = false;

    try {
      const next = await authApi.createVerificationChallenge();
      setChallenge(next);
      setPhase('live');
    } catch (err) {
      setErrorReason(
        err instanceof Error
          ? err.message
          : 'Unable to start verification challenge. Please try again.'
      );
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    let active = true;
    void authApi
      .createVerificationChallenge()
      .then((next) => {
        if (!active) return;
        setChallenge(next);
        setPhase('live');
      })
      .catch((err) => {
        if (!active) return;
        setErrorReason(
          err instanceof Error
            ? err.message
            : 'Unable to start verification challenge. Please try again.'
        );
        setPhase('error');
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePoseReadinessChange = useCallback(
    (state: { isReady: boolean; hint: string; confidence: number }) => {
      setPoseReady(state.isReady);
      setPoseHint(state.hint);
      setPoseConfidence(state.confidence);
    },
    []
  );

  const handleCaptureAndVerify = useCallback(async () => {
    if (submittingRef.current || !challenge || phase !== 'live') return;
    submittingRef.current = true;

    try {
      const shot = await cameraRef.current?.captureSelfie();
      if (!shot || !shot.base64) {
        submittingRef.current = false;
        setErrorReason('Could not capture photo from camera. Please try again.');
        setPhase('error');
        return;
      }

      setCapturedUri(shot.previewUri);
      setPhase('verifying');

      const result = await authApi.submitPhotoVerification({
        challengeId: challenge.challengeId,
        selfieImageBase64: shot.base64,
        clientGestureConfidence: shot.gestureConfidence || poseConfidence,
      });

      if (result.verified) {
        setPhase('success');
        return;
      }

      if (onRejected) return onRejected();
      setErrorReason(result.reason || "Couldn't match with your uploaded photos.");
      setPhase('error');
    } catch (err) {
      setErrorReason(
        err instanceof Error
          ? err.message
          : 'Verification failed. Please try again with a fresh pose.'
      );
      setPhase('error');
    } finally {
      submittingRef.current = false;
    }
  }, [challenge, phase, poseConfidence, onRejected]);

  const handleContinuePress = async () => {
    if (continuing) return;
    setContinuing(true);
    try {
      await onVerifiedContinue();
    } finally {
      setContinuing(false);
    }
  };

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <MediaPromptsBackground />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + (isCompactHeight ? 48 : 60),
            paddingBottom: Math.max(insets.bottom, 16) + 24,
            paddingHorizontal: horizontalPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View>
          {/* Header */}
          <Animated.View
            entering={
              reducedMotion
                ? undefined
                : FadeInDown.duration(360).easing(Easing.out(Easing.cubic))
            }
            style={styles.header}
          >
            <Text style={styles.title} maxFontSizeMultiplier={1.2}>
              Verify it&apos;s really you
            </Text>
            <Text style={styles.subtitle} maxFontSizeMultiplier={1.2}>
              Strike the pose below so we can match it with your photos. This
              photo stays private and won&apos;t appear on your profile.
            </Text>
          </Animated.View>

          {/* Pose Instruction Card */}
          {challenge && phase !== 'success' && (
            <Animated.View
              entering={
                reducedMotion
                  ? undefined
                  : FadeInUp.delay(100).duration(320).easing(Easing.out(Easing.cubic))
              }
              style={styles.poseCard}
            >
              <View style={styles.poseIconBadge}>
                <GestureBadgeIcon
                  gesture={challenge.gesture}
                  size={24}
                  color={colors.brandSecondary}
                />
              </View>
              <View style={styles.poseCopy}>
                <Text style={styles.poseTitle} maxFontSizeMultiplier={1.2}>
                  {GESTURE_SHORT_LABEL[challenge.gesture]}
                </Text>
                <Text style={styles.poseInstruction} maxFontSizeMultiplier={1.2}>
                  {challenge.instruction}
                </Text>
              </View>
            </Animated.View>
          )}

          {/* Main Stage */}
          {phase === 'loading' ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator size="large" color={colors.brandPrimary} />
              <Text style={styles.loadingText}>Preparing your pose check...</Text>
            </View>
          ) : phase === 'success' ? (
            <View style={styles.successStage}>
              <Animated.View
                entering={
                  reducedMotion
                    ? undefined
                    : ZoomIn.springify().damping(12).stiffness(180)
                }
                style={styles.verifiedBadgeOuter}
              >
                <LinearGradient
                  colors={['#8119C7', '#55109B', '#44167F']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.verifiedBadgeCircle}
                >
                  <VerifiedShieldCheckIcon size={46} color="#FFFFFF" />
                </LinearGradient>
              </Animated.View>
              <Text style={styles.successTitle} maxFontSizeMultiplier={1.2}>
                You&apos;re Photo Verified!
              </Text>
              <Text style={styles.successBody} maxFontSizeMultiplier={1.2}>
                Your live pose matched your profile photos. You now have a
                verified badge on PurpleFlag.
              </Text>
            </View>
          ) : (
            <>
              <LiveCameraViewfinder
                ref={cameraRef}
                mode={
                  phase === 'verifying'
                    ? 'verifying'
                    : phase === 'error'
                      ? 'error'
                      : 'live'
                }
                targetGesture={challenge?.gesture ?? null}
                capturedUri={capturedUri}
                onPoseReadinessChange={handlePoseReadinessChange}
                onAutoCapture={() => void handleCaptureAndVerify()}
              />

              {phase === 'live' && (
                <View
                  style={[
                    styles.hintPill,
                    poseReady && styles.hintPillReady,
                  ]}
                >
                  <Text
                    style={[
                      styles.hintText,
                      poseReady && styles.hintTextReady,
                    ]}
                    maxFontSizeMultiplier={1.2}
                  >
                    {poseHint}
                  </Text>
                </View>
              )}

              {phase === 'verifying' && (
                <View style={styles.statusCard}>
                  <ActivityIndicator size="small" color={colors.brandSecondary} />
                  <Text style={styles.statusText} maxFontSizeMultiplier={1.2}>
                    Comparing with your 4 photos...
                  </Text>
                </View>
              )}

              {phase === 'error' && errorReason && (
                <View style={styles.errorCard} accessibilityRole="alert">
                  <Text style={styles.errorTitle} maxFontSizeMultiplier={1.2}>
                    Verification didn&apos;t pass
                  </Text>
                  <Text style={styles.errorBody} maxFontSizeMultiplier={1.2}>
                    {errorReason}
                  </Text>
                </View>
              )}
            </>
          )}
        </View>

        {/* Bottom CTA */}
        <View style={styles.ctaContainer}>
          {phase === 'live' && (
            <PrimaryGradientButton
              label="Capture & Verify"
              onPress={() => void handleCaptureAndVerify()}
              isDisabledStyle={!poseReady}
              disabled={!poseReady}
            />
          )}

          {phase === 'verifying' && (
            <PrimaryGradientButton
              label="Verifying..."
              onPress={() => undefined}
              isLoading
              isDisabledStyle
              disabled
            />
          )}

          {phase === 'error' && (
            <PrimaryGradientButton
              label="Try Again"
              onPress={() => void loadChallenge()}
            />
          )}

          {phase === 'success' && (
            <PrimaryGradientButton
              label="Continue"
              onPress={() => void handleContinuePress()}
              isLoading={continuing}
            />
          )}
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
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
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    lineHeight: 33,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 8,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textPrimary,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  poseCard: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
      android: {
        elevation: 2,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
    }),
  },
  poseIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F3E7FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  poseCopy: {
    flex: 1,
  },
  poseTitle: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: colors.brandPrimary,
  },
  poseInstruction: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textPrimary,
  },
  loadingCard: {
    marginTop: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 12,
  },
  loadingText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  hintPill: {
    alignSelf: 'center',
    marginTop: 2,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
  },
  hintPillReady: {
    backgroundColor: 'rgba(220, 252, 231, 0.94)',
    borderColor: '#86EFAC',
  },
  hintText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  hintTextReady: {
    color: '#166534',
  },
  statusCard: {
    marginTop: 6,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
  },
  statusText: {
    fontFamily: fonts.semiBold,
    fontSize: 13.5,
    color: colors.brandPrimary,
  },
  errorCard: {
    marginTop: 8,
    backgroundColor: '#FFF1F5',
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: '#FECDD3',
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  errorTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: '#BE123C',
  },
  errorBody: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: '#9F1239',
    textAlign: 'center',
  },
  successStage: {
    marginTop: 32,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  verifiedBadgeOuter: {
    padding: 10,
    borderRadius: 64,
    backgroundColor: 'rgba(139, 92, 246, 0.16)',
  },
  verifiedBadgeCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  successTitle: {
    marginTop: 20,
    fontFamily: fonts.extraBold,
    fontSize: 25,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  successBody: {
    marginTop: 8,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  ctaContainer: {
    width: '100%',
    marginTop: 22,
  },
});
