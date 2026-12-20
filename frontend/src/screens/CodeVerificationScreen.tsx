import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/apiClient';
import { authStorage } from '../services/authStorage';
import { colors, fonts } from '../theme/tokens';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon, ShieldIcon } from '../components/aboutMe/AboutMeIcons';
import { Svg, Defs, LinearGradient as SvgLinearGradient, Stop, Circle } from 'react-native-svg';

interface CodeVerificationScreenProps {
  challengeId: string;
  contact: string;
  channel: 'SMS' | 'WHATSAPP';
  onVerificationComplete: () => void;
  onChangeContact?: () => void;
  onBack?: () => void;
  onExit?: () => void;
  onHelp?: () => void;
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
    popScale.setValue(0.84);
    Animated.spring(popScale, {
      toValue: 1,
      friction: 5,
      tension: 180,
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
      accessibilityRole="button"
      accessibilityLabel="Focus verification code input"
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
        placeholder="Enter 6-digit code"
        accessibilityLabel="6-digit verification code"
        testID="otp-code-input"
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

export function CodeVerificationScreen({
  challengeId,
  contact,
  channel,
  onVerificationComplete,
  onChangeContact,
  onBack,
  onExit,
  onHelp,
}: CodeVerificationScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [translateY] = useState(() => new Animated.Value(0));
  const [activeChallengeId, setActiveChallengeId] = useState(challengeId);
  const [otpCode, setOtpCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mockHint, setMockHint] = useState<string | null>(null);
  const [resendSeconds, setResendSeconds] = useState(30);
  const cooldownUntilRef = useRef<number>(0);
  const [isResendDisabled, setIsResendDisabled] = useState(false);

  const {
    verifyPhoneOtp,
    verifyWhatsAppOtp,
    requestPhoneOtp,
    requestWhatsAppOtp,
  } = useAuth();

  const isWideScreen = width >= 600;
  const horizontalPadding = isWideScreen
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  // Animate in on mount
  useEffect(() => {
    Animated.timing(translateY, {
      toValue: 1,
      duration: 350,
      easing: reducedMotion ? undefined : Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [translateY, reducedMotion]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    if (cooldownUntilRef.current === 0) {
      cooldownUntilRef.current = Date.now() + resendSeconds * 1000;
    }
    const timer = setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil((cooldownUntilRef.current - Date.now()) / 1000)
      );
      setResendSeconds(remaining);
    }, 250);
    return () => clearInterval(timer);
  }, [resendSeconds]);

  const handleVerify = useCallback(async () => {
    const cleanedOtp = otpCode.replace(/\D/g, '');
    if (cleanedOtp.length !== 6) {
      setErrorMsg('Please enter the 6-digit verification code.');
      return;
    }

    setErrorMsg(null);
    setIsVerifying(true);
    try {
      if (channel === 'WHATSAPP') {
        await verifyWhatsAppOtp(contact, cleanedOtp);
      } else {
        await verifyPhoneOtp(contact, cleanedOtp);
      }
      await authStorage.clearPendingOtpChallenge();
      onVerificationComplete();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (code === 'INVALID_OTP' || msg.includes('invalid') || msg.includes('wrong') || msg.includes('mismatch')) {
        setErrorMsg('The OTP you entered is not matching. Please check and try again.');
      } else if (code === 'OTP_EXPIRED_OR_MISSING' || msg.includes('expired')) {
        setErrorMsg('This OTP has expired. Please request a new code.');
        cooldownUntilRef.current = 0;
        setResendSeconds(0);
      } else if (code === 'OTP_MAX_ATTEMPTS' || msg.includes('max attempts') || msg.includes('too many')) {
        setErrorMsg('Too many wrong attempts. Please request a new OTP.');
      } else {
        setErrorMsg('Something went wrong. Please try again.');
      }
    } finally {
      setIsVerifying(false);
    }
  }, [otpCode, channel, contact, verifyPhoneOtp, verifyWhatsAppOtp, onVerificationComplete]);

  const handleResend = useCallback(async () => {
    setErrorMsg(null);
    setMockHint(null);
    setIsResendDisabled(true);
    try {
      const res =
        channel === 'WHATSAPP'
          ? await requestWhatsAppOtp(contact)
          : await requestPhoneOtp(contact);
      if (res.challengeId) {
        setActiveChallengeId(res.challengeId);
        await authStorage.savePendingOtpChallenge({
          challengeId: res.challengeId,
          contact,
          channel,
        });
      }
      cooldownUntilRef.current = Date.now() + 30_000;
      setResendSeconds(30);
      setOtpCode('');
      if (process.env.EXPO_PUBLIC_ISOLATED_E2E === '1' && res.mockMode) {
        setMockHint('Dev mock mode active — use OTP code 123456');
      }
    } catch (err) {
      const code = err instanceof ApiError ? err.code : '';
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (
        code === 'WHATSAPP_DELIVERY_FAILED' ||
        code === 'WHATSAPP_NOT_CONFIGURED' ||
        msg.includes('delivery') ||
        msg.includes('not configured')
      ) {
        setErrorMsg(
          channel === 'WHATSAPP'
            ? 'Unable to send WhatsApp OTP right now. Please try again or use Email.'
            : 'Unable to send code right now. Please try again.'
        );
      } else if (code === 'OTP_RESEND_COOLDOWN' || code === 'RATE_LIMIT_EXCEEDED' || msg.includes('rate limit') || msg.includes('too many')) {
        setErrorMsg('Too many requests. Please wait a moment and try again.');
      } else {
        setErrorMsg('Something went wrong. Please try again.');
      }
    } finally {
      setIsResendDisabled(false);
    }
  }, [channel, contact, requestPhoneOtp, requestWhatsAppOtp]);

  const formatContact = (contactStr: string) => {
    // Mask the contact for display
    if (contactStr.includes('@')) {
      const [local, domain] = contactStr.split('@');
      const maskedLocal = local.length > 2
        ? local[0] + '*'.repeat(local.length - 2) + local[local.length - 1]
        : '*'.repeat(local.length);
      return `${maskedLocal}@${domain}`;
    }
    // Phone number
    if (contactStr.length > 4) {
      return '*'.repeat(contactStr.length - 4) + contactStr.slice(-4);
    }
    return contactStr;
  };

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <MediaPromptsBackground topSparkleOffset={insets.top + 56} />

      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top + 10,
            paddingHorizontal: horizontalPadding,
          },
        ]}
      >
        {onBack ? (
          <Pressable
            onPress={onBack}
            style={styles.iconActionButton}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
          >
            <BackArrowIcon size={20} color={colors.brandPrimary} />
          </Pressable>
        ) : (
          <View style={styles.backPlaceholder} />
        )}
        <View style={styles.titleCenterWrapper}>
          <Text style={styles.title}>Verify Code</Text>
        </View>
        <View style={styles.topRightActions}>
          {onHelp ? (
            <Pressable
              onPress={onHelp}
              accessibilityRole="button"
              accessibilityLabel="Help"
              hitSlop={8}
            >
              <Text style={styles.topActionText}>Help</Text>
            </Pressable>
          ) : null}
          {onExit ? (
            <Pressable
              onPress={onExit}
              accessibilityRole="button"
              accessibilityLabel="Exit"
              hitSlop={8}
            >
              <Text style={styles.topActionText}>Exit</Text>
            </Pressable>
          ) : null}
          {!onHelp && !onExit ? <View style={styles.backPlaceholder} /> : null}
        </View>
      </View>

      <Animated.View
        style={{
          flex: 1,
          opacity: translateY,
          transform: [
            {
              translateY: translateY.interpolate({
                inputRange: [0, 1],
                outputRange: [30, 0],
              }),
            },
          ],
        }}
      >
        <View style={styles.contentContainer} testID={`otp-challenge-${activeChallengeId}`}>
          <View style={styles.iconWrapper}>
            <Svg width={80} height={80} viewBox="0 0 80 80">
              <Defs>
                <SvgLinearGradient id="shieldGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor={colors.brandSecondary} stopOpacity="0.9" />
                  <Stop offset="100%" stopColor={colors.brandPrimary} stopOpacity="0.7" />
                </SvgLinearGradient>
              </Defs>
              <Circle cx="40" cy="40" r="36" fill="url(#shieldGradient)" stroke={colors.sparkleLavender} strokeWidth="2" />
            </Svg>
            <ShieldIcon size={36} color={colors.white} />
          </View>

          <Text style={styles.mainTitle}>Enter verification code</Text>
          <Text style={styles.subtitle}>
            We&apos;ve sent a 6-digit code via {channel === 'WHATSAPP' ? 'WhatsApp' : 'SMS'} to{' '}
            <Text style={styles.contactHighlight}>{formatContact(contact)}</Text>
          </Text>

          <SixDigitOtpInput value={otpCode} onChange={setOtpCode} />

          {mockHint && <Text style={styles.hintText}>{mockHint}</Text>}
          {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

          <View style={styles.ctaContainer}>
            <PrimaryGradientButton
              label={isVerifying ? 'Verifying...' : 'Verify'}
              onPress={handleVerify}
              isDisabledStyle={isVerifying}
              disabled={isVerifying}
            />
          </View>

          <View style={styles.footerActions}>
            {resendSeconds > 0 ? (
              <Text style={styles.resendText}>
                {'Resend code in '}
                <Text style={styles.resendBold}>{formatTimer(resendSeconds)}</Text>
              </Text>
            ) : (
              <Pressable
                onPress={handleResend}
                disabled={isResendDisabled || isVerifying}
                accessibilityRole="button"
                accessibilityLabel="Resend code"
              >
                <Text style={[styles.resendText, styles.resendLink]}>Resend code</Text>
              </Pressable>
            )}
            {onChangeContact ? (
              <Pressable
                onPress={onChangeContact}
                disabled={isVerifying}
                accessibilityRole="button"
                accessibilityLabel="Change phone number"
              >
                <Text style={[styles.resendText, styles.resendLink]}>Change phone number</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Animated.View>
    </LinearGradient>
  );
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    zIndex: 10,
  },
  backPlaceholder: {
    width: 36,
  },
  iconActionButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  topActionText: {
    fontFamily: fonts.semiBold,
    fontSize: 13.5,
    color: colors.textBrandMedium,
  },
  titleCenterWrapper: {
    flex: 1,
    alignItems: 'center',
  },
  contentContainer: {
    flex: 1,
    paddingHorizontal: 24,
    paddingBottom: 40,
    justifyContent: 'center',
  },
  iconWrapper: {
    alignItems: 'center',
    marginBottom: 28,
  },
  mainTitle: {
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 32,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 12,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 28,
    paddingHorizontal: 8,
  },
  contactHighlight: {
    fontFamily: fonts.semiBold,
    color: colors.textBrandDeep,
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
  ctaContainer: {
    width: '100%',
    marginBottom: 24,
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
  hintText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.success,
    textAlign: 'center',
    marginBottom: 12,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.errorAuth,
    textAlign: 'center',
    marginBottom: 12,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.brandPrimary,
  },
});
