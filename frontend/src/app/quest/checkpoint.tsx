import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuestSession } from '../../hooks/useQuestSession';
import { questsApi } from '../../services/quests';
import { colors, fonts } from '../../theme/tokens';

export default function CheckpointVerificationScreen() {
  const insets = useSafeAreaInsets();
  const { huntId, clueId } = useLocalSearchParams<{
    huntId?: string;
    clueId?: string;
  }>();
  const { hunt, isTerminal } = useQuestSession(huntId);
  const [permission, requestPermission] = useCameraPermissions();
  const [method, setMethod] = useState<'QR' | 'MANUAL_ACCESSIBLE'>('QR');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [qrToken, setQrToken] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitVerification = async (
    chosenMethod: 'QR' | 'MANUAL_ACCESSIBLE',
    tokenValue?: string
  ) => {
    if (!huntId || !clueId || busy) return;
    try {
      setBusy(true);
      setError(null);
      const res = await questsApi.verifyCheckpoint(huntId, clueId, {
        method: chosenMethod,
        ...(chosenMethod === 'QR'
          ? { qrToken: (tokenValue ?? qrToken).trim() }
          : { manualConfirmationCode: manualCode.trim() }),
      });
      if (res.hunt.status === 'FINAL_MEETING') {
        router.replace(
          `/quest/final-meeting-point?huntId=${encodeURIComponent(huntId)}` as never
        );
      } else {
        router.replace(
          `/quest/hunt-progress?huntId=${encodeURIComponent(huntId)}` as never
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Checkpoint verification failed';
      setError(msg);
      Alert.alert('Verification failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenCamera = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        setError(
          'Camera permission denied. Use Accessible Manual verification or enter the QR code below.'
        );
        return;
      }
    }
    setScannerOpen(true);
  };

  const handleWithdraw = async () => {
    if (!huntId || busy) return;
    try {
      setBusy(true);
      const res = await questsApi.withdrawHunt(huntId, 'STOPPED_AT_CHECKPOINT');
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
        <Text style={styles.eyebrow}>2.026 • CHECKPOINT VERIFICATION</Text>
        <Text style={styles.title}>Verify Checkpoint</Text>
        <Text style={styles.subtitle}>
          Scan the checkpoint QR code or enter the accessible code shared by the Treasure player.
        </Text>

        {error && <Text style={styles.errorText}>{error}</Text>}

        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setMethod('QR')}
            style={[styles.chip, method === 'QR' && styles.chipActive]}
          >
            <Text style={[styles.chipText, method === 'QR' && styles.chipTextActive]}>
              Signed QR Code
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setScannerOpen(false);
              setMethod('MANUAL_ACCESSIBLE');
            }}
            style={[
              styles.chip,
              method === 'MANUAL_ACCESSIBLE' && styles.chipActive,
            ]}
          >
            <Text
              style={[
                styles.chipText,
                method === 'MANUAL_ACCESSIBLE' && styles.chipTextActive,
              ]}
            >
              Accessible Manual
            </Text>
          </Pressable>
        </View>

        {method === 'QR' ? (
          <View style={{ gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleOpenCamera()}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryText}>
                {scannerOpen ? 'Camera Scanner Active' : 'Scan QR with Camera'}
              </Text>
            </Pressable>

            {scannerOpen && permission?.granted && (
              <View style={styles.cameraBox}>
                <CameraView
                  style={styles.camera}
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={({ data }) => {
                    if (!data || busy) return;
                    setScannerOpen(false);
                    setQrToken(data);
                    void submitVerification('QR', data);
                  }}
                />
              </View>
            )}

            <TextInput
              value={qrToken}
              onChangeText={setQrToken}
              placeholder="Paste signed QR token (THQR....)"
              style={styles.input}
            />
          </View>
        ) : (
          <TextInput
            value={manualCode}
            onChangeText={setManualCode}
            placeholder="Enter the six-character accessible code"
            autoCapitalize="characters"
            autoCorrect={false}
            style={styles.input}
          />
        )}

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void submitVerification(method)}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>
            {busy ? 'Verifying...' : 'Confirm Checkpoint'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Back to Hunt Progress</Text>
        </Pressable>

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
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  chipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  chipText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },
  chipTextActive: { color: '#FFFFFF' },
  cameraBox: { height: 200, borderRadius: 14, overflow: 'hidden' },
  camera: { flex: 1 },
  input: {
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: 12,
    padding: 12,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  errorText: { fontFamily: fonts.bold, color: colors.error, fontSize: 13 },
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
