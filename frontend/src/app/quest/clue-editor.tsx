import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QrCodeBadge } from '../../components/quests/QrCodeBadge';
import { useQuestSession } from '../../hooks/useQuestSession';
import { authApi } from '../../services/authApi';
import { uploadFileToCloudinary } from '../../services/cloudinaryUpload';
import { questsApi } from '../../services/quests';
import { colors, fonts } from '../../theme/tokens';

export default function ClueEditorScreen() {
  const insets = useSafeAreaInsets();
  const { huntId } = useLocalSearchParams<{ huntId?: string }>();
  const { hunt, setHunt, isTerminal } = useQuestSession(huntId);

  const [type, setType] = useState<'TEXT' | 'PHOTO'>('TEXT');
  const [clueText, setClueText] = useState('');
  const [publicLandmark, setPublicLandmark] = useState('');
  const [hint, setHint] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [lastQrToken, setLastQrToken] = useState<string | null>(null);
  const [lastAccessibleCode, setLastAccessibleCode] = useState<string | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  const handlePickAndUploadPhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Permission needed',
          'Allow photo library access to attach a public landmark photo.'
        );
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      setUploading(true);
      const mimeType = asset.mimeType ?? 'image/jpeg';
      const sig = await authApi.requestMediaUploadSignature({
        slotIndex: 0,
        mediaType: 'image',
        mimeType,
        sizeBytes: asset.fileSize ?? 512_000,
      });
      const uploaded = await uploadFileToCloudinary({
        fileUri: asset.uri,
        fileName: asset.fileName ?? 'clue.jpg',
        mimeType,
        signaturePayload: sig,
      });
      setPhotoUrl(uploaded.url);
    } catch (err) {
      Alert.alert(
        'Upload failed',
        err instanceof Error ? err.message : 'Unable to upload photo'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitClue = async () => {
    if (!huntId || !clueText.trim() || !publicLandmark.trim() || busy) return;
    if (type === 'PHOTO' && !photoUrl.trim()) {
      Alert.alert('Photo required', 'Upload a public landmark photo first.');
      return;
    }
    try {
      setBusy(true);
      const res = await questsApi.createClue(huntId, {
        type,
        clueText: clueText.trim(),
        publicLandmark: publicLandmark.trim(),
        ...(hint.trim() ? { hint: hint.trim() } : {}),
        ...(type === 'PHOTO' && photoUrl.trim() ? { photoUrl: photoUrl.trim() } : {}),
      });
      setHunt(res.hunt);
      setLastQrToken(res.qrToken);
      setLastAccessibleCode(res.accessibleCode);
      setClueText('');
      setPublicLandmark('');
      setHint('');
      setPhotoUrl('');
    } catch (err) {
      Alert.alert(
        'Could not create clue',
        err instanceof Error ? err.message : 'Please try again'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverCredentials = async (clueId: string) => {
    if (!huntId || busy) return;
    try {
      setBusy(true);
      const creds = await questsApi.getClueCredentials(huntId, clueId);
      setLastQrToken(creds.qrToken);
      setLastAccessibleCode(creds.accessibleCode);
    } catch (err) {
      Alert.alert(
        'Could not retrieve credentials',
        err instanceof Error ? err.message : 'Please try again'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async () => {
    if (!huntId || busy) return;
    try {
      setBusy(true);
      const res = await questsApi.withdrawHunt(huntId, 'STOPPED_IN_EDITOR');
      router.replace(`/chat/${encodeURIComponent(res.hunt.matchId)}` as never);
    } catch (err) {
      Alert.alert('Could not exit', err instanceof Error ? err.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  if (isTerminal && hunt) {
    return (
      <View style={[styles.container, styles.center, { padding: 20 }]}>
        <Text style={styles.title}>Hunt Ended ({hunt.status})</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace(`/chat/${encodeURIComponent(hunt.matchId)}` as never)}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>Return to Chat</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { paddingTop: insets.top + 16 }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.card}>
        <Text style={styles.eyebrow}>2.023 • CLUE EDITOR</Text>
        <Text style={styles.title}>Create Public Clues</Text>
        <Text style={styles.subtitle}>
          Author text or photo clues tied to safe public landmarks. Never include private addresses.
        </Text>

        <View style={styles.row}>
          {(['TEXT', 'PHOTO'] as const).map((t) => (
            <Pressable
              key={t}
              accessibilityRole="button"
              onPress={() => setType(t)}
              style={[styles.chip, type === t && styles.chipActive]}
            >
              <Text style={[styles.chipText, type === t && styles.chipTextActive]}>
                {t} Clue
              </Text>
            </Pressable>
          ))}
        </View>

        <TextInput
          value={publicLandmark}
          onChangeText={setPublicLandmark}
          placeholder="Public landmark (e.g. Central Fountain)"
          style={styles.input}
        />
        <TextInput
          value={clueText}
          onChangeText={setClueText}
          placeholder="Write your clue..."
          multiline
          style={styles.input}
        />
        <TextInput
          value={hint}
          onChangeText={setHint}
          placeholder="Optional hint..."
          style={styles.input}
        />

        {type === 'PHOTO' && (
          <View style={{ gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              disabled={uploading}
              onPress={() => void handlePickAndUploadPhoto()}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryText}>
                {uploading
                  ? 'Uploading Photo...'
                  : photoUrl
                    ? 'Replace Landmark Photo'
                    : 'Upload Landmark Photo'}
              </Text>
            </Pressable>
            {photoUrl ? (
              <Image source={{ uri: photoUrl }} style={styles.previewImage} />
            ) : null}
          </View>
        )}

        {clueText.trim().length > 0 && (
          <View style={styles.previewBox}>
            <Text style={styles.previewLabel}>Clue Preview</Text>
            <Text style={styles.previewText}>
              [{type}] {publicLandmark || 'Public spot'}: {clueText}
            </Text>
          </View>
        )}

        {lastQrToken && (
          <View style={styles.previewBox}>
            <Text style={styles.previewLabel}>Checkpoint QR Code</Text>
            <QrCodeBadge value={lastQrToken} />
            <Text style={styles.previewText}>{lastQrToken}</Text>
            {lastAccessibleCode && (
              <Text style={styles.previewLabel}>
                Accessible Code: {lastAccessibleCode}
              </Text>
            )}
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={busy || uploading || !clueText.trim() || !publicLandmark.trim()}
          onPress={() => void handleSubmitClue()}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>
            {busy ? 'Submitting...' : 'Submit Clue for Moderation'}
          </Text>
        </Pressable>

        {hunt && hunt.clues.length > 0 && (
          <View style={{ gap: 8 }}>
            {hunt.clues
              .filter((c) => !c.isCompleted)
              .map((c) => (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void handleRecoverCredentials(c.id)}
                  style={styles.secondaryBtn}
                >
                  <Text style={styles.secondaryText}>
                    Show / Regenerate QR & Code (#{c.order + 1})
                  </Text>
                </Pressable>
              ))}
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push(
                  `/quest/clue-review?huntId=${encodeURIComponent(hunt.id)}` as never
                )
              }
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryText}>
                Go to Clue Review ({hunt.clues.length})
              </Text>
            </Pressable>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleWithdraw()}
          style={styles.dangerBtn}
        >
          <Text style={styles.dangerText}>Stop / Withdraw Hunt</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvasBase },
  content: { padding: 20, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  card: {
    padding: 20,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 12,
  },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  title: { fontFamily: fonts.extraBold, fontSize: 22, color: colors.textPrimary },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary },
  row: { flexDirection: 'row', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  chipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  chipText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },
  chipTextActive: { color: '#FFFFFF' },
  input: {
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: 12,
    padding: 12,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  previewBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FBF8FF',
    gap: 8,
  },
  previewImage: {
    width: '100%',
    height: 160,
    borderRadius: 12,
    resizeMode: 'cover',
  },
  previewLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  previewText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textPrimary },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 15 },
  secondaryBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bold, color: colors.textPrimary, fontSize: 14 },
  dangerBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.error,
    alignItems: 'center',
  },
  dangerText: { fontFamily: fonts.bold, color: colors.error, fontSize: 14 },
});
