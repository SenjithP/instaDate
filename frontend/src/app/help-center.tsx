import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import {
  OFFLINE_HELP_FAQS,
  OFFLINE_SAFETY_GUIDANCE,
} from '../data/helpContent';
import { useRecoverableDraft } from '../hooks/useRecoverableDraft';
import { useSafeSubmission } from '../hooks/useSafeSubmission';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { supportApi } from '../services/supportApi';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';

function makeAgeSubmissionId(): string {
  return `age_sub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function HelpCenterRoute() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ topic?: string }>();
  const isAgeSupport = params.topic === 'age-restriction';
  const { user, isAuthenticated } = useAuth();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);
  const [expandedFaqId, setExpandedFaqId] = useState<string | null>(
    params.topic === 'offline-safety' ? 'faq-safety-sos' : null
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<{
    id: string;
    status: string;
  } | null>(null);

  const {
    draft: ageDraft,
    setDraft: setAgeDraft,
    clearDraft: clearAgeDraft,
  } = useRecoverableDraft<{
    contactEmail: string;
    message: string;
    clientSubmissionId: string;
  }>(
    isAgeSupport && user?.id ? 'support_ticket_draft_eligibility' : null,
    () => ({
      contactEmail: user?.email ?? '',
      message: '',
      clientSubmissionId: makeAgeSubmissionId(),
    }),
    { userId: user?.id }
  );

  const { submit: submitAgeTicket, isSubmitting: submitting } = useSafeSubmission(async () => {
    const res = await supportApi.createTicket({
      category: 'AGE_RESTRICTION',
      contactEmail: ageDraft.contactEmail.trim(),
      message: ageDraft.message.trim(),
      clientSubmissionId: ageDraft.clientSubmissionId,
    });
    setSubmittedTicket({ id: res.ticket.id, status: res.ticket.status });
    await clearAgeDraft();
  });

  const handleSubmitTicket = async () => {
    setSubmitError(null);
    if (!ageDraft.contactEmail.trim() || !ageDraft.contactEmail.includes('@')) {
      setSubmitError('Please enter a valid contact email address.');
      return;
    }
    if (ageDraft.message.trim().length < 10) {
      setSubmitError('Please describe your date of birth correction in at least 10 characters.');
      return;
    }
    const result = await submitAgeTicket();
    if (result && !result.ok) {
      setSubmitError(result.error ?? 'Unable to submit support ticket. Please retry.');
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else if (isAgeSupport) {
      router.replace('/age-restriction');
    } else {
      router.replace('/');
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
          <Text style={[styles.title, { fontSize: scaleFont(26, textScale), color: a11y.textPrimary }]}>
            Help Center
          </Text>
          <Text style={[styles.subtitle, { fontSize: scaleFont(14, textScale), color: a11y.textSecondary }]}>
            Offline safety guidance, FAQs, and support for PurpleFlag Release 1.
          </Text>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: a11y.cardBackground, borderColor: a11y.cardBorder },
          ]}
          testID="help-offline-safety-card"
        >
          <Text style={[styles.cardTitle, { fontSize: scaleFont(16, textScale), color: a11y.textPrimary }]}>
            Offline Safety & Emergency Help
          </Text>
          {OFFLINE_SAFETY_GUIDANCE.map((tip, idx) => (
            <Text
              key={idx}
              style={[styles.cardBody, { fontSize: scaleFont(13, textScale), color: a11y.textSecondary }]}
            >
              • {tip}
            </Text>
          ))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
            <Pressable
              onPress={() => router.push('/support-ticket' as never)}
              style={{ backgroundColor: colors.brandPrimary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 }}
              testID="help-contact-support-btn"
            >
              <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: scaleFont(13, textScale) }}>
                Contact Support
              </Text>
            </Pressable>
            {isAuthenticated ? (
              <Pressable
                onPress={() => router.push('/support-tickets' as never)}
                style={{ borderWidth: 1, borderColor: a11y.cardBorder, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 }}
                testID="help-my-tickets-btn"
              >
                <Text style={{ color: a11y.textPrimary, fontFamily: fonts.bold, fontSize: scaleFont(13, textScale) }}>
                  My Tickets
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => router.push('/safety-center' as never)}
              style={{ borderWidth: 1, borderColor: a11y.cardBorder, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 }}
              testID="help-safety-center-btn"
            >
              <Text style={{ color: a11y.textPrimary, fontFamily: fonts.bold, fontSize: scaleFont(13, textScale) }}>
                Safety Center
              </Text>
            </Pressable>
          </View>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: a11y.cardBackground, borderColor: a11y.cardBorder },
          ]}
          testID="help-faq-list"
        >
          <Text style={[styles.cardTitle, { fontSize: scaleFont(16, textScale), color: a11y.textPrimary }]}>
            Frequently Asked Questions
          </Text>
          {OFFLINE_HELP_FAQS.map((faq) => {
            const expanded = expandedFaqId === faq.id;
            return (
              <Pressable
                key={faq.id}
                onPress={() => setExpandedFaqId(expanded ? null : faq.id)}
                style={{
                  paddingVertical: 10,
                  borderTopWidth: 1,
                  borderTopColor: 'rgba(126,54,232,0.12)',
                  gap: 4,
                }}
                testID={`help-faq-${faq.id}`}
              >
                <Text style={[styles.cardTitle, { fontSize: scaleFont(14, textScale), color: a11y.textPrimary }]}>
                  {faq.category}: {faq.question}
                </Text>
                {expanded ? (
                  <Text style={[styles.cardBody, { fontSize: scaleFont(13, textScale), color: a11y.textSecondary }]}>
                    {faq.answer}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {isAgeSupport ? (
          <View style={styles.card} testID="help-age-eligibility-card">
            <Text style={[styles.cardTitle, { fontSize: scaleFont(16, textScale), color: a11y.textPrimary }]}>
              Age Eligibility & DOB Correction
            </Text>
            <Text style={[styles.cardBody, { fontSize: scaleFont(14, textScale), color: a11y.textSecondary }]}>
              PurpleFlag is strictly for adults aged 18 and older. If you entered an incorrect date of birth by mistake, submit a review request below.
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
                  value={ageDraft.contactEmail}
                  onChangeText={(val) => setAgeDraft((p) => ({ ...p, contactEmail: val }))}
                  placeholder="Contact email"
                  placeholderTextColor={colors.textPlaceholderAuth}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={styles.input}
                />
                <TextInput
                  value={ageDraft.message}
                  onChangeText={(val) => setAgeDraft((p) => ({ ...p, message: val }))}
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
                <Pressable
                  onPress={() =>
                    router.push(
                      '/support-ticket?category=AGE_RESTRICTION&returnTo=%2Fhelp-center%3Ftopic%3Dage-restriction' as never
                    )
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Open Full Eligibility Form"
                  testID="help-age-support-btn"
                >
                  <Text style={{ color: colors.brandPrimary, fontFamily: fonts.semiBold, fontSize: 13 }}>
                    Open Full Support Form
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
