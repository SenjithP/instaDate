import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { authApi } from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

type AgeMethod = 'AGE_ESTIMATION' | 'GOVT_ID';
type DocType = 'DRIVING_LICENCE' | 'PASSPORT' | 'GOVT_ID';

interface AgeAssuranceScreenProps {
  initialMethod?: AgeMethod;
  onSessionStarted: () => void;
}

export function AgeAssuranceScreen({
  initialMethod = 'AGE_ESTIMATION',
  onSessionStarted,
}: AgeAssuranceScreenProps) {
  const insets = useSafeAreaInsets();
  const [method, setMethod] = useState<AgeMethod>(initialMethod);
  const [docType, setDocType] = useState<DocType>('GOVT_ID');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleStartVerification = async () => {
    if (!consentAccepted || submitting) return;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const session = await authApi.createAgeVerificationSession({
        method,
        docType,
        consentAccepted: true,
      });

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(session.url, '_blank', 'noopener,noreferrer');
      } else {
        await Linking.openURL(session.url);
      }

      onSessionStarted();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to start 18+ age verification right now. Please try again.'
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
      <MediaPromptsBackground />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 48,
            paddingBottom: Math.max(insets.bottom, 20) + 24,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.badge}>
          <Text style={styles.badgeText}>18+ AGE ASSURANCE</Text>
        </View>

        <Text style={styles.title}>Confirm you are 18 or older</Text>
        <Text style={styles.subtitle}>
          MeetNow partners with Didit to verify your 18+ eligibility before
          discovery unlocks. We never store your raw ID images or document
          numbers.
        </Text>

        <View style={styles.methodRow}>
          <Pressable
            onPress={() => setMethod('AGE_ESTIMATION')}
            style={[
              styles.methodChip,
              method === 'AGE_ESTIMATION' && styles.methodChipActive,
            ]}
            testID="age-method-estimation"
          >
            <Text
              style={[
                styles.methodChipText,
                method === 'AGE_ESTIMATION' && styles.methodChipTextActive,
              ]}
            >
              Quick Age Check
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMethod('GOVT_ID')}
            style={[
              styles.methodChip,
              method === 'GOVT_ID' && styles.methodChipActive,
            ]}
            testID="age-method-govtid"
          >
            <Text
              style={[
                styles.methodChipText,
                method === 'GOVT_ID' && styles.methodChipTextActive,
              ]}
            >
              Government ID
            </Text>
          </Pressable>
        </View>

        {method === 'GOVT_ID' && (
          <View style={styles.docSection}>
            <Text style={styles.sectionLabel}>Select document type</Text>
            <View style={styles.docRow}>
              {(
                [
                  { id: 'GOVT_ID', label: 'National ID' },
                  { id: 'DRIVING_LICENCE', label: "Driver's Licence" },
                  { id: 'PASSPORT', label: 'Passport' },
                ] as const
              ).map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => setDocType(item.id)}
                  style={[
                    styles.docChip,
                    docType === item.id && styles.methodChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.docChipText,
                      docType === item.id && styles.methodChipTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <View style={styles.privacyCard}>
          <Text style={styles.privacyTitle}>Privacy Notice</Text>
          <Text style={styles.privacyBody}>
            Your verification is processed securely by Didit. MeetNow receives
            only your verification outcome (18+ approved or declined) and never
            displays verification media on your profile.
          </Text>
        </View>

        <Pressable
          onPress={() => setConsentAccepted((prev) => !prev)}
          style={styles.consentRow}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: consentAccepted }}
          testID="age-consent-checkbox"
        >
          <View
            style={[
              styles.checkbox,
              consentAccepted && styles.checkboxChecked,
            ]}
          >
            {consentAccepted ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.consentText}>
            I consent to 18+ age verification via Didit under MeetNow&apos;s
            Privacy Notice.
          </Text>
        </Pressable>

        {errorMessage ? (
          <View style={styles.errorBox} testID="age-assurance-error">
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <PrimaryGradientButton
          label="Start 18+ Verification"
          onPress={() => void handleStartVerification()}
          disabled={!consentAccepted || submitting}
          isLoading={submitting}
          testID="age-assurance-submit"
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
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(244, 63, 94, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 16,
  },
  badgeText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: colors.brandPrimary,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.textPrimary,
    marginBottom: 12,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    marginBottom: 20,
  },
  methodRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  methodChip: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.12)',
    alignItems: 'center',
  },
  methodChipActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: 'rgba(244, 63, 94, 0.08)',
  },
  methodChipText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textSecondary,
  },
  methodChipTextActive: {
    color: colors.brandPrimary,
  },
  docSection: {
    marginBottom: 16,
  },
  sectionLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textPrimary,
    marginBottom: 8,
  },
  docRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  docChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.12)',
  },
  docChipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  privacyCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    marginBottom: 18,
  },
  privacyTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 6,
  },
  privacyBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 20,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: 'rgba(15, 23, 42, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    backgroundColor: '#FFFFFF',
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
  errorBox: {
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
    lineHeight: 18,
    color: '#E11D48',
  },
});
