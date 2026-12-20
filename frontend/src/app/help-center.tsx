import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

export default function HelpCenterRoute() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ topic?: string }>();
  const isAgeSupport = params.topic === 'age-restriction';
  const { user, isAuthenticated } = useAuth();

  const [contactEmail, setContactEmail] = useState(user?.email ?? '');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<{
    id: string;
    status: string;
  } | null>(null);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else if (isAgeSupport) {
      router.replace('/age-restriction');
    } else {
      router.replace('/');
    }
  };

  const handleSubmitTicket = async () => {
    if (submitting) return;
    setSubmitError(null);

    if (!contactEmail.trim() || !contactEmail.includes('@')) {
      setSubmitError('Please enter a valid contact email address.');
      return;
    }
    if (message.trim().length < 10) {
      setSubmitError('Please describe your date of birth correction in at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const ticket = await authApi.submitSupportTicket({
        category: 'AGE_RESTRICTION',
        contactEmail: contactEmail.trim(),
        message: message.trim(),
      });
      setSubmittedTicket({ id: ticket.id, status: ticket.status });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to submit support ticket. Please retry.'
      );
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
      >
        <View style={styles.header}>
          <Pressable
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={styles.backButton}
          >
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.title}>Help Center</Text>
          <Text style={styles.subtitle}>
            Support and sign-in guidance for MeetNow Release 1.
          </Text>
        </View>

        {isAgeSupport ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Age Eligibility & DOB Correction</Text>
            <Text style={styles.cardBody}>
              MeetNow is strictly for adults aged 18 and older. If you entered an incorrect date of birth by mistake, submit a review request below.
            </Text>

            {submittedTicket ? (
              <View style={styles.successBox}>
                <Text style={styles.successTitle}>Support Ticket Submitted</Text>
                <Text style={styles.successBody}>
                  Ticket ID: {submittedTicket.id} ({submittedTicket.status}). Our team will review your age eligibility request.
                </Text>
              </View>
            ) : isAuthenticated ? (
              <View style={styles.form}>
                <TextInput
                  value={contactEmail}
                  onChangeText={setContactEmail}
                  placeholder="Contact email"
                  placeholderTextColor={colors.textPlaceholderAuth}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={styles.input}
                />
                <TextInput
                  value={message}
                  onChangeText={setMessage}
                  placeholder="Explain your date of birth correction (min 10 chars)"
                  placeholderTextColor={colors.textPlaceholderAuth}
                  multiline
                  numberOfLines={3}
                  style={[styles.input, styles.textArea]}
                />

                {submitError ? (
                  <Text style={styles.errorText} accessibilityRole="alert">
                    {submitError}
                  </Text>
                ) : null}

                <Pressable
                  onPress={() => void handleSubmitTicket()}
                  disabled={submitting}
                  accessibilityRole="button"
                  accessibilityLabel={submitError ? 'Retry support ticket' : 'Submit Support Ticket'}
                  style={styles.supportActionButton}
                >
                  <Text style={styles.supportActionText}>
                    {submitting
                      ? 'Submitting...'
                      : submitError
                        ? 'Retry'
                        : 'Submit Support Ticket'}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.cardBody}>
                Please sign in to submit an age eligibility review ticket.
              </Text>
            )}
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Trouble signing in?</Text>
          <Text style={styles.cardBody}>
            You can sign in using Google, Email and password, Phone (SMS), or WhatsApp.
            If you forgot your password, choose Forgot password from Email sign-in to request a secure reset link.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Verification codes</Text>
          <Text style={styles.cardBody}>
            One-time codes expire after 5 minutes and are limited to 5 attempts. You can switch between SMS and WhatsApp or change your number before verifying.
          </Text>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 24, gap: 16 },
  header: { gap: 8, marginBottom: 8 },
  backButton: { alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 10 },
  backText: { fontFamily: fonts.bold, fontSize: 15, color: colors.brandPrimary },
  title: { fontFamily: fonts.bold, fontSize: 28, color: colors.taglineText },
  subtitle: { fontFamily: fonts.regular, fontSize: 15, color: colors.textSecondary, lineHeight: 22 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 18,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.14)',
  },
  cardTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.taglineText },
  cardBody: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  form: { gap: 10, marginTop: 4 },
  input: {
    backgroundColor: '#FAF6FF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(126, 58, 242, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textPrimary,
  },
  textArea: {
    minHeight: 76,
    textAlignVertical: 'top',
  },
  errorText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#B91C1C',
  },
  successBox: {
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#6EE7B7',
    gap: 4,
  },
  successTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#065F46',
  },
  successBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: '#047857',
    lineHeight: 19,
  },
  supportActionButton: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  supportActionText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.white,
  },
});
