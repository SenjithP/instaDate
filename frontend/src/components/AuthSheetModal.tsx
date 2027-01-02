import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient as SvgLinearGradient, Path, Stop } from 'react-native-svg';
import {
  canUseFirebaseWebPopup,
  isNativeGooglePickerAvailable,
  signInWithFirebaseGooglePopup,
} from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/apiClient';
import { authStorage } from '../services/authStorage';
import { colors, fonts, layout } from '../theme/tokens';
import { router } from 'expo-router';
import { SparkleIcon } from './SparkleIcon';

export type AuthModalMethod = 'whatsapp' | 'google' | 'email' | 'phone' | null;

interface AuthSheetModalProps {
  method: AuthModalMethod;
  initialEmailMode?: 'otp' | 'password' | 'forgot';
  onClose: () => void;
  onPressHelp?: () => void;
}

function buildE164Phone(countryCode: string, localNumber: string): string {
  const cleanedLocal = localNumber.trim().replace(/[\s()-]+/g, '');
  if (cleanedLocal.startsWith('+')) {
    return cleanedLocal;
  }
  const ccDigits = countryCode.replace(/\D/g, '') || '91';
  const localDigits = cleanedLocal.replace(/^0+/, '').replace(/\D/g, '');
  return `+${ccDigits}${localDigits}`;
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function OtpDigitBox({
  char,
  isActive,
}: {
  char: string;
  isActive: boolean;
}) {
  const [popScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!char) return;
    popScale.setValue(0.94);
    Animated.timing(popScale, {
      toValue: 1,
      duration: 120,
      useNativeDriver: true,
    }).start();
  }, [char, popScale]);

  return (
    <Animated.View
      style={[
        styles.otpBox,
        isActive && styles.otpBoxActive,
        char ? styles.otpBoxFilled : null,
        { transform: [{ scale: popScale }] },
      ]}
    >
      {char ? (
        <Text style={styles.otpDigit}>{char}</Text>
      ) : isActive ? (
        <View style={styles.otpCursor} />
      ) : null}
    </Animated.View>
  );
}

function SixDigitOtpInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const digits = value.replace(/\D/g, '').slice(0, 6);

  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 200);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      style={styles.otpContainer}
    >
      <TextInput
        ref={inputRef}
        value={digits}
        onChangeText={(txt) => onChange(txt.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={6}
        caretHidden
        style={styles.hiddenOtpInput}
      />
      <View style={styles.otpBoxesRow} pointerEvents="none">
        {[0, 1, 2, 3, 4, 5].map((idx) => {
          const char = digits[idx] ?? '';
          const isActive = idx === Math.min(digits.length, 5);
          return <OtpDigitBox key={idx} char={char} isActive={isActive} />;
        })}
      </View>
    </Pressable>
  );
}

function GradientPillButton({
  label,
  onPress,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.pillWrapper,
        (disabled || loading) && styles.buttonDisabled,
        pressed && styles.buttonPressed,
        style,
      ]}
    >
      <LinearGradient
        colors={colors.badgeGradient}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.pillGradient}
      >
        {loading ? (
          <ActivityIndicator color={colors.white} />
        ) : (
          <Text style={styles.primaryButtonText}>{label}</Text>
        )}
      </LinearGradient>
    </Pressable>
  );
}

function GoogleBadgeIcon() {
  return (
    <View style={styles.googleBadgeOuter}>
      <View style={styles.googleBadgeInner}>
        <Svg width={28} height={28} viewBox="0 0 24 24">
          <Path
            d="M21.805 10.023H12.2v3.955h5.512c-.238 1.28-.965 2.364-2.056 3.09v2.567h3.326c1.946-1.792 3.068-4.432 3.068-7.556 0-.706-.063-1.386-.245-2.056Z"
            fill={colors.googleBlue}
          />
          <Path
            d="M12.2 22c2.778 0 5.107-.92 6.81-2.495l-3.326-2.567c-.922.618-2.1.984-3.484.984-2.678 0-4.946-1.808-5.755-4.24H3.007v2.648C4.702 19.696 8.175 22 12.2 22Z"
            fill={colors.googleGreen}
          />
          <Path
            d="M6.445 13.682A5.974 5.974 0 0 1 6.13 12c0-.583.105-1.15.315-1.682V7.67H3.007A9.992 9.992 0 0 0 2 12c0 1.613.386 3.14 1.007 4.33l3.438-2.648Z"
            fill={colors.googleYellow}
          />
          <Path
            d="M12.2 6.078c1.512 0 2.869.52 3.937 1.54l2.953-2.953C17.302 2.996 14.973 2 12.2 2 8.175 2 4.702 4.304 3.007 7.67l3.438 2.648c.809-2.432 3.077-4.24 5.755-4.24Z"
            fill={colors.googleRed}
          />
        </Svg>
      </View>
    </View>
  );
}

