import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { datingApi } from '../../services/datingApi';
import { proximityApi } from '../../services/proximityApi';
import {
  acquireBoundedLocation,
  generateClientOperationId,
} from '../../services/safeLocation';
import {
  readUserLocalJson,
  removeUserLocalItem,
  writeUserLocalJson,
} from '../../utils/localCache';
import { queuePendingSosCancel } from '../../services/sosRevocation';
import {
  readConfirmedContactsCache,
  syncConfirmedContactsCache,
} from '../../services/trustedContactsCache';
import { colors, fonts } from '../../theme/tokens';
import {
  formatSosDeliveryFeedback,
  resolveEmergencyNumber,
  type SosDeliveryStatus,
  isInactiveSosError,
} from '../../utils/sosDeliveryStatus';
import { MediaPromptsBackground } from '../MediaPromptsBackground';
import { PrimaryGradientButton } from '../PrimaryGradientButton';
import { BackArrowIcon } from '../aboutMe/AboutMeIcons';
import { FakeCallModal } from '../safety/FakeCallModal';

interface QuickCheckInModalProps {
  visible: boolean;
  dateId: string | null;
  onClose: () => void;
}

const OPTIONS: {
  status: 'GOING_GREAT' | 'NEED_A_CALL' | 'SOS';
  title: string;
  subtitle: string;
}[] = [
  {
    status: 'GOING_GREAT',
    title: 'All good',
    subtitle: 'Keep enjoying your date',
  },
  {
    status: 'NEED_A_CALL',
    title: 'Need a call',
    subtitle: "We'll ring you with a fake call",
  },
  {
    status: 'SOS',
    title: 'Need help',
    subtitle: 'Share location and alert contacts',
  },
];

