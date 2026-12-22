import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetInfo } from '@react-native-community/netinfo';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { EvidenceUploader } from '../components/safety/EvidenceUploader';
import { useAuth } from '../context/AuthContext';
import { useRecoverableDraft } from '../hooks/useRecoverableDraft';
import {
  datingApi,
  type BlockedUserItem,
  type TrustedContact,
} from '../services/datingApi';
import { proximityApi } from '../services/proximityApi';
import {
  acquireBoundedLocation,
  generateClientOperationId,
} from '../services/safeLocation';
import {
  readUserLocalJson,
  removeUserLocalItem,
  writeUserLocalJson,
} from '../utils/localCache';
import {
  clearPendingSosCancel,
  hasPendingSosCancel,
  queuePendingSosCancel,
} from '../services/sosRevocation';
import { syncConfirmedContactsCache } from '../services/trustedContactsCache';
import { colors, fonts } from '../theme/tokens';
import {
  formatSosDeliveryFeedback,
  resolveEmergencyNumber,
  selectFallbackRecipientPhones,
  type SosDeliveryStatus,
  type SosFailedRecipientRef,
  isInactiveSosError,
} from '../utils/sosDeliveryStatus';

const HOLD_DURATION_MS = 2500;
const REPORT_REASONS: ('Fake profile' | 'Rude' | 'Unsafe' | 'Spam' | 'Other')[] = [
  'Unsafe',
  'Rude',
  'Fake profile',
  'Spam',
  'Other',
];