function StepTransition({ children }: { children: React.ReactNode }) {
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [anim]);

  return (
    <Animated.View
      style={{
        opacity: anim,
        transform: [
          {
            translateY: anim.interpolate({
              inputRange: [0, 1],
              outputRange: [10, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

function SheetBackgroundDecorations() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 390 300"
        preserveAspectRatio="none"
      >
        <Defs>
          <SvgLinearGradient id="sheetCloud" x1="0.5" y1="0" x2="0.5" y2="1">
            <Stop offset="0%" stopColor={colors.sheetBlobStart} stopOpacity="0.35" />
            <Stop offset="100%" stopColor={colors.sheetBlobEnd} stopOpacity="0.55" />
          </SvgLinearGradient>
        </Defs>
        <Circle cx="36" cy="296" r="64" fill="url(#sheetCloud)" />
        <Circle cx="358" cy="298" r="56" fill="url(#sheetCloud)" />
      </Svg>
      <View style={styles.sheetSparkleLeft}>
        <SparkleIcon size={16} color={colors.sparkleLavender} opacity={0.85} />
      </View>
      <View style={styles.sheetSparkleRight}>
        <SparkleIcon size={18} color={colors.sparkleLavender} opacity={0.85} />
      </View>
    </View>
  );
}

type GoogleOAuthState = 'idle' | 'loading' | 'success' | 'cancelled' | 'error';

interface GoogleOAuthSectionProps {
  onSuccess: () => void;
  onError: (err: unknown) => void;
  onRetry: () => void;
  canUsePopup: boolean;
  isNativeAvailable: boolean;
}

function GoogleOAuthSection({
  onSuccess,
  onError,
  onRetry,
  canUsePopup,
  isNativeAvailable,
}: GoogleOAuthSectionProps) {
  const { signInWithGoogle } = useAuth();
  const [state, setState] = useState<GoogleOAuthState>('idle');
  const [googleAlias, setGoogleAlias] = useState('meetnow');
  const [mockError, setMockError] = useState<string | null>(null);

  const isLoading = state === 'loading';
  const isSuccess = state === 'success';
  const isCancelled = state === 'cancelled';
  const isError = state === 'error';

  const handleFirebasePopup = async () => {
    setState('loading');
    setMockError(null);
    try {
      const firebaseIdToken = await signInWithFirebaseGooglePopup();
      await signInWithGoogle(firebaseIdToken);
      setState('success');
      // Brief success feedback before closing
      setTimeout(onSuccess, 600);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel') || msg.includes('popup-closed')) {
        setState('cancelled');
      } else {
        setState('error');
        onError(err);
      }
    }
  };

  const handleNativeGoogle = async () => {
    setState('loading');
    setMockError(null);
    try {
      const { signInWithNativeGoogleFirebase } = await import('../config/firebase');
      const firebaseIdToken = await signInWithNativeGoogleFirebase();
      await signInWithGoogle(firebaseIdToken);
      setState('success');
      setTimeout(onSuccess, 600);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel') || msg.includes('popup-closed') || msg.includes('sign in was cancelled')) {
        setState('cancelled');
      } else if (msg.includes('play services')) {
        setState('error');
        onError(err);
      } else {
        setState('error');
        onError(err);
      }
    }
  };

  const handleGoogleMock = async () => {
    setState('loading');
    setMockError(null);
    try {
      const slug =
        googleAlias
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '') || 'user';
      await signInWithGoogle(`mock-google-${slug}`);
      setState('success');
      setTimeout(onSuccess, 600);
    } catch (err) {
      setState('error');
      onError(err);
    }
  };

  const handleRetry = () => {
    setState('idle');
    onRetry();
  };

  const renderSuccessState = () => (
    <View style={styles.oauthSuccessContainer}>
      <Svg width={64} height={64} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="10" stroke={colors.success} strokeWidth={2.5} />
        <Path
          d="M8 12L11 15L16 9"
          stroke={colors.success}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
      <Text style={styles.oauthSuccessText}>Signed in with Google</Text>
      <Text style={styles.oauthSuccessSubtext}>Redirecting...</Text>
    </View>
  );

  const renderCancelledState = () => (
    <View style={styles.oauthCancelledContainer}>
      <Svg width={56} height={56} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="10" stroke={colors.warning} strokeWidth={2} />
        <Path
          d="M12 8V12M12 16H12.01"
          stroke={colors.warning}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </Svg>
      <Text style={styles.oauthCancelledText}>Sign in cancelled</Text>
      <Text style={styles.oauthCancelledSubtext}>
        You closed the Google account picker. Try again when ready.
      </Text>
      <GradientPillButton
        label="Try again"
        onPress={handleRetry}
        style={styles.oauthRetryButton}
      />
    </View>
  );

  const renderErrorState = () => (
    <View style={styles.oauthErrorContainer}>
      <Svg width={56} height={56} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="10" stroke={colors.errorAuth} strokeWidth={2} />
        <Path
          d="M12 8V12M12 16H12.01"
          stroke={colors.errorAuth}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </Svg>
      <Text style={styles.oauthErrorText}>Something went wrong</Text>
      <Text style={styles.oauthErrorSubtext}>
        Could not complete Google sign in. Please try again.
      </Text>
      <GradientPillButton
        label="Try again"
        onPress={handleRetry}
        style={styles.oauthRetryButton}
      />
    </View>
  );

  const renderIdleState = () => {
    if (canUsePopup) {
      return (
        <>
          <Text style={styles.googleSubtitle}>
            Sign in quickly and securely with your Google account via Firebase
          </Text>
          <View style={styles.googleInfoPill}>
            <Text style={styles.googleInfoText}>
              One-tap sign in • No password required
            </Text>
          </View>
          {mockError && <Text style={styles.errorText}>{mockError}</Text>}
          <GradientPillButton
            label="Continue with Google"
            onPress={handleFirebasePopup}
            loading={isLoading}
          />
        </>
      );
    }

    if (isNativeAvailable) {
      return (
        <>
          <Text style={styles.googleSubtitle}>
            Pick a Google account from your phone to create or access your PurpleFlag profile.
          </Text>
          <View style={styles.googleInfoPill}>
            <Text style={styles.googleInfoText}>
              One-tap sign in • No password required
            </Text>
          </View>
          {mockError && <Text style={styles.errorText}>{mockError}</Text>}
          <GradientPillButton
            label="Choose Google Account"
            onPress={handleNativeGoogle}
            loading={isLoading}
          />
        </>
      );
    }

    if (process.env.EXPO_PUBLIC_ISOLATED_E2E !== '1') {
      return (
        <View style={styles.oauthNotice}>
          <Text style={styles.oauthNoticeText}>
            Google OAuth is not available in this environment. Please choose another sign-in method.
          </Text>
        </View>
      );
    }
    // Isolated Playwright provider only.
    return (
      <>
        <Text style={styles.googleSubtitle}>
          Native phone Google picker requires an Expo Dev Build (Expo Go uses Firebase dev test sign-in below)
        </Text>
        <View style={styles.oauthNotice}>
          <Text style={styles.oauthNoticeText}>
            Google OAuth is not available in this environment. Use the test alias below for development sign-in.
          </Text>
        </View>

        <TextInput
          style={[styles.input, styles.fullWidthInput]}
          placeholder="Test user alias (e.g. alex)"
          placeholderTextColor={colors.textPlaceholderAuth}
          value={googleAlias}
          onChangeText={setGoogleAlias}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!isLoading}
        />

        {mockError && <Text style={styles.errorText}>{mockError}</Text>}

        <GradientPillButton
          label="Continue with Google"
          onPress={handleGoogleMock}
          loading={isLoading}
        />
      </>
    );
  };

  if (isSuccess) {
    return renderSuccessState();
  }

  if (isCancelled) {
    return renderCancelledState();
  }

  if (isError) {
    return renderErrorState();
  }

  return renderIdleState();
}

export function AuthSheetModal({
  method,
  initialEmailMode = 'password',
  onClose,
  onPressHelp,
}: AuthSheetModalProps) {
  const insets = useSafeAreaInsets();
  const [translateY] = useState(() => new Animated.Value(0));

  const {
    registerWithEmail,
    loginWithEmail,
    requestEmailOtp,
    verifyEmailOtp,
    requestPasswordReset,
    requestWhatsAppOtp,
    verifyWhatsAppOtp,
    requestPhoneOtp,
    verifyPhoneOtp,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailAuthMode, setEmailAuthMode] = useState<'otp' | 'password' | 'forgot'>(initialEmailMode);
  const [isRegister, setIsRegister] = useState(false);
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');

  // Unified phone + channel selector state (SMS vs WhatsApp)
  const [phoneChannel, setPhoneChannel] = useState<'SMS' | 'WHATSAPP'>(
    method === 'whatsapp' ? 'WHATSAPP' : 'SMS'
  );
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const [resendSeconds, setResendSeconds] = useState(0);
  const [mockHint, setMockHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [androidKeyboardHeight, setAndroidKeyboardHeight] = useState(0);

  // Forgot password state (secure link flow — no 6-digit reset OTP)
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLinkSent, setForgotLinkSent] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      setAndroidKeyboardHeight(event.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setAndroidKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (method !== null) {
      translateY.setValue(0);
    }
  }, [method, translateY]);

  // Restore eligible phone input draft when returning from OTP via Back or Change phone number (A-01)
  useEffect(() => {
    if (method !== 'phone' && method !== 'whatsapp') return;
    let active = true;
    void authStorage.getPhoneAuthDraft().then((draft) => {
      if (!active || !draft) return;
      if (draft.channel === (method === 'whatsapp' ? 'WHATSAPP' : 'SMS')) {
        setCountryCode((prev) => (prev ? draft.countryCode : prev));
        setPhoneNumber((prev) => (prev ? prev : draft.phoneNumber));
      }
    });
    return () => {
      active = false;
    };
  }, [method]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) =>
          gestureState.dy > 6 && Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.2,
        onPanResponderMove: (_, gestureState) => {
          if (gestureState.dy > 0) {
            translateY.setValue(gestureState.dy);
          }
        },
        onPanResponderRelease: (_, gestureState) => {
          if (gestureState.dy > 70 || gestureState.vy > 0.65) {
            Animated.timing(translateY, {
              toValue: 360,
              duration: 180,
              useNativeDriver: true,
            }).start(() => {
              onClose();
            });
          } else {
            Animated.timing(translateY, {
              toValue: 0,
              duration: 140,
              useNativeDriver: true,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.timing(translateY, {
            toValue: 0,
            duration: 140,
            useNativeDriver: true,
          }).start();
        },
      }),
    [onClose, translateY]
  );

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = setTimeout(() => {
      setResendSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  const formatUserFacingError = (err: unknown): string => {
    if (err instanceof ApiError) {
      switch (err.code) {
        case 'INVALID_OTP':
          return 'The OTP you entered is not matching. Please check and try again.';
        case 'OTP_EXPIRED_OR_MISSING':
          return 'This OTP has expired. Please request a new code.';
        case 'OTP_MAX_ATTEMPTS':
          return 'Too many wrong attempts. Please request a new OTP.';
        case 'EMAIL_DELIVERY_FAILED':
        case 'EMAIL_NOT_CONFIGURED':
          return 'Unable to send OTP to this email right now. Please try again.';
        case 'WHATSAPP_DELIVERY_FAILED':
        case 'WHATSAPP_NOT_CONFIGURED':
          return 'Unable to send WhatsApp OTP right now. Please try again or use Email.';
        case 'RATE_LIMIT_EXCEEDED':
          return 'Too many requests. Please wait a moment and try again.';
        case 'NETWORK_ERROR':
          return 'No internet connection or server unreachable. Please try again.';
        case 'TIMEOUT':
          return 'Request timed out. Please try again.';
        case 'INVALID_RESPONSE':
        case 'INTERNAL_ERROR':
        case 'SERVICE_UNAVAILABLE':
          return 'Something went wrong on our side. Please try again in a moment.';
        case 'VALIDATION_ERROR':
          if (err.message && err.message !== 'Validation failed') {
            return err.message;
          }
          return 'Please check the details you entered and try again.';
        default:
          return err.message || 'Something went wrong. Please try again.';
      }
    }

    if (err instanceof Error) {
      const msg = err.message.toLowerCase();
      if (msg.includes('cancel') || msg.includes('popup-closed')) {
        return 'Google sign-in was cancelled.';
      }
      if (msg.includes('play services')) {
        return 'Google Play Services is required to sign in with Google.';
      }
      if (msg.includes('network')) {
        return 'Network error. Please check your internet connection.';
      }
      return 'Something went wrong. Please try again.';
    }

    return 'Something went wrong. Please try again.';
  };

  const handleError = (err: unknown) => {
    setErrorMsg(formatUserFacingError(err));
  };

  const handleRequestEmailOtp = async () => {
    setErrorMsg(null);
    setMockHint(null);
    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail) {
      setErrorMsg('Please enter your email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestEmailOtp(cleanedEmail);
      setEmailOtpSent(true);
      setResendSeconds(30);
      if (process.env.EXPO_PUBLIC_ISOLATED_E2E === '1' && res.mockMode) {
        setMockHint('Dev mock mode active — use OTP code 123456');
      }
    } catch (err) {
      handleError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmailOtp = async () => {
    setErrorMsg(null);
    const cleanedOtp = emailOtpCode.replace(/\D/g, '');
    if (cleanedOtp.length !== 6) {
      setErrorMsg('Please enter the 6-digit verification code.');
      return;
    }

    setSubmitting(true);
    try {
      await verifyEmailOtp(email.trim().toLowerCase(), cleanedOtp);
      onClose();
    } catch (err) {
      handleError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestPasswordReset = async () => {
    setErrorMsg(null);
    setForgotMessage(null);
    setMockHint(null);
    const cleanedEmail = forgotEmail.trim().toLowerCase();
    if (!cleanedEmail) {
      setErrorMsg('Please enter your email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestPasswordReset(cleanedEmail);
      setForgotLinkSent(true);
      setForgotMessage(
        res.message ||
          'If an account matches that email, a password reset link has been sent.'
      );
      setResendSeconds(30);
    } catch (err) {
      handleError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailPasswordSubmit = async () => {
    setErrorMsg(null);
    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail) {
      setErrorMsg('Please enter your email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }
    if (isRegister && password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await registerWithEmail({
          email: cleanedEmail,
          password,
          ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
        });
      } else {
        await loginWithEmail({
          email: cleanedEmail,
          password,
        });
      }
      onClose();
    } catch (err) {
      handleError(err);
      // Clear password field on failed authentication for security
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  const fullE164Phone = buildE164Phone(countryCode, phoneNumber);

  const handleRequestUnifiedPhoneOtp = async () => {
    setErrorMsg(null);
    setMockHint(null);
    const isValidIndian = !fullE164Phone.startsWith('+91') || /^\+91[6-9]\d{9}$/.test(fullE164Phone);
    if (!/^\+[1-9]\d{8,14}$/.test(fullE164Phone) || !isValidIndian) {
      setErrorMsg('Please enter a valid phone number.');
      return;
    }

    setSubmitting(true);
    try {
      const res =
        phoneChannel === 'WHATSAPP'
          ? await requestWhatsAppOtp(fullE164Phone)
          : await requestPhoneOtp(fullE164Phone);

      // Navigate to code verification screen with challenge details stored via platform-safe storage
      // (avoid exposing sensitive contact information in navigation URLs)
      if (res.challengeId) {
        await Promise.all([
          authStorage.savePendingOtpChallenge({
            challengeId: res.challengeId,
            contact: fullE164Phone,
            channel: phoneChannel,
          }),
          authStorage.savePhoneAuthDraft({
            countryCode,
            phoneNumber,
            channel: phoneChannel,
          }),
        ]);
        onClose();
        router.push(
          `/code-verification?challengeId=${encodeURIComponent(res.challengeId)}&channel=${encodeURIComponent(phoneChannel)}` as never
        );
      } else {
        // Fallback to inline OTP verification if no challengeId
        setOtpSent(true);
        setResendSeconds(30);
        if (process.env.EXPO_PUBLIC_ISOLATED_E2E === '1' && res.mockMode) {
          setMockHint('Dev mock mode active — use OTP code 123456');
        }
      }
    } catch (err) {
      handleError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyUnifiedPhoneOtp = async () => {
    setErrorMsg(null);
    const cleanedOtp = otpCode.replace(/\D/g, '');
    if (cleanedOtp.length !== 6) {
      setErrorMsg('Please enter the 6-digit verification code.');
      return;
    }

    setSubmitting(true);
    try {
      if (phoneChannel === 'WHATSAPP') {
        await verifyWhatsAppOtp(fullE164Phone, cleanedOtp);
      } else {
        await verifyPhoneOtp(fullE164Phone, cleanedOtp);
      }
      onClose();
    } catch (err) {
      handleError(err);
    } finally {
      setSubmitting(false);
    }
  };

  // State-aware Back / hardware Back handler (FINAL-04)
  const handleBack = () => {
    if ((method === 'phone' || method === 'whatsapp') && otpSent) {
      // Return from 1.004 OTP verification to editable contact entry preserving phone & channel
      setOtpSent(false);
      setOtpCode('');
      setMockHint(null);
      setErrorMsg(null);
      return;
    }
    if (method === 'email' && emailAuthMode === 'otp' && emailOtpSent) {
      setEmailOtpSent(false);
      setEmailOtpCode('');
      setMockHint(null);
      setErrorMsg(null);
      return;
    }
    if (method === 'email' && emailAuthMode === 'forgot') {
      setEmailAuthMode('password');
      setForgotLinkSent(false);
      setForgotMessage(null);
      setPassword('');
      setErrorMsg(null);
      return;
    }
    // Clear sensitive inputs before dismissing
    setPassword('');
    setOtpCode('');
    setEmailOtpCode('');
    setErrorMsg(null);
    onClose();
  };

  return (
    <Modal
      visible={method !== null}
      transparent
      animationType="slide"
      onRequestClose={handleBack}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.backdrop,
          Platform.OS === 'android' && androidKeyboardHeight > 0
            ? { paddingBottom: androidKeyboardHeight + insets.bottom }
            : null,
        ]}
      >
        <Pressable style={styles.dismissArea} onPress={onClose} />

        <Animated.View
          {...panResponder.panHandlers}
          style={{ transform: [{ translateY }] }}
        >
          <LinearGradient
            colors={colors.surfaceSheetGradient}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={[
              styles.sheet,
              {
                paddingBottom:
                  androidKeyboardHeight > 0
                    ? 24
                    : Math.max(insets.bottom, 16) + 22,
              },
            ]}
          >
            <SheetBackgroundDecorations />

            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >

          <View style={styles.headerRow}>
            <Pressable
              onPress={handleBack}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={styles.closeButton}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M19 12H5M12 19l-7-7 7-7"
                  stroke={colors.sparkleDeep}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </Pressable>
            <View style={styles.handle} />
            <Pressable
              onPress={onClose}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={styles.closeButton}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M6 6L18 18M18 6L6 18"
                  stroke={colors.sparkleDeep}
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </Svg>
            </Pressable>
          </View>

          {method === 'email' && (
            <StepTransition
              key={
                emailAuthMode === 'otp'
                  ? emailOtpSent
                    ? 'email-otp'
                    : 'email-input'
                  : emailAuthMode === 'forgot'
                  ? forgotLinkSent
                    ? 'forgot-link-sent'
                    : 'forgot-email'
                  : isRegister
                  ? 'email-reg'
                  : 'email-login'
              }
            >
              {emailAuthMode === 'forgot' ? (
                // Forgot Password Flow (secure reset link — no 6-digit recovery OTP)
                <>
                  <Text style={styles.title}>
                    {forgotLinkSent ? 'Check your email' : 'Forgot Password?'}
                  </Text>
                  <Text style={styles.subtitle}>
                    {forgotLinkSent
                      ? forgotMessage ||
                        'If an account matches that email, a password reset link has been sent.'
                      : "Enter your email address and we'll send you a secure reset link."}
                  </Text>

                  {!forgotLinkSent ? (
                    <TextInput
                      style={styles.input}
                      placeholder="you@example.com"
                      placeholderTextColor={colors.textPlaceholderAuth}
                      value={forgotEmail}
                      onChangeText={setForgotEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  ) : null}

                  {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

                  {!forgotLinkSent ? (
                    <GradientPillButton
                      label="Send link"
                      onPress={() => void handleRequestPasswordReset()}
                      loading={submitting}
                    />
                  ) : (
                    <View style={styles.footerActions}>
                      {resendSeconds > 0 ? (
                        <Text style={styles.resendText}>
                          {'Resend link in '}
                          <Text style={styles.resendBold}>
                            {formatTimer(resendSeconds)}
                          </Text>
                        </Text>
                      ) : (
                        <Pressable
                          onPress={() => void handleRequestPasswordReset()}
                          disabled={submitting}
                        >
                          <Text style={[styles.resendText, styles.resendLink]}>Resend link</Text>
                        </Pressable>
                      )}

                      <Pressable
                        onPress={() => {
                          setForgotLinkSent(false);
                          setForgotMessage(null);
                          setErrorMsg(null);
                        }}
                        style={styles.changeLink}
                      >
                        <Text style={styles.changeLinkText}>Change email</Text>
                      </Pressable>
                    </View>
                  )}

                  <View style={styles.footerActions}>
                    <Pressable
                      onPress={() => {
                        setEmailAuthMode('password');
                        setForgotLinkSent(false);
                        setForgotMessage(null);
                        setPassword('');
                        setErrorMsg(null);
                      }}
                      style={styles.changeLink}
                    >
                      <Text style={styles.changeLinkText}>Back to Sign In</Text>
                    </Pressable>
                    {onPressHelp ? (
                      <Pressable onPress={onPressHelp} style={styles.changeLink}>
                        <Text style={styles.changeLinkText}>Help</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </>
              ) : (
                // Regular Email Flow (OTP / Password)
                <>
                  <Text style={styles.title}>
                    {emailAuthMode === 'otp'
                      ? emailOtpSent
                        ? 'Enter verification code'
                        : 'Continue with Email'
                      : isRegister
                      ? 'Create Email Account'
                      : 'Email Sign In'}
                  </Text>
                  <Text style={styles.subtitle}>
                    {emailAuthMode === 'otp'
                      ? emailOtpSent
                        ? `We've sent a 6-digit OTP to ${email.trim().toLowerCase()}`
                        : 'Enter your email address to receive a 6-digit OTP'
                      : isRegister
                      ? 'Enter your details to create a password-protected account'
                      : 'Enter your email and password to sign in'}
                  </Text>

                  {emailAuthMode === 'otp' ? (
                    !emailOtpSent ? (
                      <TextInput
                        style={styles.input}
                        placeholder="you@example.com"
                        placeholderTextColor={colors.textPlaceholderAuth}
                        value={email}
                        onChangeText={setEmail}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                    ) : (
                      <SixDigitOtpInput value={emailOtpCode} onChange={setEmailOtpCode} />
                    )
                  ) : (
                    <View>
                      {isRegister && (
                        <TextInput
                          style={styles.input}
                          placeholder="Your Name (Optional)"
                          placeholderTextColor={colors.textPlaceholderAuth}
                          value={displayName}
                          onChangeText={setDisplayName}
                          autoCapitalize="words"
                        />
                      )}
                      <TextInput
                        style={styles.input}
                        placeholder="you@example.com"
                        placeholderTextColor={colors.textPlaceholderAuth}
                        value={email}
                        onChangeText={setEmail}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                      <TextInput
                        style={styles.input}
                        placeholder="Password (min 8 chars)"
                        placeholderTextColor={colors.textPlaceholderAuth}
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry
                      />
                    </View>
                  )}

                  {mockHint && <Text style={styles.hintText}>{mockHint}</Text>}
                  {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

                  <GradientPillButton
                    label={
                      emailAuthMode === 'otp'
                        ? emailOtpSent
                          ? 'Verify'
                          : 'Send OTP'
                        : isRegister
                        ? 'Create Account'
                        : 'Continue'
                    }
                    onPress={
                      emailAuthMode === 'otp'
                        ? emailOtpSent
                          ? handleVerifyEmailOtp
                          : handleRequestEmailOtp
                        : handleEmailPasswordSubmit
                    }
                    loading={submitting}
                  />

                  {emailAuthMode === 'otp' && emailOtpSent && (
                    <View style={styles.footerActions}>
                      {resendSeconds > 0 ? (
                        <Text style={styles.resendText}>
                          {'Resend OTP in '}
                          <Text style={styles.resendBold}>
                            {formatTimer(resendSeconds)}
                          </Text>
                        </Text>
                      ) : (
                        <Pressable
                          onPress={() => void handleRequestEmailOtp()}
                          disabled={submitting}
                        >
                          <Text style={[styles.resendText, styles.resendLink]}>Resend OTP</Text>
                        </Pressable>
                      )}

                      <Pressable
                        onPress={() => {
                          setEmailOtpSent(false);
                          setEmailOtpCode('');
                          setMockHint(null);
                          setErrorMsg(null);
                        }}
                        style={styles.changeLink}
                      >
                        <Text style={styles.changeLinkText}>Change email</Text>
                      </Pressable>
                    </View>
                  )}

                  {/* Mode Toggle Actions */}
                  <View style={styles.footerActions}>
                    {emailAuthMode === 'otp' ? (
                      <>
                        <Pressable
                          onPress={() => {
                            setEmailAuthMode('password');
                            setErrorMsg(null);
                          }}
                          style={styles.changeLink}
                        >
                          <Text style={styles.changeLinkText}>Use Password instead</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            setEmailAuthMode('forgot');
                            setErrorMsg(null);
                          }}
                          style={styles.changeLink}
                        >
                          <Text style={styles.changeLinkText}>Forgot Password?</Text>
                        </Pressable>
                      </>
                    ) : (
                      <>
                        {!isRegister && (
                          <Pressable
                            onPress={() => {
                              setForgotEmail(email);
                              setEmailAuthMode('forgot');
                              setForgotLinkSent(false);
                              setForgotMessage(null);
                              setPassword('');
                              setErrorMsg(null);
                            }}
                            style={styles.changeLink}
                          >
                            <Text style={styles.changeLinkText}>Forgot password?</Text>
                          </Pressable>
                        )}

                        <Pressable
                          onPress={() => {
                            setIsRegister(!isRegister);
                            setErrorMsg(null);
                          }}
                          style={styles.changeLink}
                        >
                          <Text style={styles.changeLinkText}>
                            {isRegister
                              ? 'Already have an account? Sign In'
                              : 'Need an account? Register'}
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            setEmailAuthMode('otp');
                            setErrorMsg(null);
                          }}
                          style={styles.changeLink}
                        >
                          <Text style={styles.changeLinkText}>Use OTP Code instead</Text>
                        </Pressable>
                        {onPressHelp ? (
                          <Pressable onPress={onPressHelp} style={styles.changeLink}>
                            <Text style={styles.changeLinkText}>Help</Text>
                          </Pressable>
                        ) : null}
                      </>
                    )}
                  </View>
                </>
              )}
            </StepTransition>
          )}

          {(method === 'phone' || method === 'whatsapp') && (
            <StepTransition key={otpSent ? 'phone-unified-otp' : `phone-unified-${phoneChannel}`}>
              <Text style={styles.title}>
                {otpSent ? 'Enter verification code' : 'Continue with Phone'}
              </Text>
              <Text style={styles.subtitle}>
                {otpSent
                  ? `We've sent a 6-digit code via ${phoneChannel === 'WHATSAPP' ? 'WhatsApp' : 'SMS'} to ${fullE164Phone}`
                  : 'Enter your country code, phone number, and choose how to receive your code'}
              </Text>

              {!otpSent ? (
                <>
                  <View style={styles.phoneRow}>
                    <TextInput
                      style={[styles.input, styles.countryInput]}
                      placeholder="+91"
                      placeholderTextColor={colors.textPlaceholderAuth}
                      value={countryCode}
                      onChangeText={setCountryCode}
                      keyboardType="phone-pad"
                      maxLength={5}
                    />
                    <TextInput
                      style={[styles.input, styles.phoneInput]}
                      placeholder="9876543210"
                      placeholderTextColor={colors.textPlaceholderAuth}
                      value={phoneNumber}
                      onChangeText={setPhoneNumber}
                      keyboardType="phone-pad"
                    />
                  </View>
                  <View style={styles.channelRow}>
                    <Pressable
                      onPress={() => {
                        setPhoneChannel('SMS');
                        setErrorMsg(null);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: phoneChannel === 'SMS' }}
                      style={[
                        styles.channelPill,
                        phoneChannel === 'SMS' && styles.channelPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.channelPillText,
                          phoneChannel === 'SMS' && styles.channelPillTextActive,
                        ]}
                      >
                        SMS
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setPhoneChannel('WHATSAPP');
                        setErrorMsg(null);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: phoneChannel === 'WHATSAPP' }}
                      style={[
                        styles.channelPill,
                        phoneChannel === 'WHATSAPP' && styles.channelPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.channelPillText,
                          phoneChannel === 'WHATSAPP' && styles.channelPillTextActive,
                        ]}
                      >
                        WhatsApp
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <SixDigitOtpInput value={otpCode} onChange={setOtpCode} />
              )}

              {mockHint && <Text style={styles.hintText}>{mockHint}</Text>}
              {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

              <GradientPillButton
                label={otpSent ? 'Verify' : 'Send code'}
                onPress={otpSent ? handleVerifyUnifiedPhoneOtp : handleRequestUnifiedPhoneOtp}
                loading={submitting}
              />

              {otpSent && (
                <View style={styles.footerActions}>
                  {resendSeconds > 0 ? (
                    <Text style={styles.resendText}>
                      {'Resend code in '}
                      <Text style={styles.resendBold}>{formatTimer(resendSeconds)}</Text>
                    </Text>
                  ) : (
                    <Pressable
                      onPress={() => void handleRequestUnifiedPhoneOtp()}
                      disabled={submitting}
                    >
                      <Text style={[styles.resendText, styles.resendLink]}>Resend</Text>
                    </Pressable>
                  )}

                  <Pressable
                    onPress={() => {
                      setOtpSent(false);
                      setOtpCode('');
                      setMockHint(null);
                      setErrorMsg(null);
                    }}
                    style={styles.changeLink}
                  >
                    <Text style={styles.changeLinkText}>Change number</Text>
                  </Pressable>
                </View>
              )}
              {onPressHelp ? (
                <View style={styles.footerActions}>
                  <Pressable onPress={onPressHelp} style={styles.changeLink}>
                    <Text style={styles.changeLinkText}>Help</Text>
                  </Pressable>
                </View>
              ) : null}
            </StepTransition>
          )}

          {method === 'google' && (
            <View style={styles.googleSection}>
              <GoogleBadgeIcon />
              <Text style={styles.title}>Continue with Google</Text>

              <GoogleOAuthSection
                onSuccess={onClose}
                onError={handleError}
                onRetry={() => setErrorMsg(null)}
                canUsePopup={canUseFirebaseWebPopup}
                isNativeAvailable={isNativeGooglePickerAvailable}
              />
            </View>
          )}
            </ScrollView>
        </LinearGradient>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.backdropAuthSheet,
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderColor: colors.borderAuthSheet,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: colors.sparkleDeep,
        shadowOpacity: 0.14,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: -4 },
      },
      android: {
        elevation: 12,
      },
    }),
  },
  sheetSparkleLeft: {
    position: 'absolute',
    left: 20,
    top: 46,
  },
  sheetSparkleRight: {
    position: 'absolute',
    right: 68,
    bottom: 18,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  headerSideSpacer: {
    width: 28,
  },
  handle: {
    width: 44,
    height: 4.5,
    borderRadius: 999,
    backgroundColor: colors.sheetHandle,
  },
  closeButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
    paddingHorizontal: 6,
  },
  phoneRow: {
    flexDirection: 'row',
    gap: 10,
  },
  countryInput: {
    width: 78,
    textAlign: 'center',
  },
  phoneInput: {
    flex: 1,
  },
  input: {
    height: 50,
    borderRadius: 14,
    borderWidth: 1.25,
    borderColor: colors.borderOtp,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 16,
  },
  otpContainer: {
    position: 'relative',
    marginBottom: 20,
  },
  hiddenOtpInput: {
    position: 'absolute',
    inset: 0,
    opacity: 0.01,
    zIndex: 2,
  },
  otpBoxesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  otpBox: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.25,
    borderColor: colors.borderOtp,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBoxActive: {
    borderColor: colors.borderOtpActive,
    borderWidth: 1.75,
  },
  otpBoxFilled: {
    borderColor: colors.borderOtpFilled,
    backgroundColor: colors.surfaceOtpFilled,
  },
  otpDigit: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.brandPrimary,
  },
  otpCursor: {
    width: 2,
    height: 22,
    backgroundColor: colors.textBrandDeep,
    borderRadius: 1,
  },
  pillWrapper: {
    width: '100%',
    borderRadius: layout.pillRadius,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: colors.textBrandDeep,
        shadowOpacity: 0.25,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
      },
      android: {
        elevation: 4,
      },
    }),
  },
  pillGradient: {
    height: 52,
    borderRadius: layout.pillRadius,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  primaryButtonText: {
    fontFamily: fonts.bold,
    fontSize: 16.5,
    color: colors.white,
  },
  footerActions: {
    marginTop: 16,
    alignItems: 'center',
    gap: 8,
  },
  resendText: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  resendBold: {
    fontFamily: fonts.bold,
    color: colors.textBrandMedium,
  },
  resendLink: {
    fontFamily: fonts.bold,
    color: colors.textBrandMedium,
    textDecorationLine: 'underline',
  },
  changeLink: {
    paddingVertical: 2,
  },
  changeLinkText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textLinkAccent,
    textDecorationLine: 'underline',
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.errorAuth,
    textAlign: 'center',
    marginBottom: 12,
  },
  hintText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.success,
    textAlign: 'center',
    marginBottom: 12,
  },
  googleSection: {
    alignItems: 'center',
    paddingTop: 4,
  },
  googleBadgeOuter: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.surfaceInfoBox,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  googleBadgeInner: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderInfoBox,
    ...Platform.select({
      ios: {
        shadowColor: colors.sparkleDeep,
        shadowOpacity: 0.12,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
      },
      android: {
        elevation: 3,
      },
    }),
  },
  googleSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  googleInfoPill: {
    backgroundColor: colors.surfaceCodePill,
    borderWidth: 1,
    borderColor: colors.borderCodePill,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 20,
  },
  googleInfoText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textBrandDeep,
  },
  fullWidthInput: {
    width: '100%',
  },
  channelRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  channelPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.borderInput,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  channelPillActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.surfaceSelectedBand,
  },
  channelPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textSecondary,
  },
  channelPillTextActive: {
    fontFamily: fonts.bold,
    color: colors.brandPrimary,
  },
  oauthNotice: {
    backgroundColor: colors.surfaceInfoBox,
    borderWidth: 1,
    borderColor: colors.borderInfoBox,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  oauthNoticeText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textBrandDeep,
    textAlign: 'center',
  },
  oauthSuccessContainer: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
  },
  oauthSuccessText: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.success,
    marginTop: 12,
    textAlign: 'center',
  },
  oauthSuccessSubtext: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    color: colors.textSecondary,
    marginTop: 4,
    textAlign: 'center',
  },
  oauthCancelledContainer: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
  },
  oauthCancelledText: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.warning,
    marginTop: 12,
    textAlign: 'center',
  },
  oauthCancelledSubtext: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    color: colors.textSecondary,
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  oauthErrorContainer: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
  },
  oauthErrorText: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.errorAuth,
    marginTop: 12,
    textAlign: 'center',
  },
  oauthErrorSubtext: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    color: colors.textSecondary,
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  oauthRetryButton: {
    marginTop: 16,
    width: '100%',
    maxWidth: 280,
  },
});
