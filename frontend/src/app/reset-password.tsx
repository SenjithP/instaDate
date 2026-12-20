import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/apiClient';
import { authApi } from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

export default function ResetPasswordRoute() {
  const insets = useSafeAreaInsets();
  const { resetPassword } = useAuth();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === 'string' ? params.token.trim() : '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [validating, setValidating] = useState(Boolean(token));
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    token ? null : 'This password reset link is missing or invalid. Please request a new one.'
  );
  const [success, setSuccess] = useState(false);
  const [tokenInvalid, setTokenInvalid] = useState(!token);

  // Non-consuming server-side reset-link validation on mount (SM35-T03)
  useEffect(() => {
    if (!token) return;
    let active = true;
    void authApi
      .validatePasswordResetToken(token)
      .then(() => {
        if (active) {
          setTokenInvalid(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        setTokenInvalid(true);
        if (err instanceof ApiError) {
          setErrorMsg(err.message);
        } else {
          setErrorMsg('This password reset link is invalid or has expired. Please request a new one.');
        }
      })
      .finally(() => {
        if (active) setValidating(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const navigateToEmailSignIn = () => {
    router.replace('/?authMethod=email&emailMode=password' as never);
  };

  const navigateToForgotPassword = () => {
    router.replace('/?authMethod=email&emailMode=forgot' as never);
  };

  const handleSave = async () => {
    if (!token) {
      setTokenInvalid(true);
      setErrorMsg('This password reset link is invalid. Please request a new link.');
      return;
    }
    setErrorMsg(null);
    if (!newPassword || newPassword.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await resetPassword(token, newPassword, confirmPassword);
      setNewPassword('');
      setConfirmPassword('');
      setSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'RESET_TOKEN_INVALID_OR_EXPIRED') {
          setTokenInvalid(true);
        }
        setErrorMsg(err.status >= 500 ? 'Unable to reset password right now. Please try again.' : err.message);
      } else {
        setErrorMsg('Unable to reset password right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 20, paddingBottom: Math.max(insets.bottom, 24) + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topRow}>
          <Pressable onPress={navigateToEmailSignIn} accessibilityRole="button">
            <Text style={styles.navLink}>Back</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/help-center')} accessibilityRole="button">
            <Text style={styles.navLink}>Help</Text>
          </Pressable>
        </View>

        <Text style={styles.title}>Reset password</Text>

        {validating ? (
          <View style={styles.card}>
            <ActivityIndicator color={colors.brandPrimary} />
            <Text style={styles.subtitle}>Verifying your reset link…</Text>
          </View>
        ) : success ? (
          <View style={styles.card}>
            <Text style={styles.successText}>
              Password has been reset. Please sign in.
            </Text>
            <Pressable
              onPress={navigateToEmailSignIn}
              style={styles.primaryButton}
              accessibilityRole="button"
            >
              <Text style={styles.primaryButtonText}>Back to Sign In</Text>
            </Pressable>
          </View>
        ) : tokenInvalid ? (
          <View style={styles.card}>
            <Text style={styles.errorText}>
              {errorMsg || 'This password reset link has expired or is invalid.'}
            </Text>
            <Pressable
              onPress={navigateToForgotPassword}
              style={styles.primaryButton}
              accessibilityRole="button"
            >
              <Text style={styles.primaryButtonText}>Request a new link</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.subtitle}>Enter and confirm your new password.</Text>
            <TextInput
              style={styles.input}
              placeholder="New password (min 8 chars)"
              placeholderTextColor={colors.textPlaceholderAuth}
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
            />
            <TextInput
              style={styles.input}
              placeholder="Confirm new password"
              placeholderTextColor={colors.textPlaceholderAuth}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
            />
            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
            <Pressable
              onPress={() => void handleSave()}
              disabled={submitting}
              style={[styles.primaryButton, submitting && styles.buttonDisabled]}
              accessibilityRole="button"
            >
              {submitting ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.primaryButtonText}>Save password</Text>
              )}
            </Pressable>
          </View>
        )}
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 24, gap: 16 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  navLink: { fontFamily: fonts.bold, fontSize: 15, color: colors.brandPrimary },
  title: { fontFamily: fonts.bold, fontSize: 28, color: colors.taglineText, marginTop: 8 },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary },
  card: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 20,
    padding: 20,
    gap: 14,
  },
  input: {
    borderWidth: 1.5,
    borderColor: colors.borderInput,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.taglineText,
    backgroundColor: colors.white,
  },
  errorText: { fontFamily: fonts.semiBold, fontSize: 13, color: colors.errorAuth },
  successText: { fontFamily: fonts.semiBold, fontSize: 15, color: colors.success, lineHeight: 22 },
  primaryButton: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: { opacity: 0.6 },
  primaryButtonText: { fontFamily: fonts.bold, fontSize: 16, color: colors.white },
});
