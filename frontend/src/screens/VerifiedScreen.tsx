import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { VerifiedShieldCheckIcon } from '../components/verification/VerificationIcons';
import { authApi } from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

interface VerifiedScreenProps {
  onEnterApp: () => Promise<void> | void;
}

export function VerifiedScreen({ onEnterApp }: VerifiedScreenProps) {
  const insets = useSafeAreaInsets();
  const [entering, setEntering] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleEnterApp = async () => {
    if (entering) return;
    setEntering(true);
    setErrorMessage(null);
    try {
      await authApi.completeVerifiedOnboarding();
      await onEnterApp();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to enter the app yet. Please verify your status and try again.'
      );
    } finally {
      setEntering(false);
    }
  };

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <MediaPromptsBackground />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 64,
            paddingBottom: Math.max(insets.bottom, 20) + 24,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.iconWrap} testID="verified-badge-icon">
          <VerifiedShieldCheckIcon size={56} color="#16A34A" />
        </View>

        <Text style={styles.title} testID="verified-screen-title">
          You&apos;re verified!
        </Text>
        <Text style={styles.subtitle}>
          Both your live selfie and ID verification are approved. Your profile
          now displays a verified badge.
        </Text>

        <View style={styles.disclaimerCard} testID="verified-safety-disclaimer">
          <Text style={styles.disclaimerTitle}>Safety Reminder</Text>
          <Text style={styles.disclaimerText}>
            Verification helps confirm that profiles belong to real people, but
            always stay cautious when meeting someone new. Meet in public
            places, tell a friend your plans, and use PurpleFlag&apos;s Safety
            Center anytime you need support.
          </Text>
        </View>

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <PrimaryGradientButton
          label="Enter app"
          onPress={() => void handleEnterApp()}
          isLoading={entering}
          testID="verified-enter-app"
        />
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: 24,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
  },
  iconWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: 'rgba(22, 163, 74, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 30,
    lineHeight: 36,
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 12,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 24,
  },
  disclaimerCard: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    marginBottom: 24,
  },
  disclaimerTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 6,
  },
  disclaimerText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  errorBox: {
    width: '100%',
    backgroundColor: 'rgba(225, 29, 72, 0.08)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.25)',
    marginBottom: 16,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#E11D48',
  },
});
