import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { authApi, type KycSessionResponse } from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

type DocType = 'GOVT_ID' | 'DRIVING_LICENCE' | 'PASSPORT';

interface AgeAssuranceScreenProps {
  onSessionStarted: (result?: KycSessionResponse) => Promise<void> | void;
  onSkip?: (() => void) | undefined;
}

const DOCUMENT_OPTIONS: ReadonlyArray<{
  id: DocType;
  label: string;
  hint: string;
}> = [
  {
    id: 'GOVT_ID',
    label: 'National ID',
    hint: 'Government-issued national or citizen ID card',
  },
  {
    id: 'DRIVING_LICENCE',
    label: "Driver's Licence",
    hint: 'Official government driver’s licence',
  },
  {
    id: 'PASSPORT',
    label: 'Passport',
    hint: 'Government-issued passport photo page',
  },
];

export function AgeAssuranceScreen({
  onSessionStarted,
  onSkip,
}: AgeAssuranceScreenProps) {
  const insets = useSafeAreaInsets();
  const [docType, setDocType] = useState<DocType>('GOVT_ID');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleCapturePhoto = async (source: 'camera' | 'library') => {
    setErrorMessage(null);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setErrorMessage(
            'Camera permission is required to photograph your government ID.'
          );
          return;
        }
        const res = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          cameraType: ImagePicker.CameraType.back,
          quality: 0.85,
          base64: true,
        });
        if (!res.canceled && res.assets[0]?.base64) {
          setImageUri(res.assets[0].uri);
          setImageBase64(`data:image/jpeg;base64,${res.assets[0].base64}`);
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setErrorMessage(
            'Photo library permission is required to upload your government ID.'
          );
          return;
        }
        const res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.85,
          base64: true,
        });
        if (!res.canceled && res.assets[0]?.base64) {
          setImageUri(res.assets[0].uri);
          setImageBase64(`data:image/jpeg;base64,${res.assets[0].base64}`);
        }
      }
    } catch {
      setErrorMessage(
        'Unable to access camera or photo library. Please try again.'
      );
    }
  };

  const handleVerifyDocument = async () => {
    if (!consentAccepted || !imageBase64 || submitting) return;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await authApi.createAgeVerificationSession({
        method: 'GOVT_ID',
        docType,
        imageBase64,
        consentAccepted: true,
      });

      if (result.status === 'REJECTED') {
        setErrorMessage(
          result.message ??
            'Could not verify this government document or your 18+ Date of Birth. Please upload a clearer photo.'
        );
        return;
      }

      await onSessionStarted(result);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to verify your government ID right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeOption =
    DOCUMENT_OPTIONS.find((item) => item.id === docType) ?? DOCUMENT_OPTIONS[0]!;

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
            paddingTop: insets.top + 36,
            paddingBottom: Math.max(insets.bottom, 20) + 24,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.badge}>
          <Text style={styles.badgeText}>ID VERIFICATION</Text>
        </View>

        <Text style={styles.title}>Verify with a Government ID</Text>
        <Text style={styles.subtitle}>
          Upload a clear photo of any valid government-issued ID to complete
          your verification.
        </Text>

        <View style={styles.docSection}>
          <Text style={styles.sectionLabel}>Document type</Text>
          <View style={styles.docRow}>
            {DOCUMENT_OPTIONS.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => {
                  setDocType(item.id);
                  setErrorMessage(null);
                }}
                style={[
                  styles.docChip,
                  docType === item.id && styles.docChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.docChipText,
                    docType === item.id && styles.docChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.docHint}>{activeOption.hint}</Text>
        </View>

        <View style={styles.captureCard}>
          <Text style={styles.sectionLabel}>Upload or photograph your ID</Text>
          {imageUri ? (
            <Image
              source={{ uri: imageUri }}
              style={styles.previewImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.placeholderBox}>
              <Text style={styles.placeholderTitle}>
                Government-issued photo ID
              </Text>
              <Text style={styles.placeholderHint}>
                Make sure all four corners and text are sharp, well-lit, and
                glare-free.
              </Text>
            </View>
          )}
          <View style={styles.captureActions}>
            <Pressable
              onPress={() => void handleCapturePhoto('camera')}
              style={styles.captureButton}
              testID="age-capture-camera"
            >
              <Text style={styles.captureButtonText}>
                {imageUri ? 'Retake Photo' : 'Take Photo'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleCapturePhoto('library')}
              style={styles.captureButton}
              testID="age-capture-library"
            >
              <Text style={styles.captureButtonText}>Upload File</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.privacyCard}>
          <Text style={styles.privacyTitle}>Privacy Notice</Text>
          <Text style={styles.privacyBody}>
            Your document is used only for verification and is never displayed
            on your profile.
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
            I confirm this is my own valid government-issued ID and consent to
            ID verification.
          </Text>
        </Pressable>

        {errorMessage ? (
          <View style={styles.errorBox} testID="age-assurance-error">
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <PrimaryGradientButton
          label="Verify Government ID"
          onPress={() => void handleVerifyDocument()}
          disabled={!consentAccepted || !imageBase64 || submitting}
          isLoading={submitting}
          testID="age-assurance-submit"
        />

        {onSkip ? (
          <View style={styles.skipContainer}>
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={onSkip}
              style={styles.skipButton}
              testID="age-assurance-skip"
            >
              <Text style={styles.skipButtonText}>Skip for now</Text>
            </Pressable>
            <Text style={styles.skipHint}>
              You can verify your government ID later in Profile before your
              first swipe.
            </Text>
          </View>
        ) : null}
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
    backgroundColor: 'rgba(124, 58, 237, 0.12)',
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
    marginBottom: 10,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    marginBottom: 20,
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
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.12)',
  },
  docChipActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
  },
  docChipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  docChipTextActive: {
    fontFamily: fonts.semiBold,
    color: colors.brandPrimary,
  },
  docHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 8,
  },
  captureCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    padding: 16,
    marginBottom: 16,
  },
  placeholderBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(124, 58, 237, 0.35)',
    backgroundColor: 'rgba(124, 58, 237, 0.04)',
    padding: 16,
    marginBottom: 12,
  },
  placeholderTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  placeholderHint: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  previewImage: {
    width: '100%',
    height: 190,
    borderRadius: 12,
    marginBottom: 12,
    backgroundColor: '#F3F4F6',
  },
  captureActions: {
    flexDirection: 'row',
    gap: 10,
  },
  captureButton: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    alignItems: 'center',
  },
  captureButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  privacyCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    marginBottom: 16,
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
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#B91C1C',
  },
  skipContainer: {
    marginTop: 14,
    alignItems: 'center',
    gap: 6,
  },
  skipButton: {
    width: '100%',
    paddingVertical: 13,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.35)',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
  },
  skipButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  skipHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
});
