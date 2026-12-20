import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetInfo } from '@react-native-community/netinfo';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { ApiError } from '../services/apiClient';
import { datingApi, type DateInviteRecord } from '../services/datingApi';
import { getConnectedSocket } from '../services/socketClient';
import { useAuth } from '../context/AuthContext';
import { colors, fonts } from '../theme/tokens';
import { readUserLocalJson, removeUserLocalItem, writeUserLocalJson } from '../utils/localCache';

type ArrivalStatus = 'NONE' | 'EN_ROUTE' | 'ARRIVED' | 'CANCELLED';

interface PendingArrivalUpdate {
  status: ArrivalStatus;
  timestamp: number;
}

const PENDING_ARRIVAL_PREFIX = 'pending_arrival_';

function isPermanentArrivalError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (
    err.status === 400 ||
    err.status === 401 ||
    err.status === 403 ||
    err.status === 404 ||
    err.status === 409 ||
    err.status === 410
  ) {
    return true;
  }
  return (
    err.code === 'INVALID_DATE_STATUS' ||
    err.code === 'DATE_NOT_CONFIRMED' ||
    err.code === 'FORBIDDEN' ||
    err.code === 'NOT_FOUND' ||
    err.code === 'DATE_INVITE_NOT_FOUND' ||
    err.code === 'MATCH_NOT_FOUND' ||
    err.code === 'UNMATCHED' ||
    err.code === 'BLOCKED' ||
    err.code === 'USER_BLOCKED'
  );
}

