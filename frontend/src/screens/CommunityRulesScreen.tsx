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
  onDecline: () => Promise<void> | void;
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
    body: 'Meet in public venues for first dates, tell a trusted contact, and use MeetNow safety check-ins anytime.',
  },
  {
    title: 'Terms & Adult Eligibility (18+)',
    body: 'You confirm you are at least 18 years old, use your own recent photos, and agree to MeetNow Terms of Service and Privacy Policy.',
  },
];

export function CommunityRulesScreen({ onBack, onDecline, onAccept }: CommunityRulesScreenProps) {
  const insets = useSafeAreaInsets();
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleAccept = async () => {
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

  const handleDecline = async () => {
    if (submitting) return;
    setFeedback('You must accept the Community Rules and Terms before continuing.');
    await onDecline();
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={onBack}
          style={styles.backBtn}
        >
          <BackArrowIcon />
        </Pressable>

        <Text style={styles.title}>Community Rules</Text>
        <Text style={styles.subtitle}>
          MeetNow is built for safe, real-world connections. Please review and accept our community standards to continue.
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

        <View style={styles.actions}>
          <PrimaryGradientButton
            label={submitting ? 'Saving...' : 'I Agree & Continue'}
            onPress={() => void handleAccept()}
            disabled={submitting}
            isLoading={submitting}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => void handleDecline()}
            disabled={submitting}
            style={styles.declineBtn}
          >
            <Text style={styles.declineText}>Decline</Text>
          </Pressable>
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
  actions: {
    marginTop: 24,
    gap: 12,
  },
  declineBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  declineText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textSecondary,
  },
});
