import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { colors, fonts } from '../theme/tokens';

export interface AgeRestrictionScreenProps {
  onSupport: () => void;
  onExit: () => Promise<void> | void;
}

export function AgeRestrictionScreen({
  onSupport,
  onExit,
}: AgeRestrictionScreenProps) {
  const insets = useSafeAreaInsets();
  const [exiting, setExiting] = useState(false);

  const handleExit = async () => {
    if (exiting) return;
    setExiting(true);
    try {
      await onExit();
    } finally {
      setExiting(false);
    }
  };

  return (
    <View style={styles.root}>
      <MediaPromptsBackground />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <Text style={styles.title}>Age Restriction</Text>
          <Text style={styles.message}>
            PurpleFlag is a dating platform exclusively for adults aged 18 and over.
          </Text>
          <Text style={styles.detail}>
            Your date of birth indicates you are not yet eligible to use our services.
          </Text>

          <View style={styles.infoSection}>
            <Text style={styles.infoTitle}>Why this restriction?</Text>
            <Text style={styles.infoBody}>
              To ensure a safe platform for all members and to comply with legal age requirements
              for dating services, we require all users to be at least 18 years old.
            </Text>
          </View>

          <View style={styles.infoSection}>
            <Text style={styles.infoTitle}>Entered the wrong date of birth?</Text>
            <Pressable
              onPress={onSupport}
              style={styles.supportButton}
              accessibilityRole="button"
              accessibilityLabel="Contact support if incorrect"
            >
              <Text style={styles.supportText}>Contact Support</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.exitContainer}>
          <PrimaryGradientButton
            label={exiting ? 'Signing out...' : 'Exit'}
            onPress={() => void handleExit()}
            disabled={exiting}
            isLoading={exiting}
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
    gap: 20,
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 20,
    padding: 24,
    gap: 16,
    borderWidth: 1,
    borderColor: 'rgba(126, 58, 242, 0.12)',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 24,
    color: colors.error,
    marginBottom: 4,
  },
  message: {
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 24,
    color: colors.textPrimary,
  },
  detail: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  infoSection: {
    marginTop: 8,
  },
  infoTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
    marginBottom: 6,
  },
  infoBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  supportButton: {
    alignSelf: 'flex-start',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  supportText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.white,
  },
  exitContainer: {
    marginTop: 4,
  },
});
