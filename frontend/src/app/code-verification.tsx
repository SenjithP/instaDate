import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { CodeVerificationScreen } from '../screens/CodeVerificationScreen';
import { authStorage, type PendingOtpChallenge } from '../services/authStorage';
import { colors } from '../theme/tokens';

export default function CodeVerificationRoute() {
  const { isLoading } = useAuth();
  const params = useLocalSearchParams<{ challengeId?: string; channel?: string }>();
  const paramChallengeId = typeof params.challengeId === 'string' ? params.challengeId : '';
  const paramChannel =
    params.channel === 'WHATSAPP' || params.channel === 'SMS'
      ? params.channel
      : undefined;

  const [storedChallenge, setStoredChallenge] = useState<PendingOtpChallenge | null>(null);
  const [storageChecked, setStorageChecked] = useState(false);

  useEffect(() => {
    let active = true;
    void authStorage
      .getPendingOtpChallenge()
      .then((challenge) => {
        if (!active) return;
        setStoredChallenge(challenge);
      })
      .finally(() => {
        if (active) {
          setStorageChecked(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const effectiveChallengeId = paramChallengeId || storedChallenge?.challengeId || '';
  const effectiveContact = storedChallenge?.contact || '';
  const effectiveChannel: 'SMS' | 'WHATSAPP' =
    paramChannel || storedChallenge?.channel || 'SMS';

  const hasChallenge = Boolean(effectiveChallengeId && effectiveContact);

  useEffect(() => {
    if (!isLoading && storageChecked && !hasChallenge) {
      router.replace('/' as never);
    }
  }, [isLoading, storageChecked, hasChallenge]);

  const handleVerificationComplete = useCallback(async () => {
    await Promise.all([
      authStorage.clearPendingOtpChallenge(),
      authStorage.clearPhoneAuthDraft(),
    ]);
    // Navigate through the authoritative authenticated entry route resolver (IndexRoute)
    router.replace('/' as never);
  }, []);

  const handleChangeContact = useCallback(async () => {
    await authStorage.clearPendingOtpChallenge();
    const method = effectiveChannel === 'WHATSAPP' ? 'whatsapp' : 'phone';
    router.replace(`/?authMethod=${method}` as never);
  }, [effectiveChannel]);

  const handleBack = useCallback(async () => {
    // Story 1.004: Back deterministically returns to 1.003 Phone entry preserving
    // the selected SMS or WhatsApp channel and clearing obsolete OTP challenge state.
    await authStorage.clearPendingOtpChallenge();
    const method = effectiveChannel === 'WHATSAPP' ? 'whatsapp' : 'phone';
    router.replace(`/?authMethod=${method}` as never);
  }, [effectiveChannel]);

  const handleExit = useCallback(async () => {
    await Promise.all([
      authStorage.clearPendingOtpChallenge(),
      authStorage.clearPhoneAuthDraft(),
    ]);
    if (Platform.OS === 'android') {
      BackHandler.exitApp();
    } else {
      router.replace('/' as never);
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack]);

  const handleHelp = useCallback(() => {
    router.push('/help-center' as never);
  }, []);

  if (isLoading || !storageChecked) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (!hasChallenge) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  return (
    <CodeVerificationScreen
      challengeId={effectiveChallengeId}
      contact={effectiveContact}
      channel={effectiveChannel}
      onVerificationComplete={() => void handleVerificationComplete()}
      onChangeContact={() => void handleChangeContact()}
      onBack={() => void handleBack()}
      onExit={() => void handleExit()}
      onHelp={handleHelp}
    />
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
});