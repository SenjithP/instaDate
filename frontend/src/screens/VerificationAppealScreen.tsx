import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { authApi } from '../services/authApi';
import { colors, fonts } from '../theme/tokens';

interface VerificationAppealScreenProps {
  onAppealSubmitted: () => void;
  onBack: () => void;
}

export function VerificationAppealScreen({
  onAppealSubmitted,
  onBack,
}: VerificationAppealScreenProps) {
  const insets = useSafeAreaInsets();
  const [reason, setReason] = useState('');
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([]);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAttachEvidence = async () => {
    if (uploadingEvidence || evidenceUrls.length >= 3) return;
    setErrorMessage(null);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (picked.canceled || !picked.assets?.[0]) return;

      const asset = picked.assets[0];
      const mimeType: 'image/jpeg' | 'image/png' | 'image/webp' =
        asset.mimeType === 'image/png'
          ? 'image/png'
          : asset.mimeType === 'image/webp'
            ? 'image/webp'
            : 'image/jpeg';

      setUploadingEvidence(true);
      const sig = await authApi.createAppealEvidenceSignature({
        mimeType,
        sizeBytes: asset.fileSize ?? 512_000,
      });

      const formData = new FormData();
      if (Platform.OS === 'web') {
        const blobRes = await fetch(asset.uri);
        const blob = await blobRes.blob();
        formData.append('file', blob, 'appeal-evidence.jpg');
      } else {
        formData.append('file', {
          uri: asset.uri,
          name: 'appeal-evidence.jpg',
          type: mimeType,
        } as unknown as Blob);
      }
      formData.append('api_key', sig.apiKey);
      formData.append('timestamp', String(sig.timestamp));
      formData.append('signature', sig.signature);
      formData.append('folder', sig.folder);
      formData.append('type', 'authenticated');

      const uploadRes = await fetch(sig.uploadUrl, {
        method: 'POST',
        body: formData,
      });
      if (!uploadRes.ok) {
        throw new Error('Failed to upload evidence image. Please try again.');
      }
      const uploadJson = (await uploadRes.json()) as { secure_url?: string };
      if (!uploadJson.secure_url) {
        throw new Error('Evidence upload did not return a secure URL.');
      }
      setEvidenceUrls((prev) => [...prev, uploadJson.secure_url!]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to attach supporting image. Please retry.'
      );
    } finally {
      setUploadingEvidence(false);
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;
    const trimmed = reason.trim();
    if (trimmed.length < 10) {
      setErrorMessage('Please explain your appeal in at least 10 characters.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await authApi.submitVerificationAppeal({
        reason: trimmed,
        ...(evidenceUrls.length > 0 ? { evidenceUrls } : {}),
      });
      onAppealSubmitted();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to submit appeal right now. Your text is preserved — please try again.'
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
          <Text style={styles.badgeText}>APPEAL VERIFICATION</Text>
        </View>

        <Text style={styles.title}>Request a manual review</Text>
        <Text style={styles.subtitle}>
          Tell our safety team what happened. Appeals are reviewed by a
          moderator within a target of 24 hours. Evidence is stored privately
          and never shown on your profile.
        </Text>

        <Text style={styles.label}>Why should we review this decision?</Text>
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder="Explain any lighting, camera, or document issue..."
          placeholderTextColor={colors.textMuted}
          multiline
          numberOfLines={4}
          maxLength={1000}
          style={styles.input}
          testID="appeal-reason-input"
        />

        <Pressable
          onPress={() => void handleAttachEvidence()}
          disabled={uploadingEvidence || evidenceUrls.length >= 3}
          style={styles.attachButton}
          testID="appeal-attach-evidence"
        >
          <Text style={styles.attachButtonText}>
            {uploadingEvidence
              ? 'Uploading private evidence...'
              : `Attach supporting photo (${evidenceUrls.length}/3)`}
          </Text>
        </Pressable>

        {errorMessage ? (
          <View style={styles.errorBox} testID="appeal-error">
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <PrimaryGradientButton
          label="Submit Appeal"
          onPress={() => void handleSubmit()}
          isLoading={submitting}
          disabled={submitting || uploadingEvidence}
          testID="appeal-submit-button"
        />

        <Pressable onPress={onBack} style={styles.backButton}>
          <Text style={styles.backButtonText}>Back</Text>
        </Pressable>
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
  label: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 8,
  },
  input: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.14)',
    padding: 14,
    minHeight: 110,
    textAlignVertical: 'top',
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textPrimary,
    marginBottom: 14,
  },
  attachButton: {
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.14)',
    marginBottom: 18,
  },
  attachButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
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
    color: '#E11D48',
  },
  backButton: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 10,
  },
  backButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textSecondary,
  },
});
