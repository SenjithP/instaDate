import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  Vibration,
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
import { AnimatedPressable } from '../../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../../components/ui/ResponsiveContainer';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useDiscovery } from '../../context/DiscoveryContext';
import { getLastKnownDiscoveryCoords } from '../../services/backgroundDiscovery';
import { proximityApi } from '../../services/proximityApi';
import { colors, fonts, radii } from '../../theme/tokens';
import { safeImpact, safeNotification } from '../../utils/safeHaptics';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const SOS_RADIUS = 62;
const SOS_CIRCUMFERENCE = 2 * Math.PI * SOS_RADIUS;
const HOLD_DURATION_MS = 2500;

export default function ActiveDateModeRoute() {
  const { meetupId, peerName, venueName, lat, lng } = useLocalSearchParams<{
    meetupId: string;
    peerName?: string;
    venueName?: string;
    lat?: string;
    lng?: string;
  }>();
  const { emergencyContact } = useDiscovery();
  const reducedMotion = useReducedMotion();

  const [elapsedMin, setElapsedMin] = useState(0);
  const [checkinMessage, setCheckinMessage] = useState<string | null>(null);
  const [activeSosId, setActiveSosId] = useState<string | null>(null);
  const [sosTrackingUrl, setSosTrackingUrl] = useState<string | null>(null);
  const [fakeCallOpen, setFakeCallOpen] = useState(false);
  const [endModalOpen, setEndModalOpen] = useState(false);
  const [notifyContactOnEnd, setNotifyContactOnEnd] = useState(true);
  const [feltSafe, setFeltSafe] = useState(true);
  const [wouldMeetAgain, setWouldMeetAgain] = useState(true);

  const holdProgress = useSharedValue(0);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sosLocationTimerRef = useRef<ReturnType<typeof setInterval> | null>(
    null
  );

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsedMin(Math.floor((Date.now() - startedAt) / 60_000));
    }, 15_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (sosLocationTimerRef.current) clearInterval(sosLocationTimerRef.current);
    };
  }, []);

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: SOS_CIRCUMFERENCE * (1 - holdProgress.value),
  }));

  const getCoords = useCallback(async () => {
    try {
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      return { lat: pos.coords.latitude, lng: pos.coords.longitude };
    } catch {
      const cached = getLastKnownDiscoveryCoords();
      return {
        lat: cached?.latitude ?? (lat ? Number(lat) : 12.9716),
        lng: cached?.longitude ?? (lng ? Number(lng) : 77.5946),
      };
    }
  }, [lat, lng]);

  const triggerSosWithOfflineFallback = useCallback(async () => {
    await safeNotification('error');
    const coords = await getCoords();

    try {
      const res = await proximityApi.triggerSos({
        lat: coords.lat,
        lng: coords.lng,
        ...(meetupId ? { meetupId } : {}),
      });
      setActiveSosId(res.sosEvent.id);
      setSosTrackingUrl(res.liveTrackingUrl);

      if (sosLocationTimerRef.current) clearInterval(sosLocationTimerRef.current);
      sosLocationTimerRef.current = setInterval(() => {
        void getCoords()
          .then((c) => proximityApi.updateSosLocation(res.sosEvent.id, c))
          .catch(() => {});
      }, 30_000);
    } catch {
      // Offline SMS Fallback
      const recipient = emergencyContact?.phone ? [emergencyContact.phone] : [];
      const mapsLink = `https://maps.google.com/?q=${coords.lat},${coords.lng}`;
      const body = `SOS ALERT from InstaDate! I may need help during my meetup with ${peerName ?? 'my date'} at ${venueName ?? 'our meetup spot'}. My last GPS: ${mapsLink}`;
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const SMS = require('expo-sms') as typeof import('expo-sms');
        const available = await SMS.isAvailableAsync();
        if (available) {
          await SMS.sendSMSAsync(recipient, body);
          return;
        }
      } catch {
        // ExpoSMS native module unavailable; fallback to sms: deep link
      }
      await Linking.openURL(
        `sms:${recipient[0] ?? ''}?body=${encodeURIComponent(body)}`
      ).catch(() => {});
    }
  }, [emergencyContact?.phone, getCoords, meetupId, peerName, venueName]);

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
    if (!meetupId) return;
    try {
      const res = await proximityApi.checkinMeetup(meetupId, status);
      if (status === 'ALL_GOOD') {
        setCheckinMessage('Checked in! Next reminder in 20 minutes.');
      } else if (res.sosRecommended) {
        await triggerSosWithOfflineFallback();
      }
    } catch (err) {
      Alert.alert(
        'Check-in failed',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const handleCancelSos = async () => {
    if (sosLocationTimerRef.current) {
      clearInterval(sosLocationTimerRef.current);
      sosLocationTimerRef.current = null;
    }
    try {
      if (activeSosId) {
        await proximityApi.cancelSos(activeSosId);
      }
      setActiveSosId(null);
      setSosTrackingUrl(null);
    } catch (err) {
      Alert.alert(
        'Could not cancel SOS',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const handleEndDate = async () => {
    if (!meetupId) return;
    try {
      await proximityApi.endMeetup(meetupId, {
        reachedHomeSafely: true,
        notifyEmergencyContact: notifyContactOnEnd,
        feltSafe,
        wouldMeetAgain,
      });
      setEndModalOpen(false);
      router.replace('/(tabs)');
    } catch (err) {
      Alert.alert(
        'Could not end date',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const openVenueMaps = () => {
    const vLat = lat ? Number(lat) : 12.9716;
    const vLng = lng ? Number(lng) : 77.5946;
    const url =
      Platform.OS === 'ios'
        ? `maps://?q=${encodeURIComponent(venueName ?? 'Meetup')}&ll=${vLat},${vLng}`
        : `https://maps.google.com/?q=${vLat},${vLng}`;
    void Linking.openURL(url);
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
              <Text style={styles.liveLabel}>DATE MODE ACTIVE</Text>
            </View>
            <Text style={styles.title}>Date with {peerName ?? 'Match'}</Text>
            <Text style={styles.metaText}>
              Started {elapsedMin} min ago · {venueName ?? 'Public Café'}
            </Text>
            <Pressable onPress={openVenueMaps} style={styles.mapsChip}>
              <Text style={styles.mapsChipText}>Open in Maps</Text>
            </Pressable>
          </SurfaceCard>

          {/* 20-Minute Safety Check-In */}
          <SurfaceCard style={styles.checkinCard} delayMs={60}>
            <Text style={styles.checkinTitle}>Safety check-in: all good?</Text>
            <View style={styles.checkinRow}>
              <AnimatedPressable
                onPress={() => void handleCheckin('ALL_GOOD')}
                style={styles.allGoodBtn}
              >
                <Text style={styles.allGoodText}>Yes, all good</Text>
              </AnimatedPressable>
              <AnimatedPressable
                onPress={() => void handleCheckin('NEED_HELP')}
                style={styles.needHelpBtn}
              >
                <Text style={styles.needHelpText}>Need help</Text>
              </AnimatedPressable>
            </View>
            {checkinMessage ? (
              <Text style={styles.checkinSaved}>{checkinMessage}</Text>
            ) : null}
          </SurfaceCard>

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
              onPress={() => {
                Vibration.vibrate([0, 400, 300, 400]);
                setFakeCallOpen(true);
              }}
              style={styles.fakeCallBtn}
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
        <Modal visible={Boolean(activeSosId)} animationType="slide">
          <View style={styles.activeSosScreen}>
            <Text style={styles.activeSosBadge}>EMERGENCY SOS ACTIVE</Text>
            <Text style={styles.activeSosTitle}>
              Live Location Sharing Active
            </Text>
            <Text style={styles.activeSosBody}>
              Your emergency contact has been notified with your live GPS
              tracking link. Updates are sent every 30 seconds.
            </Text>
            {sosTrackingUrl ? (
              <Text style={styles.trackingUrl}>{sosTrackingUrl}</Text>
            ) : null}

            <Pressable
              onPress={() => void Linking.openURL('tel:112')}
              style={styles.call112Btn}
            >
              <Text style={styles.call112Text}>Call 112 Emergency</Text>
            </Pressable>

            <Pressable
              onPress={() => void handleCancelSos()}
              style={styles.safeCancelBtn}
            >
              <Text style={styles.safeCancelText}>
                I'm safe / False alarm
              </Text>
            </Pressable>
          </View>
        </Modal>

        {/* Fake Call Modal */}
        <Modal visible={fakeCallOpen} animationType="fade">
          <View style={styles.fakeCallScreen}>
            <Text style={styles.fakeCallTop}>Incoming call...</Text>
            <Text style={styles.fakeCallerName}>
              {emergencyContact?.name ?? 'Mom'}
            </Text>
            <Text style={styles.fakeCallSub}>Mobile</Text>
            <View style={styles.fakeCallActions}>
              <Pressable
                onPress={() => {
                  Vibration.cancel();
                  setFakeCallOpen(false);
                }}
                style={styles.declineCallBtn}
              >
                <Text style={styles.callActionText}>Decline</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  Vibration.cancel();
                  setFakeCallOpen(false);
                }}
                style={styles.acceptCallBtn}
              >
                <Text style={styles.callActionText}>Accept</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

        {/* End Date Flow Modal */}
        <Modal visible={endModalOpen} transparent animationType="fade">
          <View style={styles.modalBackdrop}>
            <View style={styles.endModalCard}>
              <Text style={styles.endModalTitle}>Reached home safely?</Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>
                  Notify emergency contact I'm safe
                </Text>
                <Switch
                  value={notifyContactOnEnd}
                  onValueChange={setNotifyContactOnEnd}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Felt safe?</Text>
                <Switch value={feltSafe} onValueChange={setFeltSafe} />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Would meet again?</Text>
                <Switch
                  value={wouldMeetAgain}
                  onValueChange={setWouldMeetAgain}
                />
              </View>

              <Pressable
                onPress={() => void handleEndDate()}
                style={styles.finishBtn}
              >
                <Text style={styles.finishBtnText}>Yes, I'm home safely</Text>
              </Pressable>
              <Pressable
                onPress={() => setEndModalOpen(false)}
                style={styles.cancelLink}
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
