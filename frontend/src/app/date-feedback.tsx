import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

const VIBE_OPTIONS = ['Great vibe', 'Good', 'Okay', 'Not a match'] as const;

export default function DateFeedbackRoute() {
  const { dateId, meetupId, peerName } = useLocalSearchParams<{
    dateId?: string;
    meetupId?: string;
    peerName?: string;
  }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [wouldMeetAgain, setWouldMeetAgain] = useState(true);
  const [vibeRating, setVibeRating] = useState<string>('Great vibe');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide ? Math.max(36, Math.round((width - 420) / 2)) : 22;

  const handleSubmit = async () => {
    const targetId = dateId?.trim() || meetupId?.trim();
    if (!targetId || submitting) return;
    setSubmitting(true);
    try {
      await datingApi.submitDateFeedback(targetId, {
        wouldMeetAgain,
        vibeRating,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      setSubmitted(true);
    } catch (err) {
      Alert.alert(
        'Could not save feedback',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 20} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 40,
            paddingBottom: Math.max(insets.bottom, 24) + 24,
            paddingHorizontal: horizontalPadding,
          },
        ]}
      >
        <View style={styles.card}>
          <Text style={styles.title} testID="date-feedback-title">
            Private Date Feedback
          </Text>
          <Text style={styles.subtitle}>
            {peerName
              ? `Share private feedback about your date with ${peerName}. This is never shared with your match.`
              : 'Share private feedback about your completed date. This is never shared with your match.'}
          </Text>

          {submitted ? (
            <View style={styles.doneBox} testID="date-feedback-submitted">
              <Text style={styles.doneText}>
                Thank you. Your private feedback has been recorded.
              </Text>
              <PrimaryGradientButton
                label="Done"
                onPress={() => router.replace('/(tabs)')}
              />
            </View>
          ) : (
            <>
              <View style={styles.switchRow}>
                <Text style={styles.label}>Would you meet again?</Text>
                <Switch
                  value={wouldMeetAgain}
                  onValueChange={setWouldMeetAgain}
                  testID="date-feedback-meet-again-switch"
                />
              </View>

              <Text style={styles.label}>How was the vibe?</Text>
              <View style={styles.chips}>
                {VIBE_OPTIONS.map((opt) => (
                  <Pressable
                    key={opt}
                    onPress={() => setVibeRating(opt)}
                    style={[
                      styles.chip,
                      vibeRating === opt ? styles.chipActive : null,
                    ]}
                    testID={`date-feedback-vibe-${opt}`}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        vibeRating === opt ? styles.chipTextActive : null,
                      ]}
                    >
                      {opt}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Optional private notes..."
                multiline
                style={styles.input}
                testID="date-feedback-notes-input"
              />

              <PrimaryGradientButton
                label={submitting ? 'Submitting...' : 'Submit Feedback'}
                onPress={() => void handleSubmit()}
              />
              <SecondaryButton
                label="Skip"
                onPress={() => router.replace('/(tabs)')}
              />
            </>
          )}
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center' },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 24,
    padding: 22,
    gap: 14,
    borderWidth: 1,
    borderColor: '#E2C9F9',
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    backgroundColor: '#FFFFFF',
  },
  chipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  chipText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textPrimary,
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  input: {
    borderWidth: 1,
    borderColor: '#E2C9F9',
    borderRadius: 14,
    padding: 12,
    minHeight: 80,
    textAlignVertical: 'top',
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textPrimary,
    backgroundColor: '#FFFFFF',
  },
  doneBox: {
    gap: 14,
    alignItems: 'center',
  },
  doneText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
    textAlign: 'center',
  },
});