export default function SafetyCenterRoute() {
  const { reportUserId, reportPeerName, datePlanId, matchId } = useLocalSearchParams<{
    reportUserId?: string;
    reportPeerName?: string;
    datePlanId?: string;
    matchId?: string;
  }>();
  const handledReportParamRef = useRef<string | null>(null);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const userId = user?.id;
  const netInfo = useNetInfo();
  const isOnline = netInfo.isConnected ?? true;

  const [contacts, setContacts] = useState<TrustedContact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(true);
  const [contactsError, setContactsError] = useState<string | null>(null);

  const [blocked, setBlocked] = useState<BlockedUserItem[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(true);
  const [blockedError, setBlockedError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('Friend');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRelation, setEditRelation] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [activeSosId, setActiveSosId] = useState<string | null>(null);
  const [pendingCancelSosId, setPendingCancelSosId] = useState<string | null>(null);
  const [sosLoadError, setSosLoadError] = useState<string | null>(null);
  const [sosStatus, setSosStatus] = useState<{
    deliveryStatus: SosDeliveryStatus;
    alertDispatched: boolean;
    locationUnavailable: boolean;
    dispatchedCount?: number;
    failedCount?: number;
    failedRecipients?: SosFailedRecipientRef[];
    ackAt?: string | null;
    trackingUrl?: string;
    emergencyNumber?: string | null;
  } | null>(null);
  const [cancellingSos, setCancellingSos] = useState(false);
  const [retryingSos, setRetryingSos] = useState(false);
  const [sosSubmitting, setSosSubmitting] = useState(false);
  const [sosServerFailure, setSosServerFailure] = useState<string | null>(null);
  const [sendingOfflineSms, setSendingOfflineSms] = useState(false);
  const [holdingSos, setHoldingSos] = useState(false);
  const [holdPercent, setHoldPercent] = useState(0);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sosInFlightRef = useRef(false);

  // Direct Report modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportPeers, setReportPeers] = useState<{ userId: string; name: string }[]>([]);
  const [reportTargetId, setReportTargetId] = useState('');
  const reportDraftKey =
    userId && reportTargetId.trim()
      ? `draft_safety_report_${userId}_${reportTargetId.trim()}_${datePlanId || matchId || 'none'}`
      : null;
  const {
    draft: reportDraft,
    setDraft: setReportDraft,
    clearDraft: clearReportDraft,
    draftSaveError: reportDraftSaveError,
  } = useRecoverableDraft<{
    reason: 'Fake profile' | 'Rude' | 'Unsafe' | 'Spam' | 'Other';
    details: string;
    evidenceUrls: string[];
    clientSubmissionId: string;
  }>(
    reportDraftKey,
    () => ({
      reason: 'Unsafe',
      details: '',
      evidenceUrls: [],
      clientSubmissionId: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    }),
    { userId }
  );
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [hasFailedEvidence, setHasFailedEvidence] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  const emergencyNumber =
    sosStatus?.emergencyNumber !== undefined
      ? sosStatus.emergencyNumber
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

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const loadContacts = useCallback(async () => {
    setContactsLoading(true);
    setContactsError(null);
    try {
      const res = await datingApi.getTrustedContacts();
      setContacts(res.contacts);
      void syncConfirmedContactsCache(userId, res.contacts);
    } catch (err) {
      setContactsError(err instanceof Error ? err.message : 'Unable to load trusted contacts.');
    } finally {
      setContactsLoading(false);
    }
  }, [userId]);

  const loadBlocked = useCallback(async () => {
    setBlockedLoading(true);
    setBlockedError(null);
    try {
      const res = await datingApi.getBlockedUsers();
      setBlocked(res.blocked);
    } catch (err) {
      setBlockedError(err instanceof Error ? err.message : 'Unable to load blocked users.');
    } finally {
      setBlockedLoading(false);
    }
  }, []);

  const loadActiveSos = useCallback(async () => {
    setSosLoadError(null);
    try {
      const res = await proximityApi.getActiveSos('SAFETY_CENTER');
      const restored = res.activeSos[0];
      if (restored) {
        if (await hasPendingSosCancel(userId, restored.id)) {
          setActiveSosId(null);
          setSosStatus(null);
          setPendingCancelSosId(restored.id);
          return;
        }
        setPendingCancelSosId(null);
        setActiveSosId(restored.id);
        setSosStatus({
          deliveryStatus: restored.deliveryStatus ?? 'DEV_LOGGED',
          alertDispatched: (restored.dispatchedCount ?? 0) > 0,
          locationUnavailable: Boolean(restored.locationUnavailable),
          dispatchedCount: restored.dispatchedCount,
          failedCount: restored.failedCount,
          failedRecipients: restored.failedRecipients,
          ackAt: restored.ackAt ?? null,
          trackingUrl: restored.liveTrackingUrl,
          emergencyNumber: restored.emergencyNumber ?? undefined,
        });
      } else {
        setPendingCancelSosId(null);
      }
    } catch (err) {
      setSosLoadError(err instanceof Error ? err.message : 'Unable to check active SOS status.');
    }
  }, [userId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadContacts();
      void loadBlocked();
      void loadActiveSos();
    }, 0);
    return () => clearTimeout(t);
  }, [loadContacts, loadBlocked, loadActiveSos]);

  const handleAddContact = async () => {
    if (!name.trim() || !phone.trim()) return;
    try {
      const res = await datingApi.addTrustedContact({
        name: name.trim(),
        phone: phone.trim(),
        relation: relation.trim() || 'Friend',
      });
      setContacts((prev) => {
        const next = [...prev, res.contact];
        void syncConfirmedContactsCache(userId, next);
        return next;
      });
      setName('');
      setPhone('');
      if (res.optInDeliveryStatus === 'PROVIDER_FAILED' || res.optInDeliveryStatus === 'PROVIDER_UNCONFIGURED') {
        Alert.alert(
          'Contact Added — Opt-In Pending',
          'Contact was saved, but the confirmation SMS could not be sent. You can tap Resend Opt-In.'
        );
      }
    } catch (err) {
      Alert.alert(
        'Cannot add contact',
        err instanceof Error ? err.message : 'Maximum 3 contacts allowed'
      );
    }
  };

  const startEditContact = (c: TrustedContact) => {
    setEditingId(c.id);
    setEditName(c.name);
    setEditPhone(c.phone);
    setEditRelation(c.relation ?? 'Friend');
  };

  const handleSaveEdit = async () => {
    if (!editingId || !editName.trim() || !editPhone.trim() || savingEdit) return;
    setSavingEdit(true);
    try {
      const res = await datingApi.updateTrustedContact(editingId, {
        name: editName.trim(),
        phone: editPhone.trim(),
        relation: editRelation.trim() || 'Friend',
      });
      setContacts((prev) => {
        const next = prev.map((c) => (c.id === editingId ? res.contact : c));
        void syncConfirmedContactsCache(userId, next);
        return next;
      });
      setEditingId(null);
      if (res.phoneChanged) {
        Alert.alert(
          'Confirmation Required',
          'Phone number changed, so consent was reset to Pending and a new opt-in link was requested.'
        );
      }
    } catch (err) {
      Alert.alert(
        'Cannot update contact',
        err instanceof Error ? err.message : 'Please check the contact details and try again.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleResendOptIn = async (contactId: string) => {
    try {
      const res = await datingApi.resendTrustedContactOptIn(contactId);
      setContacts((prev) => {
        const next = prev.map((c) => (c.id === contactId ? res.contact : c));
        void syncConfirmedContactsCache(userId, next);
        return next;
      });
      Alert.alert(
        res.alreadyConfirmed ? 'Already Confirmed' : 'Opt-In Link Requested',
        res.optInDeliveryStatus === 'SENT'
          ? 'A confirmation SMS has been sent to this contact.'
          : res.optInDeliveryStatus === 'DEV_LOGGED'
            ? 'Opt-in link generated (development mode).'
            : 'Could not send SMS right now. Please try again later.'
      );
    } catch (err) {
      Alert.alert(
        'Resend Failed',
        err instanceof Error ? err.message : 'Could not resend confirmation.'
      );
    }
  };

  const handleDeleteContact = async (id: string) => {
    try {
      await datingApi.deleteTrustedContact(id);
      setContacts((prev) => {
        const next = prev.filter((c) => c.id !== id);
        void syncConfirmedContactsCache(userId, next);
        return next;
      });
      if (editingId === id) setEditingId(null);
    } catch (err) {
      Alert.alert(
        'Cannot remove contact',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const [pendingUnblockId, setPendingUnblockId] = useState<string | null>(null);
  const [unblocking, setUnblocking] = useState(false);

  const handleUnblock = async (targetUserId: string) => {
    if (unblocking) return;
    setUnblocking(true);
    try {
      await datingApi.unblockUser(targetUserId);
      setBlocked((prev) => prev.filter((b) => b.targetUserId !== targetUserId));
      setPendingUnblockId(null);
    } catch (err) {
      Alert.alert(
        'Cannot unblock user',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setUnblocking(false);
    }
  };

  const pendingSosOpIdRef = useRef<string | null>(null);
  const sosOpCacheKey = 'pending_sos_op_safety_center';

  const captureCoords = async (): Promise<{ latitude: number; longitude: number } | undefined> => {
    const loc = await acquireBoundedLocation({
      timeoutMs: 3000,
      accuracy: Location.Accuracy.Balanced,
    });
    return loc ? { latitude: loc.latitude, longitude: loc.longitude } : undefined;
  };

  const executeSosTrigger = async () => {
    if (sosInFlightRef.current || activeSosId) return;
    sosInFlightRef.current = true;
    if (!pendingSosOpIdRef.current) {
      const persistedOpId = await readUserLocalJson<string>(userId, sosOpCacheKey).catch(() => null);
      pendingSosOpIdRef.current = persistedOpId || generateClientOperationId('sos_sc');
      await writeUserLocalJson(userId, sosOpCacheKey, pendingSosOpIdRef.current).catch(() => undefined);
    }
    const clientOperationId = pendingSosOpIdRef.current;
    setHoldingSos(false);
    setHoldPercent(0);
    setSosSubmitting(true);
    setSosServerFailure(null);
    try {
      const coords = await captureCoords();
      const res = await datingApi.triggerSos({
        clientOperationId,
        ...(coords ? { coordinates: coords } : {}),
      });
      pendingSosOpIdRef.current = null;
      await removeUserLocalItem(userId, sosOpCacheKey).catch(() => undefined);
      if (res.sosEventId) {
        setActiveSosId(res.sosEventId);
        if (!coords) {
          void acquireBoundedLocation({
            timeoutMs: 8000,
            accuracy: Location.Accuracy.Balanced,
          }).then((late) => {
            if (late && res.sosEventId) {
              return proximityApi.updateSosLocation(res.sosEventId, {
                lat: late.latitude,
                lng: late.longitude,
              });
            }
          }).catch(() => undefined);
        }
      }
      setSosServerFailure(null);
      setSosStatus({
        deliveryStatus: res.deliveryStatus ?? 'PROVIDER_FAILED',
        alertDispatched: Boolean(res.alertDispatched),
        locationUnavailable: !coords,
        dispatchedCount: res.dispatchedCount,
        failedCount: res.failedCount,
        failedRecipients: res.failedRecipients,
        ackAt: res.ackAt ?? null,
        trackingUrl: res.liveTrackingUrl,
        emergencyNumber: res.emergencyNumber,
      });
    } catch (err) {
      if (isInactiveSosError(err)) {
        pendingSosOpIdRef.current = null;
        await removeUserLocalItem(userId, sosOpCacheKey).catch(() => undefined);
        Alert.alert('SOS no longer active', 'Start a new SOS if you need help.');
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to reach server to record SOS.';
      setSosServerFailure(msg);
      setSosStatus({
        deliveryStatus: 'PROVIDER_FAILED',
        alertDispatched: false,
        locationUnavailable: true,
        emergencyNumber,
      });
    } finally {
      sosInFlightRef.current = false;
      setSosSubmitting(false);
    }
  };

  const handleOfflineSmsFallback = async () => {
    if (sendingOfflineSms) return;
    const restrictToFailed = Boolean(
      activeSosId &&
        (sosStatus?.deliveryStatus === 'PARTIAL' ||
          sosStatus?.deliveryStatus === 'PROVIDER_FAILED' ||
          sosStatus?.deliveryStatus === 'PROVIDER_UNCONFIGURED')
    );
    const confirmedPhones = selectFallbackRecipientPhones({
      confirmedContacts: contacts.filter((c) => c.consentConfirmed === true),
      failedRecipients: sosStatus?.failedRecipients,
      restrictToFailed,
    });
    if (confirmedPhones.length === 0) {
      Alert.alert(
        'No Confirmed Contacts',
        'No confirmed trusted contacts are available for offline SMS. Use emergency calling if needed.'
      );
      return;
    }
    setSendingOfflineSms(true);
    try {
      const coords = await captureCoords();
      const locationText = coords
        ? `My last GPS: https://maps.google.com/?q=${coords.latitude},${coords.longitude}`
        : 'Live GPS unavailable.';
      const body = `SOS ALERT from InstaDate! I may need help. ${locationText}`;
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const SMS = require('expo-sms') as typeof import('expo-sms');
        const available = await SMS.isAvailableAsync();
        if (available) {
          const smsResult = await SMS.sendSMSAsync(confirmedPhones, body);
          if (smsResult.result === 'cancelled') {
            setSosServerFailure('Offline SMS was cancelled and not sent. Retry or call emergency services.');
            return;
          }
          if (smsResult.result !== 'sent') {
            setSosServerFailure('Offline SMS delivery could not be confirmed. Retry or call emergency services.');
            return;
          }
          Alert.alert('Offline SMS Sent', 'Emergency SMS was sent to your confirmed trusted contacts.');
          return;
        }
      } catch {
        // Fall through to sms: deep link
      }
      const opened = await Linking.openURL(
        `sms:${confirmedPhones[0]}?body=${encodeURIComponent(body)}`
      )
        .then(() => true)
        .catch(() => false);
      if (!opened) {
        setSosServerFailure('Unable to open SMS app while offline. Retry or call emergency services.');
      }
    } finally {
      setSendingOfflineSms(false);
    }
  };

  const startSosHold = () => {
    if (sosInFlightRef.current || activeSosId) return;
    setHoldingSos(true);
    setHoldPercent(10);
    const startedAt = Date.now();
    holdIntervalRef.current = setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - startedAt) / HOLD_DURATION_MS) * 100));
      setHoldPercent(pct);
    }, 100);
    holdTimerRef.current = setTimeout(() => {
      if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
      void executeSosTrigger();
    }, HOLD_DURATION_MS);
  };

  const cancelSosHold = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setHoldingSos(false);
    setHoldPercent(0);
  };

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
    };
  }, []);

  const handleRetrySos = async () => {
    if (!activeSosId || retryingSos) return;
    setRetryingSos(true);
    try {
      const res = await proximityApi.retrySos(activeSosId);
      setSosStatus((prev) => ({
        deliveryStatus: res.deliveryStatus,
        alertDispatched: res.alertDispatched,
        locationUnavailable: prev?.locationUnavailable ?? false,
        dispatchedCount: res.dispatchedCount,
        failedCount: res.failedCount,
        failedRecipients: res.failedRecipients,
        ackAt: res.ackAt ?? null,
        trackingUrl: res.liveTrackingUrl,
        emergencyNumber: res.emergencyNumber,
      }));
    } catch (err) {
      Alert.alert(
        'Retry Failed',
        err instanceof Error ? err.message : 'Unable to retry SOS delivery.'
      );
    } finally {
      setRetryingSos(false);
    }
  };

  const handleCancelSos = async () => {
    if (!activeSosId || cancellingSos) return;
    const targetSosId = activeSosId;
    setCancellingSos(true);
    try {
      if (!isOnline) {
        const persisted = await queuePendingSosCancel(userId, targetSosId);
        if (!persisted) {
          Alert.alert(
            'Offline Cancellation Not Saved',
            'Device storage failed, so server tracking may still remain active. Keep this screen open or tap Cancel SOS again when online.'
          );
          return;
        }
        setActiveSosId(null);
        setSosStatus(null);
        Alert.alert(
          'SOS Stopped Locally (Offline)',
          'Location sharing stopped locally. Server cancellation is queued and will sync when back online.'
        );
        return;
      }
      await proximityApi.cancelSos(targetSosId);
      setActiveSosId(null);
      setSosStatus(null);
      Alert.alert(
        'SOS Cancelled',
        'Your active Safety Center SOS tracking link has been deactivated.'
      );
    } catch {
      const persisted = await queuePendingSosCancel(userId, targetSosId);
      if (!persisted) {
        Alert.alert(
          'Cancellation Failed to Save',
          'Could not reach server and device storage failed. Server tracking may still be active — please retry.'
        );
        return;
      }
      setActiveSosId(null);
      setSosStatus(null);
      Alert.alert(
        'SOS Stopped Locally',
        'Could not reach server yet. Cancellation is queued and will revoke the link automatically when reconnected.'
      );
    } finally {
      setCancellingSos(false);
    }
  };

  const openReportModal = useCallback(async (preselectUserId?: string, preselectName?: string) => {
    setReportFeedback(null);
    if (preselectUserId) {
      setReportTargetId(preselectUserId);
    }
    setReportOpen(true);
    try {
      const res = await datingApi.getMatches();
      const peers = res.activeMatches
        .filter((m) => m.peer?.id)
        .map((m) => ({ userId: m.peer.id, name: m.peer.name }));
      if (preselectUserId && !peers.some((p) => p.userId === preselectUserId)) {
        peers.unshift({
          userId: preselectUserId,
          name: preselectName?.trim() || 'Date Partner',
        });
      }
      setReportPeers(peers);
      if (preselectUserId) {
        setReportTargetId(preselectUserId);
      } else if (peers[0] && !reportTargetId) {
        setReportTargetId(peers[0].userId);
      }
    } catch {
      if (preselectUserId) {
        setReportPeers([{ userId: preselectUserId, name: preselectName?.trim() || 'Date Partner' }]);
      } else {
        setReportPeers([]);
      }
    }
  }, [reportTargetId]);

  useEffect(() => {
    const trimmed = reportUserId?.trim();
    if (!trimmed || handledReportParamRef.current === trimmed) return;
    handledReportParamRef.current = trimmed;
    const t = setTimeout(() => {
      void openReportModal(trimmed, reportPeerName);
    }, 0);
    return () => clearTimeout(t);
  }, [reportUserId, reportPeerName, openReportModal]);

  const handleSubmitReport = async () => {
    if (!reportTargetId.trim() || submittingReport || uploadingEvidence || hasFailedEvidence) return;
    setSubmittingReport(true);
    setReportFeedback(null);
    try {
      await datingApi.reportUser({
        targetUserId: reportTargetId.trim(),
        ...(matchId ? { matchId } : {}),
        ...(datePlanId ? { datePlanId } : {}),
        clientSubmissionId: reportDraft.clientSubmissionId,
        reason: reportDraft.reason,
        ...(reportDraft.details.trim() ? { details: reportDraft.details.trim() } : {}),
        ...(reportDraft.evidenceUrls.length > 0
          ? { evidenceUrls: reportDraft.evidenceUrls }
          : {}),
      });
      await clearReportDraft();
      setReportOpen(false);
      setReportDraft({
        reason: 'Unsafe',
        details: '',
        evidenceUrls: [],
        clientSubmissionId: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      });
      Alert.alert('Report Submitted', 'Thank you. Our safety team will review your report.');
    } catch (err) {
      setReportFeedback(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const sosFeedback = sosStatus ? formatSosDeliveryFeedback(sosStatus) : null;

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + 10, paddingHorizontal: horizontalPadding },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          hitSlop={10}
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 16) + 28,
          },
        ]}
      >
        <Text style={styles.title}>Safety center</Text>

        {/* Trusted Contacts */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            Trusted contacts ({contacts.length}/3)
          </Text>
          {contactsLoading ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : contactsError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{contactsError}</Text>
              <Pressable onPress={() => void loadContacts()} testID="contacts-retry-btn">
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {contacts.map((c) => {
                const isConfirmed = Boolean(c.consentConfirmed);
                return (
                  <View key={c.id} style={styles.itemBlock}>
                    {editingId === c.id ? (
                      <View style={styles.addForm}>
                        <TextInput
                          value={editName}
                          onChangeText={setEditName}
                          placeholder="Name"
                          style={styles.input}
                          testID={`edit-contact-name-${c.id}`}
                        />
                        <TextInput
                          value={editPhone}
                          onChangeText={setEditPhone}
                          placeholder="Phone number"
                          keyboardType="phone-pad"
                          style={styles.input}
                          testID={`edit-contact-phone-${c.id}`}
                        />
                        <TextInput
                          value={editRelation}
                          onChangeText={setEditRelation}
                          placeholder="Relation"
                          style={styles.input}
                        />
                        <Text style={styles.itemSub}>
                          Changing the phone number resets consent and sends a fresh confirmation link.
                        </Text>
                        <View style={styles.actionRow}>
                          <Pressable
                            onPress={() => void handleSaveEdit()}
                            disabled={savingEdit}
                            style={styles.smallPrimaryBtn}
                            testID={`save-edit-contact-${c.id}`}
                          >
                            <Text style={styles.smallPrimaryText}>
                              {savingEdit ? 'Saving...' : 'Save'}
                            </Text>
                          </Pressable>
                          <Pressable onPress={() => setEditingId(null)}>
                            <Text style={styles.unblockText}>Cancel</Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : (
                      <View style={styles.itemRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle}>
                            {c.name} · {c.relation ?? 'Friend'}
                          </Text>
                          <Text style={styles.itemSub}>{c.phone}</Text>
                          <Text
                            style={[
                              styles.badgeText,
                              { color: isConfirmed ? '#15803D' : '#B45309' },
                            ]}
                            testID={`contact-consent-badge-${c.id}`}
                          >
                            {isConfirmed ? 'Confirmed' : 'Pending confirmation'}
                          </Text>
                        </View>
                        <View style={styles.actionCol}>
                          <Pressable
                            onPress={() => startEditContact(c)}
                            testID={`edit-contact-btn-${c.id}`}
                          >
                            <Text style={styles.unblockText}>Edit</Text>
                          </Pressable>
                          {!isConfirmed ? (
                            <Pressable
                              onPress={() => void handleResendOptIn(c.id)}
                              testID={`resend-optin-btn-${c.id}`}
                            >
                              <Text style={styles.unblockText}>Resend Opt-In</Text>
                            </Pressable>
                          ) : null}
                          <Pressable onPress={() => void handleDeleteContact(c.id)}>
                            <Text style={styles.removeText}>Remove</Text>
                          </Pressable>
                        </View>
                      </View>
                    )}
                  </View>
                );
              })}

              {contacts.length < 3 && (
                <View style={styles.addForm}>
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    placeholder="Name"
                    placeholderTextColor="#9A71C4"
                    style={styles.input}
                  />
                  <TextInput
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="Phone number"
                    placeholderTextColor="#9A71C4"
                    keyboardType="phone-pad"
                    style={styles.input}
                  />
                  <TextInput
                    value={relation}
                    onChangeText={setRelation}
                    placeholder="Relation (e.g. Friend)"
                    placeholderTextColor="#9A71C4"
                    style={styles.input}
                  />
                  <Pressable
                    onPress={() => void handleAddContact()}
                    style={styles.addBtn}
                  >
                    <Text style={styles.addBtnText}>Add trusted contact</Text>
                  </Pressable>
                </View>
              )}
            </>
          )}
        </View>

        {/* Report a User */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Report a user</Text>
          <Text style={styles.itemSub}>
            Report unsafe behavior or misconduct without automatically blocking.
          </Text>
          <Pressable
            onPress={() => void openReportModal()}
            style={styles.secondaryActionBtn}
            testID="safety-report-open-btn"
          >
            <Text style={styles.secondaryActionText}>Report a match or user</Text>
          </Pressable>
        </View>

        {/* Blocked List */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Blocked list ({blocked.length})</Text>
          {blockedLoading ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : blockedError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{blockedError}</Text>
              <Pressable onPress={() => void loadBlocked()} testID="blocked-retry-btn">
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : blocked.length === 0 ? (
            <Text style={styles.itemSub}>No blocked users.</Text>
          ) : (
            blocked.map((b) => (
              <View key={b.targetUserId} style={styles.itemRow}>
                <View>
                  <Text style={styles.itemTitle}>{b.name}</Text>
                  {b.reason && <Text style={styles.itemSub}>{b.reason}</Text>}
                </View>
                <Pressable
                  onPress={() => setPendingUnblockId(b.targetUserId)}
                  testID={`safety-unblock-btn-${b.targetUserId}`}
                >
                  <Text style={styles.unblockText}>Unblock</Text>
                </Pressable>
              </View>
            ))
          )}
          {pendingUnblockId ? (
            <View
              style={{
                backgroundColor: '#F5ECFF',
                borderRadius: 12,
                padding: 12,
                gap: 8,
              }}
              testID="safety-unblock-confirm-box"
            >
              <Text style={styles.itemTitle}>Confirm Unblock?</Text>
              <Text style={styles.itemSub}>
                Unblocking never restores previous matches or Compass sharing.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  onPress={() => setPendingUnblockId(null)}
                  disabled={unblocking}
                  testID="safety-unblock-cancel-btn"
                >
                  <Text style={styles.itemTitle}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleUnblock(pendingUnblockId)}
                  disabled={unblocking}
                  testID="safety-unblock-confirm-btn"
                >
                  <Text style={styles.unblockText}>
                    {unblocking ? 'Unblocking...' : 'Confirm'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        {/* Emergency SOS */}
        {sosLoadError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{sosLoadError}</Text>
            <Pressable onPress={() => void loadActiveSos()} testID="sos-load-retry-btn">
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        {sosSubmitting && !activeSosId ? (
          <View style={styles.card} testID="safety-sos-pending-card">
            <Text style={styles.cardTitle}>
              {formatSosDeliveryFeedback({
                deliveryStatus: 'PENDING',
                alertDispatched: false,
                locationUnavailable: false,
                emergencyNumber,
              }).title}
            </Text>
            <Text style={styles.itemSub}>
              {formatSosDeliveryFeedback({
                deliveryStatus: 'PENDING',
                alertDispatched: false,
                locationUnavailable: false,
                emergencyNumber,
              }).body}
            </Text>
            <Pressable
              onPress={handleCallEmergency}
              style={[styles.sosBtn, { backgroundColor: '#991B1B' }]}
              testID="safety-call-emergency-btn"
            >
              <Text style={styles.sosBtnText}>
                {emergencyNumber ? `Call ${emergencyNumber} Emergency` : 'Dial Local Emergency Services'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {pendingCancelSosId && !activeSosId ? (
          <View style={styles.card} testID="safety-sos-pending-cancel-card">
            <Text style={styles.cardTitle}>SOS Cancellation Pending Sync</Text>
            <Text style={styles.itemSub}>
              Location sharing is stopped locally. Waiting to confirm cancellation with the server.
            </Text>
            <Pressable
              onPress={async () => {
                try {
                  await proximityApi.cancelSos(pendingCancelSosId);
                  await clearPendingSosCancel(userId, pendingCancelSosId);
                  setPendingCancelSosId(null);
                } catch {
                  Alert.alert('Still Offline', 'Will retry automatically when connected.');
                }
              }}
              style={styles.smallPrimaryBtn}
              testID="safety-sos-pending-cancel-retry-btn"
            >
              <Text style={styles.smallPrimaryText}>Retry Server Cancel</Text>
            </Pressable>
          </View>
        ) : null}

        {sosServerFailure && !activeSosId ? (
          <View style={styles.card} testID="safety-sos-failure-card">
            <Text style={styles.cardTitle}>SOS Server Delivery Failed</Text>
            <Text style={styles.itemSub}>{sosServerFailure}</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Pressable
                onPress={() => void executeSosTrigger()}
                style={styles.smallPrimaryBtn}
                testID="safety-sos-failure-retry-btn"
              >
                <Text style={styles.smallPrimaryText}>Retry SOS</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleOfflineSmsFallback()}
                disabled={sendingOfflineSms}
                style={[styles.smallPrimaryBtn, { backgroundColor: '#1F2937' }]}
                testID="safety-sos-offline-sms-btn"
              >
                <Text style={styles.smallPrimaryText}>
                  {sendingOfflineSms ? 'Opening SMS...' : 'Send Offline SMS'}
                </Text>
              </Pressable>
            </View>
            <Pressable
              onPress={handleCallEmergency}
              style={[styles.sosBtn, { backgroundColor: '#991B1B' }]}
              testID="safety-call-emergency-btn"
            >
              <Text style={styles.sosBtnText}>
                {emergencyNumber ? `Call ${emergencyNumber} Emergency` : 'Dial Local Emergency Services'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {sosFeedback && activeSosId ? (
          <View style={styles.card} testID="safety-sos-status-card">
            <Text style={styles.cardTitle}>{sosFeedback.title}</Text>
            <Text style={styles.itemSub}>{sosFeedback.body}</Text>
            {sosStatus?.trackingUrl ? (
              <Text selectable style={styles.itemSub}>{sosStatus.trackingUrl}</Text>
            ) : null}
            {(sosStatus?.deliveryStatus === 'PENDING' ||
              sosStatus?.deliveryStatus === 'PROVIDER_FAILED' ||
              sosStatus?.deliveryStatus === 'PARTIAL' ||
              sosStatus?.deliveryStatus === 'PROVIDER_UNCONFIGURED') && (
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Pressable
                  onPress={() => void handleRetrySos()}
                  disabled={retryingSos}
                  style={styles.smallPrimaryBtn}
                  testID="safety-sos-retry-btn"
                >
                  <Text style={styles.smallPrimaryText}>
                    {retryingSos ? 'Retrying...' : sosStatus.deliveryStatus === 'PENDING' ? 'Check Delivery' : 'Retry Failed Recipients'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleOfflineSmsFallback()}
                  disabled={sendingOfflineSms}
                  style={[styles.smallPrimaryBtn, { backgroundColor: '#1F2937' }]}
                  testID="safety-sos-provider-sms-btn"
                >
                  <Text style={styles.smallPrimaryText}>
                    {sendingOfflineSms ? 'Opening SMS...' : 'Send SMS Fallback'}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : null}

        {activeSosId ? (
          <View style={{ gap: 8 }}>
            <Pressable
              onPress={handleCallEmergency}
              style={[styles.sosBtn, { backgroundColor: '#991B1B' }]}
              testID="safety-call-emergency-btn"
            >
              <Text style={styles.sosBtnText}>
                {emergencyNumber ? `Call ${emergencyNumber} Emergency` : 'Dial Local Emergency Services'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleCancelSos()}
              disabled={cancellingSos}
              style={[styles.sosBtn, { backgroundColor: '#1F2937' }]}
              testID="safety-cancel-sos-btn"
            >
              <Text style={styles.sosBtnText}>
                {cancellingSos ? 'Cancelling SOS...' : 'Cancel Active SOS'}
              </Text>
              <Text style={styles.sosSubText}>
                Revoke Safety Center tracking link immediately
              </Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPressIn={startSosHold}
            onPressOut={cancelSosHold}
            style={styles.sosBtn}
            testID="safety-sos-hold-btn"
          >
            <Text style={styles.sosBtnText}>
              {holdingSos ? `Hold for SOS (${holdPercent}%)` : 'Hold 2.5s for Emergency SOS'}
            </Text>
            <Text style={styles.sosSubText}>
              Release early to cancel · Alerts confirmed trusted contacts
            </Text>
          </Pressable>
        )}

        <View style={[styles.card, { marginTop: 12 }]}>
          <Text style={styles.cardTitle}>Reports & Appeals</Text>
          <View style={styles.actionRow}>
            <Pressable
              onPress={() => router.push('/report-status' as never)}
              style={styles.smallPrimaryBtn}
              testID="safety-center-report-status-btn"
            >
              <Text style={styles.smallPrimaryText}>Report Status</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/moderation-appeal' as never)}
              style={[styles.smallPrimaryBtn, { backgroundColor: '#4C1D95' }]}
              testID="safety-center-appeal-btn"
            >
              <Text style={styles.smallPrimaryText}>Appeal Moderation</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      {/* Report Modal */}
      <Modal
        visible={reportOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReportOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Report a user</Text>
            {reportPeers.length > 0 ? (
              <View style={{ gap: 6 }}>
                <Text style={styles.itemSub}>Select match:</Text>
                {reportPeers.map((p) => (
                  <Pressable
                    key={p.userId}
                    disabled={uploadingEvidence}
                    onPress={() => setReportTargetId(p.userId)}
                    style={[
                      styles.reasonPill,
                      reportTargetId === p.userId && styles.reasonPillActive,
                    ]}
                  >
                    <Text style={styles.itemTitle}>{p.name}</Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <TextInput
                value={reportTargetId}
                onChangeText={setReportTargetId}
                placeholder="User ID to report"
                style={styles.input}
                testID="report-target-input"
              />
            )}
            <Text style={styles.itemSub}>Reason:</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {REPORT_REASONS.map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setReportDraft((prev) => ({ ...prev, reason: r }))}
                  style={[
                    styles.reasonPill,
                    reportDraft.reason === r && styles.reasonPillActive,
                  ]}
                >
                  <Text style={styles.itemSub}>{r}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={reportDraft.details}
              onChangeText={(text) =>
                setReportDraft((prev) => ({ ...prev, details: text }))
              }
              placeholder="Optional details..."
              multiline
              style={styles.input}
            />
            <EvidenceUploader
              category="safety-evidence"
              evidenceUrls={reportDraft.evidenceUrls}
              onChange={(urls) =>
                setReportDraft((prev) => ({ ...prev, evidenceUrls: urls }))
              }
              onUploadingChange={setUploadingEvidence}
              onFailedUploadChange={setHasFailedEvidence}
              contextKey={reportDraftKey ?? 'none'}
              testIDPrefix="safety-center-evidence"
            />
            {reportDraftSaveError ? (
              <Text style={styles.errorText} testID="safety-center-draft-warning">
                {reportDraftSaveError}
              </Text>
            ) : null}
            {reportFeedback ? <Text style={styles.errorText}>{reportFeedback}</Text> : null}
            <View style={styles.actionRow}>
              <Pressable
                onPress={() => void handleSubmitReport()}
                disabled={submittingReport || uploadingEvidence || hasFailedEvidence || !reportTargetId.trim()}
                style={styles.smallPrimaryBtn}
                testID="report-submit-btn"
              >
                <Text style={styles.smallPrimaryText}>
                  {submittingReport ? 'Submitting...' : 'Submit Report'}
                </Text>
              </Pressable>
              <Pressable onPress={() => setReportOpen(false)}>
                <Text style={styles.unblockText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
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
    paddingTop: 8,
    gap: 14,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 16,
    gap: 10,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    color: colors.brandPrimary,
  },
  itemBlock: {
    borderBottomWidth: 1,
    borderBottomColor: '#F3E7FE',
    paddingVertical: 6,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
    gap: 10,
  },
  actionCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  itemTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  itemSub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    marginTop: 2,
  },
  removeText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: '#BE123C',
  },
  unblockText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.brandSecondary,
  },
  errorBox: {
    backgroundColor: '#FFF1F2',
    borderRadius: 12,
    padding: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: '#BE123C',
    flex: 1,
  },
  retryText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  addForm: {
    marginTop: 6,
    gap: 8,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    backgroundColor: '#FAF5FF',
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textPrimary,
  },
  addBtn: {
    marginTop: 4,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
    paddingVertical: 11,
    alignItems: 'center',
  },
  addBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
  smallPrimaryBtn: {
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: 'center',
  },
  smallPrimaryText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: '#FFFFFF',
  },
  secondaryActionBtn: {
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    backgroundColor: '#FAF5FF',
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryActionText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.brandPrimary,
  },
  sosBtn: {
    marginTop: 8,
    borderRadius: 20,
    backgroundColor: '#BE123C',
    paddingVertical: 16,
    alignItems: 'center',
  },
  sosBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: '#FFFFFF',
  },
  sosSubText: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#FFE4E6',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 12, 24, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  reasonPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    backgroundColor: '#FAF5FF',
  },
  reasonPillActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: '#F3E8FF',
  },
});
