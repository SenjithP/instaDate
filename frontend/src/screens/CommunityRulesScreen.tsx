import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { colors, fonts } from '../theme/tokens';
import { submitCommunityRulesAcceptance } from '../utils/communityRulesFlow';

interface CommunityRulesScreenProps {
  onBack: () => void;
  onAccept: () => Promise<void>;
}

const COMMUNITY_RULES = [
  {
    title: 'Respect Everyone',
    body: 'Treat all members with dignity. Harassment, hate speech, intimidation, or impersonation is strictly prohibited.',
  },
  {
    title: 'Consent Always Comes First',
    body: 'Respect boundaries in discovery, chat, and meetups. Never pressure anyone or share private details without explicit consent.',
  },
  {
    title: 'Keep First Meetings Public',
    body: 'Meet in public venues for first dates, tell a trusted contact, and use PurpleFlag safety check-ins anytime.',
  },
  {
    title: 'Terms & Adult Eligibility (18+)',
    body: 'You confirm you are at least 18 years old, use your own recent photos, and agree to PurpleFlag Terms of Service and Privacy Policy.',
  },
];

export function CommunityRulesScreen({ onBack, onAccept }: CommunityRulesScreenProps) {
  const insets = useSafeAreaInsets();
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleAccept = async () => {
    if (!accepted || submitting) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const outcome = await submitCommunityRulesAcceptance({
        isSubmitting: false,
        acceptFn: onAccept,
      });
      if (!outcome.ok && outcome.errorMessage) {
        setFeedback(outcome.errorMessage);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.root}>
      <MediaPromptsBackground />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Community Rules</Text>
        <Text style={styles.subtitle}>
          PurpleFlag is built for safe, real-world connections. Please review and accept our community standards to continue.
        </Text>

        <View style={styles.card}>
          {COMMUNITY_RULES.map((rule) => (
            <View key={rule.title} style={styles.ruleItem}>
              <Text style={styles.ruleTitle}>{rule.title}</Text>
              <Text style={styles.ruleBody}>{rule.body}</Text>
            </View>
          ))}
        </View>

        {feedback ? (
          <View style={styles.feedbackBox}>
            <Text style={styles.feedbackText}>{feedback}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => setAccepted((prev) => !prev)}
          style={styles.consentRow}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: accepted }}
          testID="community-rules-checkbox"
        >
          <View style={[styles.checkbox, accepted && styles.checkboxChecked]}>
            {accepted ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.consentText}>
            I have read and agree to the Community Rules, 18+ eligibility
            requirement, Terms of Service, and Privacy Policy.
          </Text>
        </Pressable>

        <View style={styles.actions}>
          <PrimaryGradientButton
            label={submitting ? 'Saving...' : 'Continue'}
            onPress={() => void handleAccept()}
            disabled={!accepted || submitting}
            isLoading={submitting}
            testID="community-rules-continue"
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvasBase,
  },
  content: {
    paddingHorizontal: 24,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 28,
    color: colors.textPrimary,
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    marginBottom: 20,
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 20,
    padding: 20,
    gap: 16,
    borderWidth: 1,
    borderColor: 'rgba(126, 58, 242, 0.12)',
  },
  ruleItem: {
    gap: 4,
  },
  ruleTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.textPrimary,
  },
  ruleBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  feedbackBox: {
    marginTop: 16,
    backgroundColor: 'rgba(220, 38, 38, 0.08)',
    borderColor: 'rgba(220, 38, 38, 0.35)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  feedbackText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#B91C1C',
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 18,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: 'rgba(15, 23, 42, 0.25)',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  checkmark: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  consentText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
  },
  actions: {
    marginTop: 20,
  },
});
