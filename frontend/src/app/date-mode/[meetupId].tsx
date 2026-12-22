import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { ProfileBackground } from '../../components/ProfileBackground';
import { FakeCallModal } from '../../components/safety/FakeCallModal';
import { AnimatedPressable } from '../../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../../components/ui/ResponsiveContainer';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { useDiscovery } from '../../context/DiscoveryContext';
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
import { getConnectedSocket } from '../../services/socketClient';
import {
  clearPendingSosCancel,
  hasPendingSosCancel,
  queuePendingSosCancel,
} from '../../services/sosRevocation';
import {
  readConfirmedContactsCache,
  syncConfirmedContactsCache,
} from '../../services/trustedContactsCache';
import { colors, fonts, radii } from '../../theme/tokens';
import {
  DateModeCheckinSyncController,
  type CheckinDueSocketPayload,
  type CheckinReminderSocketPayload,
} from '../../utils/dateModeCheckinSync';
import { safeImpact, safeNotification } from '../../utils/safeHaptics';
import {
  formatSosDeliveryFeedback,
  resolveEmergencyNumber,
  selectFallbackRecipientPhones,
  type SosDeliveryStatus,
  isInactiveSosError,
  type SosFailedRecipientRef,
} from '../../utils/sosDeliveryStatus';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const SOS_RADIUS = 62;
const SOS_CIRCUMFERENCE = 2 * Math.PI * SOS_RADIUS;
const HOLD_DURATION_MS = 2500;