export function QuickCheckInModal({
  visible,
  dateId,
  onClose,
}: QuickCheckInModalProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const currentUserId = user?.id ?? null;
  const [selected, setSelected] = useState<'GOING_GREAT' | 'NEED_A_CALL' | 'SOS'>('GOING_GREAT');
  const [submitting, setSubmitting] = useState(false);
  const [fakeCallActive, setFakeCallActive] = useState(false);
  const [sosHoldStep, setSosHoldStep] = useState(false);
  const [holdingSos, setHoldingSos] = useState(false);
  const [holdHint, setHoldHint] = useState<string | null>(null);
  const [retryingSos, setRetryingSos] = useState(false);
  const [cancellingSos, setCancellingSos] = useState(false);
  const [cancelWarning, setCancelWarning] = useState<string | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sosResult, setSosResult] = useState<{
    sosId?: string;
    deliveryStatus: SosDeliveryStatus;
    alertDispatched: boolean;
    locationUnavailable: boolean;
    dispatchedCount?: number;
    failedCount?: number;
    ackAt?: string | null;
    trackingUrl?: string;
    emergencyNumber?: string | null;
    offlineSmsNotice?: string | null;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    };
  }, []);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const pendingSosOpIdRef = useRef<string | null>(null);

  const captureOptionalCoords = async () => {
    const loc = await acquireBoundedLocation({
      timeoutMs: 3000,
      accuracy: Location.Accuracy.Balanced,
    });
    return loc ? { latitude: loc.latitude, longitude: loc.longitude } : undefined;
  };

  const executeSosTrigger = async () => {
    if (!dateId || submitting) return;
    const sosOpCacheKey = `pending_sos_op_qc_${dateId}`;
    if (!pendingSosOpIdRef.current) {
      const persisted = await readUserLocalJson<string>(currentUserId, sosOpCacheKey).catch(() => null);
      pendingSosOpIdRef.current = persisted || generateClientOperationId('sos_qc');
      await writeUserLocalJson(currentUserId, sosOpCacheKey, pendingSosOpIdRef.current).catch(() => undefined);
    }
    const clientOperationId = pendingSosOpIdRef.current;
    setSubmitting(true);
    setSosHoldStep(false);
    setHoldingSos(false);
    setHoldHint(null);
    try {
      const coords = await captureOptionalCoords();
      void datingApi.submitCheckIn(dateId, 'SOS').catch(() => {});
      try {
        const res = await datingApi.triggerSos({
          dateId,
          clientOperationId,
          ...(coords ? { coordinates: coords } : {}),
        });
        pendingSosOpIdRef.current = null;
        await removeUserLocalItem(currentUserId, sosOpCacheKey).catch(() => undefined);
        const sosId = (res as { sosEventId?: string; id?: string }).sosEventId ?? (res as { id?: string }).id;
        setSosResult({
          ...(sosId ? { sosId } : {}),
          deliveryStatus: res.deliveryStatus,
          alertDispatched: Boolean(res.alertDispatched),
          locationUnavailable: !coords,
          dispatchedCount: res.dispatchedCount,
          failedCount: res.failedCount,
          ackAt: res.ackAt ?? null,
          trackingUrl: res.liveTrackingUrl,
          emergencyNumber: res.emergencyNumber,
        });
        return;
      } catch (error) {
        if (isInactiveSosError(error)) {
          pendingSosOpIdRef.current = null;
          await removeUserLocalItem(currentUserId, sosOpCacheKey).catch(() => undefined);
          Alert.alert('SOS no longer active', 'Start a new SOS if you need help.');
          return;
        }
        let recipient: string[] = [];
        try {
          const tcRes = await datingApi.getTrustedContacts();
          const { contacts: confirmed } = await syncConfirmedContactsCache(currentUserId, tcRes.contacts);
          recipient = confirmed.map((c) => c.phone).filter(Boolean);
        } catch {
          const cached = await readConfirmedContactsCache(currentUserId);
          recipient = cached.map((c) => c.phone).filter(Boolean);
        }
        const locText = coords
          ? `My last GPS: https://maps.google.com/?q=${coords.latitude},${coords.longitude}`
          : 'Live GPS unavailable.';
        const body = `SOS ALERT from InstaDate! I may need help. ${locText}`;
        let offlineSmsNotice = 'Could not reach server. Dial emergency services directly if you need immediate help.';
        if (recipient.length > 0) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const SMS = require('expo-sms') as typeof import('expo-sms');
            if (await SMS.isAvailableAsync()) {
              const smsRes = await SMS.sendSMSAsync(recipient, body);
              offlineSmsNotice =
                smsRes.result === 'sent'
                  ? 'Offline SMS alert sent to your confirmed trusted contacts.'
                  : 'Offline SMS was not confirmed. Retry or call emergency services.';
            }
          } catch {
            const opened = await Linking.openURL(`sms:${recipient[0]}?body=${encodeURIComponent(body)}`)
              .then(() => true)
              .catch(() => false);
            if (opened) {
              offlineSmsNotice = 'Opened SMS composer for your confirmed trusted contacts.';
            }
          }
        }
        setSosResult({
          deliveryStatus: 'PROVIDER_FAILED',
          alertDispatched: false,
          locationUnavailable: !coords,
          emergencyNumber: resolveEmergencyNumber(),
          offlineSmsNotice,
        });
        return;
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSosPressIn = () => {
    if (submitting) return;
    setHoldingSos(true);
    setHoldHint('Keep holding for 2.5 seconds...');
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      void executeSosTrigger();
    }, 2500);
  };

  const handleSosPressOut = () => {
    setHoldingSos(false);
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
      setHoldHint('Hold for 2.5 seconds to activate SOS.');
    }
  };

  const handleRetrySos = async () => {
    if (!sosResult?.sosId || retryingSos) return;
    setRetryingSos(true);
    try {
      const res = await proximityApi.retrySos(sosResult.sosId);
      setSosResult((prev) =>
        prev
          ? {
              ...prev,
              deliveryStatus: res.deliveryStatus ?? prev.deliveryStatus,
              alertDispatched: Boolean(res.alertDispatched),
              dispatchedCount: res.dispatchedCount,
              failedCount: res.failedCount,
              ackAt: res.ackAt ?? null,
              trackingUrl: res.liveTrackingUrl || prev.trackingUrl,
              emergencyNumber: res.emergencyNumber ?? prev.emergencyNumber,
              offlineSmsNotice: null,
            }
          : prev
      );
    } catch (err) {
      Alert.alert('Retry failed', err instanceof Error ? err.message : 'Unable to retry SOS.');
    } finally {
      setRetryingSos(false);
    }
  };

  const handleCancelSos = async () => {
    if (!sosResult?.sosId || cancellingSos) return;
    setCancellingSos(true);
    setCancelWarning(null);
    try {
      await proximityApi.cancelSos(sosResult.sosId);
      setSosResult(null);
      onClose();
    } catch {
      const persisted = await queuePendingSosCancel(currentUserId, sosResult.sosId);
      if (!persisted) {
        const msg =
          'Could not reach server and device storage failed. Server SOS tracking may still be active — please retry.';
        setCancelWarning(msg);
        Alert.alert('Cancellation Failed to Save', msg);
        return;
      }
      Alert.alert('Queued cancellation', 'SOS cancellation queued and will sync when online.');
      setSosResult(null);
      onClose();
    } finally {
      setCancellingSos(false);
    }
  };

  const handleDone = async () => {
    if (submitting) return;
    if (selected === 'NEED_A_CALL') {
      // Fake Call is strictly local and must work immediately even offline with zero network call
      setFakeCallActive(true);
      return;
    }
    if (!dateId) {
      onClose();
      return;
    }
    if (selected === 'SOS') {
      // Deliberate 2.5-second hold required before dispatching emergency SOS
      setSosHoldStep(true);
      setHoldHint(null);
      return;
    }
    setSubmitting(true);
    try {
      await datingApi.submitCheckIn(dateId, selected);
      onClose();
    } catch (err) {
      Alert.alert(
        'Check-in failed',
        err instanceof Error ? err.message : 'Unable to submit check-in. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const dismissFakeCall = () => {
    setFakeCallActive(false);
    onClose();
  };

  const closeAll = () => {
    setSosResult(null);
    onClose();
  };

  return (
    <>
      <Modal
        visible={visible && !fakeCallActive}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={onClose}
      >
      <LinearGradient
        colors={colors.canvasGradient}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.root}
      >
        <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

        <View
          style={[
            styles.topBar,
            {
              paddingTop: insets.top + 10,
              paddingHorizontal: horizontalPadding,
            },
          ]}
        >
          <Pressable onPress={onClose} style={styles.backBtn} hitSlop={10}>
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <View style={styles.placeholder} />
        </View>

        <View
          style={[
            styles.content,
            {
              paddingHorizontal: horizontalPadding,
              paddingBottom: Math.max(insets.bottom, 20) + 20,
            },
          ]}
        >
          <View>
            {sosResult ? (
              <View style={styles.cards} testID="quickcheckin-sos-status-card">
                {(() => {
                  const fb = formatSosDeliveryFeedback(sosResult);
                  const num = sosResult.emergencyNumber ?? resolveEmergencyNumber();
                  return (
                    <View style={[styles.optionCard, styles.optionCardDanger, { gap: 10 }]}>
                      <Text style={styles.optionTitle}>{fb.title}</Text>
                      <Text style={styles.optionSub}>
                        {sosResult.offlineSmsNotice ?? fb.body}
                      </Text>
                      {sosResult.trackingUrl ? (
                        <Text selectable style={styles.optionSub}>{sosResult.trackingUrl}</Text>
                      ) : null}
                      {sosResult.sosId &&
                      (sosResult.deliveryStatus === 'PENDING' ||
                        sosResult.deliveryStatus === 'PROVIDER_FAILED' ||
                        sosResult.deliveryStatus === 'PARTIAL' ||
                        sosResult.deliveryStatus === 'PROVIDER_UNCONFIGURED') ? (
                        <Pressable
                          onPress={() => void handleRetrySos()}
                          disabled={retryingSos}
                          style={{ backgroundColor: '#1E293B', borderRadius: 12, paddingVertical: 12, alignItems: 'center' }}
                          testID="quickcheckin-sos-retry-btn"
                        >
                          <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 15 }}>
                            {retryingSos ? 'Retrying...' : sosResult.deliveryStatus === 'PENDING' ? 'Check Delivery' : 'Retry Failed Recipients'}
                          </Text>
                        </Pressable>
                      ) : null}
                      {cancelWarning ? (
                        <Text
                          style={[styles.optionSub, { color: '#DC2626' }]}
                          testID="quickcheckin-sos-cancel-warning"
                        >
                          {cancelWarning}
                        </Text>
                      ) : null}
                      {sosResult.sosId ? (
                        <Pressable
                          onPress={() => void handleCancelSos()}
                          disabled={cancellingSos}
                          style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DC2626', borderRadius: 12, paddingVertical: 12, alignItems: 'center' }}
                          testID="quickcheckin-sos-cancel-btn"
                        >
                          <Text style={{ color: '#DC2626', fontFamily: fonts.bold, fontSize: 15 }}>
                            {cancellingSos
                              ? 'Cancelling...'
                              : cancelWarning
                                ? 'Retry Cancel SOS'
                                : "Cancel SOS (I'm Safe)"}
                          </Text>
                        </Pressable>
                      ) : null}
                      {num ? (
                        <Pressable
                          onPress={() => void Linking.openURL(`tel:${num}`)}
                          style={{ backgroundColor: '#DC2626', borderRadius: 12, paddingVertical: 12, alignItems: 'center' }}
                          testID="quickcheckin-call-emergency-btn"
                        >
                          <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 15 }}>
                            Call {num} Emergency
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })()}
              </View>
            ) : sosHoldStep ? (
              <View style={styles.cards} testID="quickcheckin-sos-hold-card">
                <Text style={styles.title}>Confirm Emergency SOS</Text>
                <Text style={styles.subtitle}>
                  Hold the button below for 2.5 seconds to alert your confirmed trusted contacts.
                </Text>
                <Pressable
                  onPressIn={handleSosPressIn}
                  onPressOut={handleSosPressOut}
                  disabled={submitting}
                  style={{
                    backgroundColor: holdingSos ? '#991B1B' : '#DC2626',
                    borderRadius: 18,
                    paddingVertical: 22,
                    paddingHorizontal: 16,
                    alignItems: 'center',
                  }}
                  testID="quickcheckin-sos-hold-btn"
                >
                  <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 16 }}>
                    {holdingSos ? 'Holding... Keep pressed' : 'Hold 2.5s to Trigger SOS'}
                  </Text>
                </Pressable>
                {holdHint ? (
                  <Text style={[styles.subtitle, { color: '#DC2626' }]}>{holdHint}</Text>
                ) : null}
                <Pressable
                  onPress={() => {
                    setSosHoldStep(false);
                    setHoldHint(null);
                  }}
                  style={[styles.optionCard, { alignItems: 'center' }]}
                  testID="quickcheckin-sos-back-btn"
                >
                  <Text style={styles.optionTitle}>Back</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <Text style={styles.title}>Quick check-in</Text>
                <Text style={styles.subtitle}>How is your date going?</Text>

                <View style={styles.cards}>
                  {OPTIONS.map((opt) => {
                    const active = selected === opt.status;
                    return (
                      <Pressable
                        key={opt.status}
                        onPress={() => setSelected(opt.status)}
                        style={[
                          styles.optionCard,
                          active && styles.optionCardActive,
                          opt.status === 'SOS' && styles.optionCardDanger,
                        ]}
                      >
                        <Text style={styles.optionTitle}>{opt.title}</Text>
                        <Text style={styles.optionSub}>{opt.subtitle}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
          </View>

          {!sosHoldStep ? (
            <PrimaryGradientButton
              label={sosResult ? 'Close' : 'Done'}
              onPress={() => (sosResult ? closeAll() : void handleDone())}
              isLoading={submitting}
            />
          ) : (
            <View />
          )}
        </View>
      </LinearGradient>
      </Modal>
      <FakeCallModal
        visible={visible && fakeCallActive}
        onDismiss={dismissFakeCall}
      />
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholder: { width: 36, height: 36 },
  content: {
    flex: 1,
    justifyContent: 'space-between',
    paddingTop: 12,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 6,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  cards: {
    marginTop: 26,
    gap: 12,
  },
  optionCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 18,
    borderWidth: 1.4,
    borderColor: '#E2C9F9',
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  optionCardActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: '#F3E7FE',
  },
  optionCardDanger: {
    borderColor: '#FECDD3',
  },
  optionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  optionSub: {
    marginTop: 3,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
});