export default function ArrivalStatusScreen() {
  const { dateId } = useLocalSearchParams<{ dateId?: string }>();
  const { user } = useAuth();
  const userId = user?.id;
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [permanentError, setPermanentError] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [details, setDetails] = useState<DateInviteRecord | null>(null);
  const [peerName, setPeerName] = useState('Your match');
  const [peerStatus, setPeerStatus] = useState<ArrivalStatus>('NONE');
  const [myStatus, setMyStatus] = useState<ArrivalStatus>('NONE');
  const [selectedStatus, setSelectedStatus] = useState<ArrivalStatus>('NONE');
  const [queuedStatus, setQueuedStatus] = useState<ArrivalStatus | null>(null);
  const inFlightRef = useRef(false);

  const netInfo = useNetInfo();
  const isOnline = netInfo.isConnected ?? true;

  const loadDetails = useCallback(async () => {
    if (!dateId || typeof dateId !== 'string' || !dateId.trim()) {
      setLoadError('Date identifier is missing. Please open Arrival Status from a confirmed date.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [res, persistedPending] = await Promise.all([
        datingApi.getDateDetails(dateId),
        readUserLocalJson<PendingArrivalUpdate>(userId, `${PENDING_ARRIVAL_PREFIX}${dateId}`),
      ]);
      setDetails(res.dateInvite);
      setPeerName(res.peer.name);

      const confirmedMine = res.myArrivalStatus ?? 'NONE';
      const confirmedPeer = res.peerArrivalStatus ?? 'NONE';
      setMyStatus(confirmedMine);
      setPeerStatus(confirmedPeer);

      // If the date is no longer confirmed/accepted, discard any stale queued update
      if (res.dateInvite.status !== 'ACCEPTED') {
        await removeUserLocalItem(userId, `${PENDING_ARRIVAL_PREFIX}${dateId}`);
        setQueuedStatus(null);
        setSelectedStatus(confirmedMine);
      } else if (persistedPending) {
        setQueuedStatus(persistedPending.status);
        setSelectedStatus(persistedPending.status);
      } else {
        setQueuedStatus(null);
        setSelectedStatus(confirmedMine);
      }
    } catch (err) {
      if (isPermanentArrivalError(err)) {
        await removeUserLocalItem(userId, `${PENDING_ARRIVAL_PREFIX}${dateId}`);
        setQueuedStatus(null);
        setPermanentError(true);
      }
      setLoadError(err instanceof Error ? err.message : 'Unable to load date details.');
    } finally {
      setLoading(false);
    }
  }, [dateId, userId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDetails();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDetails]);

  const submitStatusToServer = useCallback(
    async (statusToSend: ArrivalStatus) => {
      if (!dateId || inFlightRef.current) return;
      inFlightRef.current = true;
      setUpdating(true);
      setSubmitError(null);
      setPermanentError(false);
      const pendingKey = `${PENDING_ARRIVAL_PREFIX}${dateId}`;

      try {
        if (!isOnline) {
          const persisted = await writeUserLocalJson(userId, pendingKey, { status: statusToSend, timestamp: Date.now() });
          setQueuedStatus(statusToSend);
          setSubmitError(
            persisted
              ? 'Offline: update queued and will sync when connection is restored.'
              : 'Offline: queued in memory only (device storage unavailable). Keep this screen open or retry when online.'
          );
          return;
        }

        await datingApi.updateArrivalStatus(dateId, statusToSend);
        await removeUserLocalItem(userId, pendingKey);
        setQueuedStatus(null);
        setMyStatus(statusToSend);
        setSelectedStatus(statusToSend);
      } catch (err) {
        if (isPermanentArrivalError(err)) {
          await removeUserLocalItem(userId, pendingKey);
          setQueuedStatus(null);
          setPermanentError(true);
          setSubmitError(
            err instanceof Error
              ? err.message
              : 'This date can no longer accept arrival updates.'
          );
          return;
        }
        const persisted = await writeUserLocalJson(userId, pendingKey, { status: statusToSend, timestamp: Date.now() });
        setQueuedStatus(statusToSend);
        const baseMsg = err instanceof Error ? err.message : 'Unable to update arrival status.';
        setSubmitError(
          persisted
            ? `${baseMsg} Queued for retry.`
            : `${baseMsg} Queued in memory only (device storage unavailable).`
        );
      } finally {
        inFlightRef.current = false;
        setUpdating(false);
      }
    },
    [dateId, isOnline, userId]
  );

  // Flush queued update automatically when returning online
  useEffect(() => {
    if (isOnline && queuedStatus && !inFlightRef.current) {
      void submitStatusToServer(queuedStatus);
    }
  }, [isOnline, queuedStatus, submitStatusToServer]);

  useEffect(() => {
    let active = true;
    let socket: Awaited<ReturnType<typeof getConnectedSocket>> = null;
    let onArrivalUpdated:
      | ((data: {
          dateId: string;
          userId: string;
          status: ArrivalStatus;
          timestamp: string;
        }) => void)
      | null = null;
    let onReconnect: (() => void) | null = null;

    const setupSocket = async () => {
      const connected = await getConnectedSocket();
      if (!connected || !active) return;
      socket = connected;
      onArrivalUpdated = (data) => {
        if (data.dateId === dateId) {
          if (details && data.userId !== details.proposerId && data.userId !== details.recipientId) {
            return;
          }
          if (data.userId !== user?.id) {
            setPeerStatus(data.status);
          } else {
            setMyStatus(data.status);
          }
        }
      };
      onReconnect = () => {
        void loadDetails();
      };
      socket.on('arrival_status_updated', onArrivalUpdated);
      socket.on('connect', onReconnect);
    };

    void setupSocket();
    return () => {
      active = false;
      if (socket) {
        if (onArrivalUpdated) socket.off('arrival_status_updated', onArrivalUpdated);
        if (onReconnect) socket.off('connect', onReconnect);
      }
    };
  }, [dateId, details, user?.id, loadDetails]);

  const handleConfirmUpdate = useCallback(() => {
    if (!dateId || updating || inFlightRef.current) return;
    if (selectedStatus === 'NONE') {
      setSubmitError('Please choose an arrival status first.');
      return;
    }
    if (selectedStatus === 'CANCELLED') {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
        if (!window.confirm('Cancel arrival? This will notify your match that you cannot make it.')) {
          return;
        }
        void submitStatusToServer('CANCELLED');
        return;
      }
      Alert.alert(
        'Cancel arrival?',
        'This will notify your match that you cannot make it.',
        [
          { text: 'Keep going', style: 'cancel' },
          { text: 'Confirm', style: 'destructive', onPress: () => void submitStatusToServer('CANCELLED') },
        ]
      );
      return;
    }
    void submitStatusToServer(selectedStatus);
  }, [dateId, selectedStatus, updating, submitStatusToServer]);

  const getStatusLabel = (status: ArrivalStatus) => {
    switch (status) {
      case 'EN_ROUTE': return 'On the way';
      case 'ARRIVED': return 'I have arrived';
      case 'CANCELLED': return 'Cannot make it';
      default: return 'Not started';
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (loadError) {
    return (
      <LinearGradient colors={colors.canvasGradient} style={styles.root}>
        <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
          <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
            <BackArrowIcon size={22} color={colors.brandPrimary} />
          </Pressable>
          <Text style={styles.title}>Arrival Status</Text>
          <View style={styles.placeholder} />
        </View>
        <View style={styles.errorCenter}>
          <Text style={styles.errorText}>{loadError}</Text>
          <View style={styles.errorActionsRow}>
            {dateId ? (
              <Pressable style={styles.compassBtn} onPress={() => void loadDetails()} testID="arrival-retry-load">
                <Text style={styles.compassBtnText}>Retry</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => router.replace('/upcoming-dates' as never)}
              testID="arrival-fallback-nav"
            >
              <Text style={styles.secondaryBtnText}>Upcoming Dates</Text>
            </Pressable>
          </View>
        </View>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <Text style={styles.title}>Arrival Status</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.statusCard}>
          <Text style={styles.venueName}>{details?.spotName || 'The Venue'}</Text>
          {details?.address ? <Text style={styles.venueAddress}>{details.address}</Text> : null}
        </View>

        <View style={styles.peerCard}>
          <Text style={styles.peerLabel}>{peerName}</Text>
          <View style={[styles.statusBadge, peerStatus === 'ARRIVED' ? styles.badgeArrived : styles.badgeDefault]}>
            <Text style={styles.badgeText} testID="peer-arrival-badge">{getStatusLabel(peerStatus)}</Text>
          </View>
        </View>

        <View style={styles.myStatusSection}>
          <View style={styles.myStatusHeader}>
            <Text style={styles.sectionTitle}>Your Status</Text>
            <View style={[styles.statusBadge, queuedStatus ? styles.badgeQueued : styles.badgeDefault]}>
              <Text style={styles.badgeText} testID="my-arrival-confirmed-badge">
                {queuedStatus
                  ? `Queued: ${getStatusLabel(queuedStatus)}`
                  : `Confirmed: ${getStatusLabel(myStatus)}`}
              </Text>
            </View>
          </View>

          <Pressable
            style={[styles.statusOption, selectedStatus === 'EN_ROUTE' && styles.selectedOption]}
            onPress={() => { setSelectedStatus('EN_ROUTE'); setSubmitError(null); }}
            disabled={updating}
            testID="arrival-option-en-route"
          >
            <Text style={[styles.optionText, selectedStatus === 'EN_ROUTE' && styles.selectedOptionText]}>I&apos;m on my way</Text>
          </Pressable>

          <Pressable
            style={[styles.statusOption, selectedStatus === 'ARRIVED' && styles.selectedOption]}
            onPress={() => { setSelectedStatus('ARRIVED'); setSubmitError(null); }}
            disabled={updating}
            testID="arrival-option-arrived"
          >
            <Text style={[styles.optionText, selectedStatus === 'ARRIVED' && styles.selectedOptionText]}>I&apos;ve arrived</Text>
          </Pressable>

          <Pressable
            style={[styles.statusOption, selectedStatus === 'CANCELLED' && styles.dangerOption]}
            onPress={() => { setSelectedStatus('CANCELLED'); setSubmitError(null); }}
            disabled={updating}
            testID="arrival-option-cancelled"
          >
            <Text style={styles.dangerOptionText}>I can&apos;t make it</Text>
          </Pressable>

          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
          {permanentError ? (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => router.replace('/upcoming-dates' as never)}
              testID="arrival-permanent-nav"
            >
              <Text style={styles.secondaryBtnText}>Back to Upcoming Dates</Text>
            </Pressable>
          ) : null}

          <View style={styles.updateRow}>
            <Pressable
              style={[styles.compassBtn, { flex: 1 }, (updating || selectedStatus === 'NONE') && styles.btnDisabled]}
              onPress={handleConfirmUpdate}
              disabled={updating || selectedStatus === 'NONE'}
              testID="arrival-update-btn"
            >
              <Text style={styles.compassBtnText}>{updating ? 'Updating...' : 'Update'}</Text>
            </Pressable>
            {queuedStatus ? (
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => void submitStatusToServer(queuedStatus)}
                disabled={updating}
                testID="arrival-retry-sync"
              >
                <Text style={styles.secondaryBtnText}>Retry</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.compassSection}>
          <Text style={styles.sectionTitle}>Compass</Text>
          <Text style={styles.sectionSub}>Share your live direction to help each other find the spot.</Text>
          <Pressable
            style={styles.compassBtn}
            onPress={() => {
              if (details?.matchId) {
                router.push(`/location-share/${encodeURIComponent(details.matchId)}?peerName=${encodeURIComponent(peerName)}` as never);
              }
            }}
          >
            <Text style={styles.compassBtnText}>Open Compass</Text>
          </Pressable>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.brandPrimary,
  },
  placeholder: { width: 36 },
  content: {
    padding: 16,
  },
  statusCard: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    marginBottom: 16,
  },
  venueName: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.brandPrimary,
  },
  venueAddress: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 4,
  },
  peerCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
  },
  peerLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  badgeDefault: {
    backgroundColor: '#F3E7FE',
  },
  badgeArrived: {
    backgroundColor: '#D1FAE5',
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  myStatusSection: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
    marginBottom: 12,
  },
  sectionSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: 16,
  },
  statusOption: {
    backgroundColor: 'white',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E2C9F9',
    marginBottom: 10,
    alignItems: 'center',
  },
  selectedOption: {
    borderColor: colors.brandPrimary,
    backgroundColor: '#F3E7FE',
  },
  optionText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  selectedOptionText: {
    color: colors.brandPrimary,
  },
  dangerOption: {
    borderColor: '#FEE2E2',
    marginTop: 10,
  },
  dangerOptionText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: '#EF4444',
  },
  compassSection: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2C9F9',
  },
  compassBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 25,
    alignItems: 'center',
  },
  compassBtnText: {
    color: 'white',
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  myStatusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  badgeQueued: {
    backgroundColor: '#FEF3C7',
  },
  updateRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  secondaryBtn: {
    backgroundColor: '#F3E8FF',
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: colors.brandPrimary,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  errorCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    gap: 16,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: '#B91C1C',
    textAlign: 'center',
    marginTop: 8,
  },
  errorActionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
});