export default function ActiveDateModeRoute() {
  const { meetupId, dateId, peerName, venueName, lat, lng } = useLocalSearchParams<{
    meetupId: string;
    dateId?: string;
    peerName?: string;
    venueName?: string;
    lat?: string;
    lng?: string;
  }>();
  const { user } = useAuth();
  const currentUserId = user?.id ?? null;
  const { emergencyContact } = useDiscovery();
  const reducedMotion = useReducedMotion();

  const [startedAtMs, setStartedAtMs] = useState<number>(() => Date.now());
  const [nextCheckinAtMs, setNextCheckinAtMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [syncedVenueName, setSyncedVenueName] = useState<string | null>(null);
  const [partnerUserId, setPartnerUserId] = useState<string | null>(null);
  const [elapsedMin, setElapsedMin] = useState(0);
  const [checkinMessage, setCheckinMessage] = useState<string | null>(null);
  const [reminderBanner, setReminderBanner] = useState<string | null>(null);
  const [pendingRetryCheckin, setPendingRetryCheckin] = useState(false);
  const [checkinError, setCheckinError] = useState<string | null>(null);
  const [needHelpPromptOpen, setNeedHelpPromptOpen] = useState(false);
  const [activeSosId, setActiveSosId] = useState<string | null>(null);
  const [activeCycleNumber, setActiveCycleNumber] = useState<number | null>(null);
  const [sosTrackingUrl, setSosTrackingUrl] = useState<string | null>(null);
  const [sosDeliveryState, setSosDeliveryState] = useState<{
    deliveryStatus: SosDeliveryStatus;
    alertDispatched: boolean;
    locationUnavailable: boolean;
    dispatchedCount?: number;
    failedCount?: number;
    failedRecipients?: SosFailedRecipientRef[];
    ackAt?: string | null;
    emergencyNumber?: string | null;
  } | null>(null);
  const [sosOfflineFailed, setSosOfflineFailed] = useState<string | null>(null);
  const [sosSubmitting, setSosSubmitting] = useState(false);
  const [pendingCancelSosId, setPendingCancelSosId] = useState<string | null>(null);
  const [retryingSos, setRetryingSos] = useState(false);
  const emergencyNumber =
    sosDeliveryState?.emergencyNumber !== undefined
      ? sosDeliveryState.emergencyNumber
      : resolveEmergencyNumber();

  const handleCallEmergency = () => {
    if (!emergencyNumber) {
      Alert.alert(
        'Dial Local Emergency Services',
        'Your region emergency number could not be verified automatically. Please dial your local emergency services directly.'
      );
      return;
    }
    void Linking.openURL(`tel:${emergencyNumber}`).catch(() => {
      Alert.alert(
        'Unable to Open Dialler',
        `Please dial ${emergencyNumber} directly using your phone dialler.`
      );
    });
  };
  const sosInFlightRef = useRef(false);
  const activeSosIdRef = useRef<string | null>(null);
  const syncControllerRef = useRef<DateModeCheckinSyncController | null>(null);
  const [fakeCallOpen, setFakeCallOpen] = useState(false);
  const [endModalOpen, setEndModalOpen] = useState(false);
  const [notifyContactOnEnd, setNotifyContactOnEnd] = useState(false);
  const [selectedReachedHome, setSelectedReachedHome] = useState<boolean | null>(null);
  const [endingMeetup, setEndingMeetup] = useState(false);
  const [endDateError, setEndDateError] = useState<string | null>(null);
  const [dateEnded, setDateEnded] = useState(false);
  const [partnerEndedDate, setPartnerEndedDate] = useState(false);
  const [safeHomeResult, setSafeHomeResult] = useState<{
    status: string;
    deliveredCount: number;
    failedCount: number;
  } | null>(null);

  const holdProgress = useSharedValue(0);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sosLocationTimerRef = useRef<ReturnType<typeof setInterval> | null>(
    null
  );

  useEffect(() => {
    const syncClock = () => {
      const current = Date.now();
      setNowMs(current);
      setElapsedMin(Math.max(0, Math.floor((current - startedAtMs) / 60_000)));
    };
    syncClock();
    const timer = setInterval(syncClock, 15_000);
    return () => clearInterval(timer);
  }, [startedAtMs]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (sosLocationTimerRef.current) clearInterval(sosLocationTimerRef.current);
      syncControllerRef.current?.dispose();
      syncControllerRef.current = null;
    };
  }, []);

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: SOS_CIRCUMFERENCE * (1 - holdProgress.value),
  }));

  const pendingSosOpIdRef = useRef<string | null>(null);
  const sosLocationInFlightRef = useRef(false);

  const getCoords = useCallback(async (): Promise<{ lat: number; lng: number } | null> => {
    const loc = await acquireBoundedLocation({
      timeoutMs: 3000,
      accuracy: Location.Accuracy.High,
      maxAccuracyMeters: 150,
      maxAgeMs: 3 * 60_000,
      requireForegroundPermission: false,
    });
    return loc ? { lat: loc.latitude, lng: loc.longitude } : null;
  }, []);

  const startSosLocationTimer = useCallback(
    (sosId: string) => {
      if (sosLocationTimerRef.current) clearInterval(sosLocationTimerRef.current);
      sosLocationTimerRef.current = setInterval(() => {
        if (!activeSosIdRef.current || activeSosIdRef.current !== sosId) return;
        if (sosLocationInFlightRef.current) return;
        sosLocationInFlightRef.current = true;
        void getCoords()
          .then((c) => {
            if (!c || activeSosIdRef.current !== sosId) return;
            return proximityApi.updateSosLocation(sosId, c);
          })
          .catch(() => {})
          .finally(() => {
            sosLocationInFlightRef.current = false;
          });
      }, 30_000);
    },
    [getCoords]
  );

  const triggerSosWithOfflineFallback = useCallback(async (): Promise<{
    sosEventId?: string | null;
  }> => {
    if (sosInFlightRef.current || activeSosIdRef.current) {
      return { sosEventId: activeSosIdRef.current };
    }
    sosInFlightRef.current = true;
    setSosSubmitting(true);
    const sosOpCacheKey = `pending_sos_op_dm_${meetupId ?? 'global'}`;
    if (!pendingSosOpIdRef.current) {
      const persisted = await readUserLocalJson<string>(currentUserId, sosOpCacheKey).catch(() => null);
      pendingSosOpIdRef.current = persisted || generateClientOperationId('sos_dm');
      await writeUserLocalJson(currentUserId, sosOpCacheKey, pendingSosOpIdRef.current).catch(() => undefined);
    }
    const clientOperationId = pendingSosOpIdRef.current;
    try {
      await safeNotification('error');
      const coords = await getCoords();

      try {
        setSosOfflineFailed(null);
        const res = await proximityApi.triggerSos({
          clientOperationId,
          ...(coords ? { lat: coords.lat, lng: coords.lng } : { locationUnavailable: true }),
          ...(meetupId ? { meetupId } : {}),
        });
        pendingSosOpIdRef.current = null;
        await removeUserLocalItem(currentUserId, sosOpCacheKey).catch(() => undefined);
        activeSosIdRef.current = res.sosEvent.id;
        setActiveSosId(res.sosEvent.id);
        syncControllerRef.current?.setActiveSosId(res.sosEvent.id);
        setSosTrackingUrl(res.liveTrackingUrl);
        setSosDeliveryState({
          deliveryStatus: res.deliveryStatus,
          alertDispatched: res.alertDispatched,
          locationUnavailable: !coords,
          dispatchedCount: res.dispatchedCount,
          failedCount: res.failedCount,
          failedRecipients: res.failedRecipients,
          ackAt: res.ackAt ?? null,
          emergencyNumber: res.emergencyNumber,
        });

        startSosLocationTimer(res.sosEvent.id);
        return { sosEventId: res.sosEvent.id };
      } catch (error) {
        if (isInactiveSosError(error)) {
          pendingSosOpIdRef.current = null;
          await removeUserLocalItem(currentUserId, sosOpCacheKey).catch(() => undefined);
          Alert.alert('SOS no longer active', 'Start a new SOS if you need help.');
          return {};
        }
        // Offline SMS Fallback — use unified confirmed trusted contacts cache only
        let recipient: string[] = [];
        try {
          const tcRes = await datingApi.getTrustedContacts();
          const { contacts: confirmed } = await syncConfirmedContactsCache(
            currentUserId,
            tcRes.contacts
          );
          recipient = confirmed.map((c) => c.phone).filter(Boolean);
        } catch {
          const cached = await readConfirmedContactsCache(currentUserId);
          recipient = cached.map((c) => c.phone).filter(Boolean);
        }
        const locationText = coords
          ? `My last GPS: https://maps.google.com/?q=${coords.lat},${coords.lng}`
          : 'Live GPS unavailable.';
        const body = `SOS ALERT from InstaDate! I may need help during my meetup with ${peerName ?? 'my date'} at ${venueName ?? 'our meetup spot'}. ${locationText}`;
        if (recipient.length > 0) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const SMS = require('expo-sms') as typeof import('expo-sms');
            const available = await SMS.isAvailableAsync();
            if (available) {
              const smsResult = await SMS.sendSMSAsync(recipient, body);
              if (smsResult.result === 'cancelled') {
                setSosOfflineFailed(
                  'SMS was cancelled and not sent. Tap Retry SOS or call emergency services.'
                );
                return {};
              }
              if (smsResult.result !== 'sent') {
                setSosOfflineFailed(
                  'SMS delivery could not be confirmed. Tap Retry SOS or call emergency services.'
                );
                return {};
              }
              return {};
            }
          } catch {
            // ExpoSMS native module unavailable; fallback to sms: deep link
          }
          const opened = await Linking.openURL(
            `sms:${recipient[0]}?body=${encodeURIComponent(body)}`
          )
            .then(() => true)
            .catch(() => false);
          if (!opened) {
            setSosOfflineFailed(
              'Unable to open SMS app while offline. Tap Retry SOS or call emergency services.'
            );
          } else {
            setSosOfflineFailed(
              'Opened SMS composer. Confirm sending in your SMS app, or tap Retry SOS when back online.'
            );
          }
        } else {
          setSosOfflineFailed(
            emergencyNumber
              ? `Offline and no confirmed trusted contact configured. Call ${emergencyNumber} directly if you need help.`
              : 'Offline and no confirmed trusted contact configured. Dial local emergency services directly if you need help.'
          );
        }
        return {};
      }
    } finally {
      sosInFlightRef.current = false;
      setSosSubmitting(false);
    }
  }, [currentUserId, emergencyNumber, getCoords, meetupId, peerName, startSosLocationTimer, venueName]);

  useEffect(() => {
    const controller = new DateModeCheckinSyncController({
      getMeetup: (id) => proximityApi.getMeetup(id),
      checkinMeetup: (id, status, cycleNumber) =>
        proximityApi.checkinMeetup(id, status, cycleNumber),
      onSosRequested: async () => {
        setNeedHelpPromptOpen(true);
      },
      onStateChange: (next) => {
        setActiveCycleNumber(next.activeCycleNumber);
        setCheckinMessage(next.checkinMessage);
        setReminderBanner(next.reminderBanner);
        setPendingRetryCheckin(next.pendingRetryStatus === 'ALL_GOOD');
        setCheckinError(next.lastCheckinError);
        if (next.venueName) {
          setSyncedVenueName(next.venueName);
        }
        if (next.partnerUserId) {
          setPartnerUserId(next.partnerUserId);
        }
        if (next.startedAt) {
          const parsed = Date.parse(next.startedAt);
          if (Number.isFinite(parsed)) {
            setStartedAtMs(parsed);
          }
        }
        if (next.nextCheckinAt) {
          const parsedDue = Date.parse(next.nextCheckinAt);
          if (Number.isFinite(parsedDue)) {
            setNextCheckinAtMs(parsedDue);
          }
        }
        if (next.meetupStatus === 'COMPLETED') {
          setPartnerEndedDate(true);
        }
        activeSosIdRef.current = next.activeSosId;
        setActiveSosId(next.activeSosId);
      },
    });
    syncControllerRef.current = controller;
    controller.setSession(meetupId ?? null, currentUserId);

    if (!meetupId) {
      return () => {
        controller.dispose();
        syncControllerRef.current = null;
      };
    }

    void controller.refreshAuthoritativeState();
    void proximityApi
      .getActiveSos('DATE_MODE')
      .then(async (res) => {
        if (disposed) return;
        const restored =
          res.activeSos.find((s) => s.meetupId === meetupId) ?? null;
        if (!restored) return;
        if (await hasPendingSosCancel(currentUserId, restored.id)) {
          if (disposed) return;
          activeSosIdRef.current = null;
          setActiveSosId(null);
          controller.setActiveSosId(null);
          setPendingCancelSosId(restored.id);
          return;
        }
        if (disposed) return;
        setPendingCancelSosId(null);
        activeSosIdRef.current = restored.id;
        setActiveSosId(restored.id);
        controller.setActiveSosId(restored.id);
        setSosTrackingUrl(restored.liveTrackingUrl ?? null);
        setSosDeliveryState({
          deliveryStatus: restored.deliveryStatus ?? 'DEV_LOGGED',
          alertDispatched: (restored.dispatchedCount ?? 0) > 0,
          locationUnavailable: Boolean(restored.locationUnavailable),
          dispatchedCount: restored.dispatchedCount,
          failedCount: restored.failedCount,
          failedRecipients: restored.failedRecipients,
          ackAt: restored.ackAt ?? null,
          emergencyNumber: restored.emergencyNumber ?? null,
        });
        startSosLocationTimer(restored.id);
      })
      .catch(() => {});

    let disposed = false;
    let attachedSocket: Awaited<ReturnType<typeof getConnectedSocket>> = null;
    const onCheckinDue = (payload: CheckinDueSocketPayload) => {
      void controller.handleSocketCheckinDue(payload);
    };
    const onCheckinReminder = (payload: CheckinReminderSocketPayload) => {
      controller.handleSocketCheckinReminder(payload);
    };
    const onMeetupEnded = (payload: { meetupId?: string }) => {
      if (payload.meetupId === meetupId) {
        setPartnerEndedDate(true);
        void controller.refreshAuthoritativeState();
      }
    };
    const onReconnect = () => {
      void controller.handleSocketReconnect();
    };

    void getConnectedSocket().then((sock) => {
      if (disposed || !sock) return;
      attachedSocket = sock;
      sock.on('meetup_checkin_due', onCheckinDue);
      sock.on('meetup_checkin_reminder', onCheckinReminder);
      sock.on('meetup_ended', onMeetupEnded);
      sock.on('connect', onReconnect);
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void controller.handleAppForeground();
      }
    });

    return () => {
      disposed = true;
      appStateSub.remove();
      if (attachedSocket) {
        attachedSocket.off('meetup_checkin_due', onCheckinDue);
        attachedSocket.off('meetup_checkin_reminder', onCheckinReminder);
        attachedSocket.off('meetup_ended', onMeetupEnded);
        attachedSocket.off('connect', onReconnect);
      }
      controller.dispose();
      if (syncControllerRef.current === controller) {
        syncControllerRef.current = null;
      }
    };
  }, [currentUserId, meetupId, startSosLocationTimer, triggerSosWithOfflineFallback]);

  useFocusEffect(
    useCallback(() => {
      void syncControllerRef.current?.refreshAuthoritativeState();
    }, [])
  );

  const startHold = () => {
    void safeImpact('heavy');
    holdProgress.value = reducedMotion
      ? 1
      : withTiming(1, { duration: HOLD_DURATION_MS });
    holdTimerRef.current = setTimeout(() => {
      void triggerSosWithOfflineFallback();
    }, HOLD_DURATION_MS);
  };

  const cancelHold = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdProgress.value = withTiming(0, { duration: 150 });
  };

  const handleCheckin = async (status: 'ALL_GOOD' | 'NEED_HELP') => {
    const controller = syncControllerRef.current;
    if (!meetupId || !controller) return;
    if (status === 'NEED_HELP') {
      await controller.submitNeedHelp();
      return;
    }
    const result = await controller.submitAllGood();
    if (!result.ok) {
      if (result.reason === 'STALE_CYCLE') {
        Alert.alert(
          'New check-in cycle active',
          'A new safety check-in cycle is active. Please confirm again if you are all good.'
        );
      } else if (result.reason === 'STATE_UNAVAILABLE') {
        Alert.alert(
          'Syncing check-in',
          'Could not verify the current check-in cycle yet. Please try again.'
        );
      } else if (result.reason === 'ERROR') {
        Alert.alert(
          'Check-in failed',
          result.error instanceof Error ? result.error.message : 'Please try again.'
        );
      }
    }
  };

  const handleRetrySosDelivery = async () => {
    if (!activeSosId || retryingSos) return;
    setRetryingSos(true);
    try {
      const res = await proximityApi.retrySos(activeSosId);
      setSosDeliveryState((prev) => ({
        deliveryStatus: res.deliveryStatus,
        alertDispatched: res.alertDispatched,
        locationUnavailable: prev?.locationUnavailable ?? false,
        dispatchedCount: res.dispatchedCount,
        failedCount: res.failedCount,
        failedRecipients: res.failedRecipients,
        ackAt: res.ackAt ?? null,
        emergencyNumber: res.emergencyNumber,
      }));
    } catch (err) {
      Alert.alert(
        'Retry Failed',
        err instanceof Error ? err.message : 'Unable to retry SOS alert.'
      );
    } finally {
      setRetryingSos(false);
    }
  };

  const handleCancelSos = async () => {
    if (sosLocationTimerRef.current) {
      clearInterval(sosLocationTimerRef.current);
      sosLocationTimerRef.current = null;
    }
    const targetSosId = activeSosId;
    try {
      if (targetSosId) {
        await proximityApi.cancelSos(targetSosId);
      }
      activeSosIdRef.current = null;
      setActiveSosId(null);
      syncControllerRef.current?.setActiveSosId(null);
      setSosTrackingUrl(null);
      setSosDeliveryState(null);
    } catch {
      let persisted = true;
      if (targetSosId) {
        persisted = await queuePendingSosCancel(currentUserId, targetSosId);
      }
      if (!persisted) {
        Alert.alert(
          'Cancellation Failed to Save',
          'Could not reach server and device storage failed. Server tracking may still be active — please retry.'
        );
        return;
      }
      activeSosIdRef.current = null;
      setActiveSosId(null);
      syncControllerRef.current?.setActiveSosId(null);
      setSosTrackingUrl(null);
      setSosDeliveryState(null);
      Alert.alert(
        'SOS Stopped Locally',
        'Location sharing stopped locally. Server cancellation is queued and will sync when back online.'
      );
    }
  };

  const handleEndDate = async (reachedHome: boolean) => {
    if (!meetupId || endingMeetup) return;
    setSelectedReachedHome(reachedHome);
    setEndDateError(null);
    setEndingMeetup(true);
    try {
      const res = await proximityApi.endMeetup(meetupId, {
        reachedHomeSafely: reachedHome,
        notifyEmergencyContact: reachedHome ? notifyContactOnEnd : false,
      });
      if (res.safeHomeDeliveryStatus && res.safeHomeDeliveryStatus !== 'NOT_REQUESTED') {
        setSafeHomeResult({
          status: res.safeHomeDeliveryStatus,
          deliveredCount: res.safeHomeDeliveredCount ?? 0,
          failedCount: res.safeHomeFailedCount ?? 0,
        });
      } else if (reachedHome && notifyContactOnEnd) {
        setSafeHomeResult({
          status: res.emergencyContactNotified ? 'SENT' : 'FAILED',
          deliveredCount: res.emergencyContactNotified ? 1 : 0,
          failedCount: res.emergencyContactNotified ? 0 : 1,
        });
      }
      setEndModalOpen(false);
      setDateEnded(true);
    } catch (err) {
      setEndDateError(
        err instanceof Error ? err.message : 'Could not end date. Please retry.'
      );
    } finally {
      setEndingMeetup(false);
    }
  };

  const openVenueMaps = () => {
    const parsedLat = lat ? Number(lat) : NaN;
    const parsedLng = lng ? Number(lng) : NaN;
    if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
      const url =
        Platform.OS === 'ios'
          ? `maps://?q=${encodeURIComponent(venueName ?? 'Meetup')}&ll=${parsedLat},${parsedLng}`
          : `https://maps.google.com/?q=${parsedLat},${parsedLng}`;
      void Linking.openURL(url);
      return;
    }
    if (venueName) {
      const url = `https://maps.google.com/?q=${encodeURIComponent(venueName)}`;
      void Linking.openURL(url);
      return;
    }
    Alert.alert('Venue location unavailable', 'No venue coordinates or name were provided.');
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={{ flex: 1 }}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scrollBody}>
          <ResponsiveContainer style={{ gap: 14 }}>
          {/* Header */}
          <SurfaceCard style={styles.headerCard}>
            <View style={styles.liveRow}>
              <View style={styles.redDot} />
              <Text style={styles.liveLabel}>
                {dateEnded || partnerEndedDate ? 'DATE ENDED' : 'DATE MODE ACTIVE'}
              </Text>
            </View>
            <Text style={styles.title}>Date with {peerName ?? 'Match'}</Text>
            <Text style={styles.metaText} testID="datemode-elapsed-meta">
              Started {elapsedMin} min ago · {syncedVenueName ?? venueName ?? 'Venue details unavailable'}
            </Text>
            <Pressable onPress={openVenueMaps} style={styles.mapsChip}>
              <Text style={styles.mapsChipText}>Open in Maps</Text>
            </Pressable>
          </SurfaceCard>

          {partnerEndedDate && !dateEnded ? (
            <SurfaceCard style={styles.sosCard}>
              <Text style={styles.sosHeading} testID="datemode-partner-ended-banner">
                Your date ended the meetup
              </Text>
              <Text style={styles.sosSub}>
                Check-in prompts have stopped. Your emergency SOS tools remain available if you still need help.
              </Text>
            </SurfaceCard>
          ) : null}

          {dateEnded ? (
            <SurfaceCard style={styles.checkinCard} delayMs={40}>
              <Text style={styles.checkinTitle} testID="datemode-ended-screen">
                Date Ended
              </Text>
              <Text style={styles.sosSub}>
                {selectedReachedHome
                  ? 'Glad you reached home safely.'
                  : 'Date Mode ended. Stay safe and reach out if you need anything.'}
              </Text>
              {safeHomeResult ? (
                <View
                  testID="datemode-safehome-status"
                  style={{
                    marginTop: 8,
                    padding: 10,
                    borderRadius: 10,
                    backgroundColor:
                      safeHomeResult.status === 'SENT' ? '#ECFDF5' : '#FEF2F2',
                    gap: 6,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: fonts.semiBold,
                      fontSize: 13,
                      color:
                        safeHomeResult.status === 'SENT' ? '#065F46' : '#991B1B',
                    }}
                  >
                    {safeHomeResult.status === 'SENT'
                      ? `Safe-home alert sent to ${safeHomeResult.deliveredCount || 1} confirmed contact(s).`
                      : safeHomeResult.status === 'PARTIAL'
                        ? `Safe-home alert sent to ${safeHomeResult.deliveredCount} contact(s), failed for ${safeHomeResult.failedCount}. Retry to notify remaining contacts.`
                        : safeHomeResult.status === 'NO_CONFIRMED_CONTACTS'
                          ? 'No confirmed trusted contacts available for safe-home alert.'
                          : safeHomeResult.status === 'DEV_LOGGED'
                            ? 'Safe-home alert logged in development mode (not delivered to external SMS).'
                            : 'Safe-home alert could not be delivered. Please retry or contact your trusted person directly.'}
                  </Text>
                  {(safeHomeResult.status === 'PARTIAL' ||
                    safeHomeResult.status === 'FAILED' ||
                    safeHomeResult.status === 'PROVIDER_UNCONFIGURED') ? (
                    <Pressable
                      onPress={() => void handleEndDate(true)}
                      disabled={endingMeetup}
                      style={styles.allGoodBtn}
                      testID="datemode-safehome-retry-btn"
                    >
                      <Text style={styles.allGoodText}>
                        {endingMeetup ? 'Retrying...' : 'Retry Safe-Home Alert'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              <View style={{ gap: 10, marginTop: 10 }}>
                <Pressable
                  onPress={() =>
                    router.push(
                      `/date-feedback?dateId=${encodeURIComponent(dateId ?? '')}&meetupId=${encodeURIComponent(meetupId ?? '')}${partnerUserId ? `&partnerId=${encodeURIComponent(partnerUserId)}` : ''}${peerName ? `&peerName=${encodeURIComponent(peerName)}` : ''}` as never
                    )
                  }
                  style={styles.allGoodBtn}
                  testID="datemode-feedback-btn"
                >
                  <Text style={styles.allGoodText}>Leave Private Feedback</Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    router.push(
                      `/safety-center${partnerUserId ? `?reportUserId=${encodeURIComponent(partnerUserId)}${peerName ? `&reportPeerName=${encodeURIComponent(peerName)}` : ''}` : ''}` as never
                    )
                  }
                  style={styles.needHelpBtn}
                  testID="datemode-ended-report-btn"
                >
                  <Text style={styles.needHelpText}>Report Partner</Text>
                </Pressable>
                <Pressable
                  onPress={() => router.replace('/(tabs)')}
                  style={styles.cancelLink}
                  testID="datemode-ended-skip-btn"
                >
                  <Text style={styles.cancelLinkText}>Skip / Done</Text>
                </Pressable>
              </View>
            </SurfaceCard>
          ) : null}

          {/* 20-Minute Safety Check-In */}
          {!dateEnded && !partnerEndedDate ? (
          <SurfaceCard style={styles.checkinCard} delayMs={60}>
            {(() => {
              const isCheckinDue =
                Boolean(reminderBanner) ||
                Boolean(pendingRetryCheckin) ||
                (nextCheckinAtMs !== null && nowMs >= nextCheckinAtMs);
              const minsUntilCheckin =
                nextCheckinAtMs !== null
                  ? Math.max(0, Math.ceil((nextCheckinAtMs - nowMs) / 60_000))
                  : null;
              return (
                <>
                  <Text style={styles.checkinTitle}>
                    {activeCycleNumber === null
                      ? 'Safety check-in: syncing...'
                      : isCheckinDue
                        ? `Safety check-in (Cycle ${activeCycleNumber}): all good?`
                        : minsUntilCheckin !== null
                          ? `Next safety check-in in ${minsUntilCheckin} min`
                          : `Safety check-in (Cycle ${activeCycleNumber}) scheduled`}
                  </Text>
                  {reminderBanner ? (
                    <Text style={[styles.sosSub, { color: '#B91C1C', marginBottom: 8 }]} testID="datemode-checkin-reminder-banner">
                      {reminderBanner}
                    </Text>
                  ) : null}
                  {isCheckinDue ? (
                    <View style={styles.checkinRow} testID="datemode-checkin-prompt">
                      <AnimatedPressable
                        onPress={() => void handleCheckin('ALL_GOOD')}
                        style={styles.allGoodBtn}
                        testID="datemode-checkin-allgood-btn"
                      >
                        <Text style={styles.allGoodText}>Yes, all good</Text>
                      </AnimatedPressable>
                      <AnimatedPressable
                        onPress={() => setFakeCallOpen(true)}
                        style={styles.mapsChip}
                        testID="datemode-checkin-fakecall-btn"
                      >
                        <Text style={styles.mapsChipText}>Fake call</Text>
                      </AnimatedPressable>
                      <AnimatedPressable
                        onPress={() => void handleCheckin('NEED_HELP')}
                        style={styles.needHelpBtn}
                        testID="datemode-checkin-needhelp-btn"
                      >
                        <Text style={styles.needHelpText}>Need help</Text>
                      </AnimatedPressable>
                    </View>
                  ) : (
                    <Text style={styles.sosSub} testID="datemode-checkin-countdown">
                      Check-in prompt will open automatically when due.
                    </Text>
                  )}
                  {pendingRetryCheckin && checkinError ? (
                    <View style={{ marginTop: 8, gap: 6 }}>
                      <Text style={[styles.sosSub, { color: '#B91C1C' }]}>{checkinError}</Text>
                      <Pressable
                        onPress={() => void handleCheckin('ALL_GOOD')}
                        style={styles.allGoodBtn}
                        testID="datemode-checkin-retry-btn"
                      >
                        <Text style={styles.allGoodText}>Retry Check-In</Text>
                      </Pressable>
                    </View>
                  ) : null}
                  {checkinMessage ? (
                    <Text style={styles.checkinSaved}>{checkinMessage}</Text>
                  ) : null}
                </>
              );
            })()}
          </SurfaceCard>
          ) : null}

          {pendingCancelSosId && !activeSosId ? (
            <SurfaceCard style={styles.sosCard}>
              <Text style={styles.sosHeading} testID="datemode-sos-pending-cancel-card">
                SOS Cancellation Pending Sync
              </Text>
              <Text style={styles.sosSub}>
                Location sharing is stopped locally. Waiting for server confirmation.
              </Text>
              <Pressable
                onPress={async () => {
                  try {
                    await proximityApi.cancelSos(pendingCancelSosId);
                    await clearPendingSosCancel(currentUserId, pendingCancelSosId);
                    setPendingCancelSosId(null);
                  } catch {
                    Alert.alert('Still Offline', 'Will retry automatically when connected.');
                  }
                }}
                style={styles.call112Btn}
                testID="datemode-sos-pending-cancel-retry-btn"
              >
                <Text style={styles.call112Text}>Retry Server Cancel</Text>
              </Pressable>
            </SurfaceCard>
          ) : null}

          {/* Press-and-Hold SOS */}
          <View style={styles.sosCard}>
            <Text style={styles.sosHeading}>Emergency SOS</Text>
            <Text style={styles.sosSub}>
              Press and hold for 2.5 seconds to alert your emergency contact
              with live location (falls back to offline SMS if needed).
            </Text>

            <Pressable
              onPressIn={startHold}
              onPressOut={cancelHold}
              style={styles.sosButtonWrap}
            >
              <Svg width={150} height={150}>
                <Circle
                  cx={75}
                  cy={75}
                  r={SOS_RADIUS}
                  stroke="#FECACA"
                  strokeWidth={8}
                  fill="#DC2626"
                />
                <AnimatedCircle
                  cx={75}
                  cy={75}
                  r={SOS_RADIUS}
                  stroke="#FFFFFF"
                  strokeWidth={8}
                  fill="none"
                  strokeDasharray={SOS_CIRCUMFERENCE}
                  animatedProps={ringProps}
                  rotation="-90"
                  origin="75, 75"
                />
              </Svg>
              <View style={styles.sosLabelOverlay}>
                <Text style={styles.sosLabel}>HOLD SOS</Text>
                <Text style={styles.sosLabelSmall}>2.5s</Text>
              </View>
            </Pressable>
          </View>

          {/* Fake Call & End Date */}
          <View style={styles.bottomTools}>
            <AnimatedPressable
              onPress={() => setFakeCallOpen(true)}
              style={styles.fakeCallBtn}
              testID="datemode-fakecall-btn"
            >
              <Text style={styles.fakeCallText}>Fake Call (Discreet Exit)</Text>
            </AnimatedPressable>

            <AnimatedPressable
              onPress={() => setEndModalOpen(true)}
              style={styles.endDateBtn}
            >
              <Text style={styles.endDateText}>End Date & Check Home</Text>
            </AnimatedPressable>
          </View>
          </ResponsiveContainer>
        </ScrollView>

        {/* Active SOS Screen Modal */}
        <Modal visible={Boolean(activeSosId || sosOfflineFailed || sosSubmitting)} animationType="slide">
          {(() => {
            if (sosSubmitting && !activeSosId && !sosOfflineFailed) {
              const pendingFeedback = formatSosDeliveryFeedback({
                deliveryStatus: 'PENDING',
                alertDispatched: false,
                locationUnavailable: false,
                emergencyNumber,
              });
              return (
                <View style={styles.activeSosScreen} testID="datemode-sos-pending-screen">
                  <Text style={styles.activeSosBadge}>SUBMITTING SOS</Text>
                  <Text style={styles.activeSosTitle}>{pendingFeedback.title}</Text>
                  <Text style={styles.activeSosBody}>{pendingFeedback.body}</Text>
                  <Pressable
                    onPress={handleCallEmergency}
                    style={styles.call112Btn}
                    testID="datemode-call-emergency-btn"
                  >
                    <Text style={styles.call112Text}>
                      {emergencyNumber
                        ? `Call ${emergencyNumber} Emergency`
                        : 'Dial Local Emergency Services'}
                    </Text>
                  </Pressable>
                </View>
              );
            }
            if (!activeSosId && sosOfflineFailed) {
              return (
                <View style={styles.activeSosScreen} testID="datemode-sos-failed-screen">
                  <Text style={styles.activeSosBadge}>SOS DELIVERY FAILED</Text>
                  <Text style={styles.activeSosTitle}>Alert Not Confirmed</Text>
                  <Text style={styles.activeSosBody}>{sosOfflineFailed}</Text>

                  <Pressable
                    onPress={() => void triggerSosWithOfflineFallback()}
                    style={styles.call112Btn}
                    testID="datemode-sos-retry-btn"
                  >
                    <Text style={styles.call112Text}>Retry SOS Alert</Text>
                  </Pressable>

                  <Pressable
                    onPress={handleCallEmergency}
                    style={styles.call112Btn}
                    testID="datemode-call-emergency-btn"
                  >
                    <Text style={styles.call112Text}>
                      {emergencyNumber
                        ? `Call ${emergencyNumber} Emergency`
                        : 'Dial Local Emergency Services'}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setSosOfflineFailed(null)}
                    style={styles.safeCancelBtn}
                  >
                    <Text style={styles.safeCancelText}>Dismiss</Text>
                  </Pressable>
                </View>
              );
            }
            const feedback = sosDeliveryState
              ? formatSosDeliveryFeedback(sosDeliveryState)
              : formatSosDeliveryFeedback({
                  deliveryStatus: 'PROVIDER_FAILED',
                  alertDispatched: false,
                  locationUnavailable: true,
                  emergencyNumber,
                });
            return (
              <View style={styles.activeSosScreen}>
                <Text style={styles.activeSosBadge}>EMERGENCY SOS ACTIVE</Text>
                <Text style={styles.activeSosTitle}>{feedback.title}</Text>
                <Text style={styles.activeSosBody}>{feedback.body}</Text>
                {sosTrackingUrl ? (
                  <Text style={styles.trackingUrl}>{sosTrackingUrl}</Text>
                ) : null}

                {(sosDeliveryState?.deliveryStatus === 'PENDING' ||
                  sosDeliveryState?.deliveryStatus === 'PROVIDER_FAILED' ||
                  sosDeliveryState?.deliveryStatus === 'PARTIAL' ||
                  sosDeliveryState?.deliveryStatus === 'PROVIDER_UNCONFIGURED') && (
                  <>
                    <Pressable
                      onPress={() => void handleRetrySosDelivery()}
                      disabled={retryingSos}
                      style={styles.call112Btn}
                      testID="datemode-sos-retry-btn"
                    >
                      <Text style={styles.call112Text}>
                        {retryingSos ? 'Retrying...' : sosDeliveryState.deliveryStatus === 'PENDING' ? 'Check Delivery' : 'Retry Failed Recipients'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={async () => {
                        const coords = await getCoords();
                        let recipient: string[] = [];
                        try {
                          const tcRes = await datingApi.getTrustedContacts();
                          const { contacts: confirmed } = await syncConfirmedContactsCache(
                            currentUserId,
                            tcRes.contacts
                          );
                          recipient = selectFallbackRecipientPhones({
                            confirmedContacts: confirmed,
                            failedRecipients: sosDeliveryState?.failedRecipients,
                            restrictToFailed: true,
                          });
                        } catch {
                          const cached = await readConfirmedContactsCache(currentUserId);
                          recipient = selectFallbackRecipientPhones({
                            confirmedContacts: cached,
                            failedRecipients: sosDeliveryState?.failedRecipients,
                            restrictToFailed: true,
                          });
                        }
                        if (recipient.length === 0) {
                          Alert.alert(
                            'No Confirmed Contacts',
                            'No confirmed trusted contacts are available for SMS fallback.'
                          );
                          return;
                        }
                        const locText = coords
                          ? `My last GPS: https://maps.google.com/?q=${coords.lat},${coords.lng}`
                          : 'Live GPS unavailable.';
                        const body = `SOS ALERT from InstaDate! I may need help during my meetup with ${peerName ?? 'my date'} at ${venueName ?? 'our meetup spot'}. ${locText}${sosTrackingUrl ? ` Live link: ${sosTrackingUrl}` : ''}`;
                        try {
                          // eslint-disable-next-line @typescript-eslint/no-require-imports
                          const SMS = require('expo-sms') as typeof import('expo-sms');
                          if (await SMS.isAvailableAsync()) {
                            const r = await SMS.sendSMSAsync(recipient, body);
                            if (r.result === 'sent') {
                              Alert.alert('SMS Sent', 'Fallback SMS sent to confirmed contacts.');
                            }
                            return;
                          }
                        } catch {
                          // Fall back to sms: deep link
                        }
                        await Linking.openURL(
                          `sms:${recipient[0]}?body=${encodeURIComponent(body)}`
                        ).catch(() => {
                          Alert.alert('SMS Unavailable', 'Could not open SMS composer.');
                        });
                      }}
                      style={styles.call112Btn}
                      testID="datemode-sos-provider-sms-btn"
                    >
                      <Text style={styles.call112Text}>Send SMS Fallback</Text>
                    </Pressable>
                  </>
                )}

                <Pressable
                  onPress={handleCallEmergency}
                  style={styles.call112Btn}
                  testID="datemode-call-emergency-btn"
                >
                  <Text style={styles.call112Text}>
                    {emergencyNumber ? `Call ${emergencyNumber} Emergency` : 'Dial Local Emergency Services'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void handleCancelSos()}
                  style={styles.safeCancelBtn}
                >
                  <Text style={styles.safeCancelText}>
                    I&apos;m safe / False alarm
                  </Text>
                </Pressable>
              </View>
            );
          })()}
        </Modal>

        {/* Deliberate Need Help -> SOS Assistance Prompt */}
        <Modal
          visible={needHelpPromptOpen && !activeSosId}
          transparent
          animationType="fade"
          onRequestClose={() => setNeedHelpPromptOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.endModalCard} testID="datemode-needhelp-prompt">
              <Text style={styles.endModalTitle}>Need help?</Text>
              <Text style={styles.sosSub}>
                Your check-in was recorded privately. Use the 2.5-second SOS hold on Date Mode to alert your confirmed trusted contacts, or call emergency services directly.
              </Text>
              <Pressable
                onPress={() => {
                  setNeedHelpPromptOpen(false);
                  handleCallEmergency();
                }}
                style={styles.call112Btn}
                testID="datemode-needhelp-call-btn"
              >
                <Text style={styles.call112Text}>
                  {emergencyNumber ? `Call ${emergencyNumber} Emergency` : 'Dial Local Emergency Services'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setNeedHelpPromptOpen(false)}
                style={styles.cancelLink}
                testID="datemode-needhelp-close-btn"
              >
                <Text style={styles.cancelLinkText}>Return to Date Mode (Hold SOS 2.5s)</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

        {/* Shared Local Fake Call Modal */}
        <FakeCallModal
          visible={fakeCallOpen}
          callerName={emergencyContact?.name ?? 'No Trusted Contact Configured'}
          onDismiss={() => setFakeCallOpen(false)}
        />

        {/* End Date Flow Modal */}
        <Modal
          visible={endModalOpen}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!endingMeetup) setEndModalOpen(false);
          }}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.endModalCard} testID="end-date-modal">
              <Text style={styles.endModalTitle}>End Date</Text>
              <Text style={styles.sosSub}>
                Choose whether you have reached home safely or are leaving the date early.
              </Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>
                  Notify confirmed trusted contacts if I&apos;m home safely
                </Text>
                <Switch
                  value={notifyContactOnEnd}
                  onValueChange={setNotifyContactOnEnd}
                  testID="end-date-notify-switch"
                />
              </View>

              {endDateError ? (
                <View style={{ gap: 6, marginVertical: 6 }}>
                  <Text style={[styles.sosSub, { color: '#B91C1C' }]} testID="end-date-error-text">
                    {endDateError}
                  </Text>
                  <Pressable
                    onPress={() => void handleEndDate(selectedReachedHome ?? false)}
                    disabled={endingMeetup}
                    style={styles.finishBtn}
                    testID="end-date-retry-btn"
                  >
                    <Text style={styles.finishBtnText}>
                      {endingMeetup ? 'Retrying...' : 'Retry End Date'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              <Pressable
                onPress={() => void handleEndDate(true)}
                disabled={endingMeetup}
                style={styles.finishBtn}
                testID="end-date-reached-home-btn"
              >
                <Text style={styles.finishBtnText}>
                  {endingMeetup && selectedReachedHome === true
                    ? 'Ending...'
                    : "Yes, I'm home safely"}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void handleEndDate(false)}
                disabled={endingMeetup}
                style={[styles.finishBtn, { backgroundColor: '#374151', marginTop: 8 }]}
                testID="end-date-leave-btn"
              >
                <Text style={styles.finishBtnText}>
                  {endingMeetup && selectedReachedHome === false
                    ? 'Leaving...'
                    : 'Leave date (not home yet)'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setEndModalOpen(false);
                  router.push(
                    `/safety-center${partnerUserId ? `?reportUserId=${encodeURIComponent(partnerUserId)}${peerName ? `&reportPeerName=${encodeURIComponent(peerName)}` : ''}` : ''}` as never
                  );
                }}
                style={[styles.cancelLink, { marginTop: 8 }]}
                testID="end-date-report-btn"
              >
                <Text style={[styles.cancelLinkText, { color: '#DC2626' }]}>
                  Report partner privately
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setEndDateError(null);
                  setEndModalOpen(false);
                }}
                style={styles.cancelLink}
                testID="end-date-back-btn"
              >
                <Text style={styles.cancelLinkText}>Back to Date Mode</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollBody: { padding: 18, gap: 14, paddingBottom: 32 },
  headerCard: {
    backgroundColor: '#FEF2F2',
    borderRadius: radii.card,
    padding: 18,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  redDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' },
  liveLabel: { fontFamily: fonts.extraBold, fontSize: 11, color: '#DC2626' },
  title: { fontFamily: fonts.extraBold, fontSize: 22, color: colors.brandPrimary },
  metaText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  mapsChip: {
    marginTop: 10,
    alignSelf: 'flex-start',
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  mapsChipText: { fontFamily: fonts.bold, fontSize: 12, color: '#B91C1C' },
  checkinCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderSheet,
  },
  checkinTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.brandPrimary,
    marginBottom: 12,
  },
  checkinRow: { flexDirection: 'row', gap: 10 },
  allGoodBtn: {
    flex: 1,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  allGoodText: { fontFamily: fonts.extraBold, fontSize: 14, color: '#15803D' },
  needHelpBtn: {
    flex: 1,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  needHelpText: { fontFamily: fonts.extraBold, fontSize: 14, color: '#B91C1C' },
  checkinSaved: {
    marginTop: 10,
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#15803D',
  },
  sosCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  sosHeading: { fontFamily: fonts.extraBold, fontSize: 18, color: '#B91C1C' },
  sosSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  sosButtonWrap: {
    width: 150,
    height: 150,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sosLabelOverlay: { position: 'absolute', alignItems: 'center' },
  sosLabel: { fontFamily: fonts.extraBold, fontSize: 16, color: '#FFFFFF' },
  sosLabelSmall: { fontFamily: fonts.bold, fontSize: 12, color: '#FEE2E2' },
  bottomTools: { gap: 10 },
  fakeCallBtn: {
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderInput,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fakeCallText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  endDateBtn: {
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  endDateText: { fontFamily: fonts.extraBold, fontSize: 14, color: colors.white },
  activeSosScreen: {
    flex: 1,
    backgroundColor: '#991B1B',
    padding: 24,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  activeSosBadge: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: '#FEE2E2',
    letterSpacing: 1,
  },
  activeSosTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  activeSosBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: '#FEE2E2',
    textAlign: 'center',
  },
  trackingUrl: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  call112Btn: {
    width: '100%',
    height: 52,
    borderRadius: radii.pill,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  call112Text: { fontFamily: fonts.extraBold, fontSize: 16, color: '#991B1B' },
  safeCancelBtn: {
    width: '100%',
    height: 48,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  safeCancelText: { fontFamily: fonts.bold, fontSize: 15, color: '#FFFFFF' },
  fakeCallScreen: {
    flex: 1,
    backgroundColor: '#111827',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  fakeCallTop: { fontFamily: fonts.regular, fontSize: 15, color: '#9CA3AF' },
  fakeCallerName: {
    fontFamily: fonts.extraBold,
    fontSize: 34,
    color: '#FFFFFF',
    marginTop: 10,
  },
  fakeCallSub: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: '#D1D5DB',
    marginBottom: 80,
  },
  fakeCallActions: { flexDirection: 'row', gap: 40 },
  declineCallBtn: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
  },
  acceptCallBtn: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#16A34A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  callActionText: { fontFamily: fonts.bold, fontSize: 14, color: '#FFFFFF' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.backdropModal,
    justifyContent: 'center',
    padding: 20,
  },
  endModalCard: {
    backgroundColor: colors.white,
    borderRadius: radii.modal,
    padding: 22,
    gap: 12,
  },
  endModalTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.brandPrimary,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  switchLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textSecondary,
    flex: 1,
  },
  finishBtn: {
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: '#15803D',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
  },
  finishBtnText: { fontFamily: fonts.extraBold, fontSize: 15, color: '#FFFFFF' },
  cancelLink: { alignItems: 'center', paddingVertical: 8 },
  cancelLinkText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textMuted },
});
