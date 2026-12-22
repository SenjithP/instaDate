import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { authApi } from '../services/authApi';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

interface ReauthModalProps {
  visible: boolean;
  action: 'EXPORT_DATA' | 'DELETE_ACCOUNT';
  title: string;
  subtitle: string;
  onCancel: () => void;
  onSuccess: (reauthToken: string) => void;
}

export function ReauthModal({
  visible,
  action,
  title,
  subtitle,
  onCancel,
  onSuccess,
}: ReauthModalProps) {
  const { user } = useAuth();
  const { reducedMotion, textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);
  const hasPasswordProvider = Boolean(user?.providers?.includes('email'));
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRequestOtp = async () => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await authApi.requestReauthOtp(action);
      setOtpRequested(true);
      setDevOtpHint(res.devOtp ?? null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to send verification code.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await authApi.reauthenticate(
        action,
        hasPasswordProvider ? { password } : { otpCode }
      );
      setPassword('');
      setOtpCode('');
      setOtpRequested(false);
      setDevOtpHint(null);
      onSuccess(res.reauthToken);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Identity verification failed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        <View
          style={[styles.card, { borderColor: a11y.cardBorder, borderWidth: highContrast ? 2 : 0 }]}
          testID="reauth-modal-card"
        >
          <Text style={[styles.title, { fontSize: scaleFont(18, textScale), color: a11y.textPrimary }]}>
            {title}
          </Text>
          <Text style={[styles.subtitle, { fontSize: scaleFont(13.5, textScale), color: a11y.textSecondary }]}>
            {subtitle}
          </Text>

          {hasPasswordProvider ? (
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Enter your password"
              placeholderTextColor="#9A8CB5"
              secureTextEntry
              style={styles.input}
              testID="reauth-password-input"
            />
          ) : (
            <>
              <Pressable
                onPress={() => void handleRequestOtp()}
                disabled={submitting}
                style={styles.otpBtn}
                testID="reauth-send-otp-btn"
              >
                <Text style={styles.otpBtnText}>
                  {otpRequested ? 'Resend Verification Code' : 'Send Verification Code'}
                </Text>
              </Pressable>
              {devOtpHint ? (
                <Text style={styles.hintText} testID="reauth-dev-otp-hint">
                  Test code: {devOtpHint}
                </Text>
              ) : null}
              <TextInput
                value={otpCode}
                onChangeText={setOtpCode}
                placeholder="Enter 6-digit code"
                placeholderTextColor="#9A8CB5"
                keyboardType="number-pad"
                style={styles.input}
                testID="reauth-otp-input"
              />
            </>
          )}

          {errorMsg ? (
            <Text style={styles.errorText} testID="reauth-error-text">
              {errorMsg}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              disabled={submitting}
              style={styles.cancelBtn}
              testID="reauth-cancel-btn"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleConfirm()}
              disabled={submitting || (!hasPasswordProvider && !otpCode.trim())}
              style={styles.confirmBtn}
              testID="reauth-confirm-btn"
            >
              <Text style={styles.confirmText}>
                {submitting ? 'Verifying...' : 'Confirm Identity'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 10, 46, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 22,
    gap: 12,
  },
  title: { fontFamily: fonts.extraBold, fontSize: 18, color: colors.brandPrimary },
  subtitle: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  input: {
    backgroundColor: '#FBF7FF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textPrimary,
  },
  otpBtn: {
    backgroundColor: '#F5ECFF',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  otpBtnText: { fontFamily: fonts.bold, fontSize: 13, color: colors.brandPrimary },
  hintText: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary },
  errorText: { fontFamily: fonts.semiBold, fontSize: 12, color: '#B91C1C' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F5ECFF',
  },
  cancelText: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
  confirmBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.brandPrimary,
  },
  confirmText: { fontFamily: fonts.bold, fontSize: 14, color: '#FFFFFF' },
});
