import { LinearGradient } from 'expo-linear-gradient';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { datingApi, type DateInviteRecord, type TrustedContact } from '../services/datingApi';
import { proximityApi } from '../services/proximityApi';
import { getConnectedSocket } from '../services/socketClient';
import { colors, fonts } from '../theme/tokens';

export default function DateConfirmedRoute() {
  const { matchId, dateId, spotName, distanceKm, scheduledTime } =
    useLocalSearchParams<{
      matchId: string;
      dateId?: string;
      spotName?: string;
      distanceKm?: string;
      scheduledTime?: string;
    }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [link, setLink] = useState<{
    shareId: string;
    shareUrl?: string;
    expiresAt: string;
    deliveryStatus?: string;
    deliveredCount?: number;
    deliveredToNames?: string[];
  } | null>(null);
  const [activeLinks, setActiveLinks] = useState<
    {
      shareId: string;
      shareUrl?: string;
      expiresAt: string;
      deliveryStatus?: string;
      deliveredCount?: number;
      deliveredToNames?: string[];
    }[]
  >([]);
  const [shareMetaError, setShareMetaError] = useState<string | null>(null);
  const [panel, setPanel] = useState<'plan' | 'share' | null>(null);
  const [shareError, setShareError] = useState('');
  const [sharing, setSharing] = useState(false);
  const [expiryHours, setExpiryHours] = useState<1 | 4 | 8 | 24>(4);
  const [confirmedContacts, setConfirmedContacts] = useState<TrustedContact[]>([]);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(Boolean(dateId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [details, setDetails] = useState<DateInviteRecord | null>(null);
  const [bothApproved, setBothApproved] = useState(false);
  const [dateModeActive, setDateModeActive] = useState(false);
  const [meetupId, setMeetupId] = useState<string | null>(null);
  const [startingDateMode, setStartingDateMode] = useState(false);
  const [peerName, setPeerName] = useState<string>('your match');
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const loadDetails = useCallback(async () => {
    if (!dateId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const res = await datingApi.getDateDetails(dateId);
      setDetails(res.dateInvite);
      setBothApproved(res.bothApproved);
      setDateModeActive(Boolean(res.dateModeActive));
      setMeetupId(res.meetupId ?? null);
      if (res.peer?.name) {
        setPeerName(res.peer.name);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to load confirmed date details.'
      );
    } finally {
      setLoading(false);
    }
  }, [dateId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadDetails();
    }, 0);
    return () => clearTimeout(t);
  }, [loadDetails]);

  const loadShareMetadata = useCallback(async (activeMatchId: string) => {
    setShareMetaError(null);
    try {
      const [linksRes, contactsRes] = await Promise.all([
        datingApi.listActiveSharedPlans(activeMatchId),
        datingApi.getTrustedContacts(),
      ]);
      setActiveLinks(linksRes.links);
      const latestLink = linksRes.links[0] ?? null;
      setLink(
        latestLink
          ? {
              shareId: latestLink.shareId,
              shareUrl: latestLink.shareUrl,
              expiresAt: latestLink.expiresAt,
            }
          : null
      );
      const confirmed = contactsRes.contacts.filter((c) => c.consentConfirmed === true);
      setConfirmedContacts(confirmed);
      setSelectedRecipientIds(confirmed.map((c) => c.id));
    } catch (err) {
      setShareMetaError(
        err instanceof Error
          ? err.message
          : 'Could not load active shared links or trusted contacts.'
      );
    }
  }, []);

  useEffect(() => {
    const activeMatchId = details?.matchId ?? matchId;
    if (!activeMatchId) return;
    const t = setTimeout(() => {
      void loadShareMetadata(activeMatchId);
    }, 0);
    return () => clearTimeout(t);
  }, [details?.matchId, matchId, loadShareMetadata]);

  const resolvedSpotName = details?.spotName ?? spotName ?? 'Venue';
  const resolvedScheduledTime =
    details?.scheduledFor ? new Date(details.scheduledFor).toLocaleString() :
      details?.scheduledTime ?? scheduledTime ?? 'Scheduled';
  const resolvedDistance = details?.distanceKm ?? distanceKm;
  const resolvedDateId = details?.id ?? dateId;
  const resolvedMatchId = details?.matchId ?? matchId ?? '';

  useEffect(() => {
    let disposed = false;
    let attachedSocket: Awaited<ReturnType<typeof getConnectedSocket>> | null = null;
    const onDateModeActive = (payload: { meetupId?: string; matchId?: string }) => {
      if (disposed) return;
      if (
        (resolvedMatchId && payload.matchId === resolvedMatchId) ||
        (meetupId && payload.meetupId === meetupId)
      ) {
        if (payload.meetupId) {
          setMeetupId(payload.meetupId);
        }
        setDateModeActive(true);
        void loadDetails();
      }
    };
    void getConnectedSocket()
      .then((sock) => {
        if (disposed || !sock) return;
        attachedSocket = sock;
        sock.on('date_mode_active', onDateModeActive);
      })
      .catch(() => {});
    return () => {
      disposed = true;
      attachedSocket?.off('date_mode_active', onDateModeActive);
    };
  }, [resolvedMatchId, meetupId, loadDetails]);

  const handleStartDateMode = async () => {
    if (startingDateMode) return;
    if (dateModeActive && meetupId) {
      router.push(
        `/date-mode/${encodeURIComponent(meetupId)}${resolvedDateId ? `?dateId=${encodeURIComponent(resolvedDateId)}` : ''}` as never
      );
      return;
    }
    if (!meetupId && !resolvedDateId) return;
    setStartingDateMode(true);
    try {
      const started = meetupId
        ? await proximityApi.startDateMode(meetupId)
        : await proximityApi.startDateModeForDate(resolvedDateId!);
      setMeetupId(started.id);
      setDateModeActive(true);
      router.push(
        `/date-mode/${encodeURIComponent(started.id)}${resolvedDateId ? `?dateId=${encodeURIComponent(resolvedDateId)}` : ''}` as never
      );
    } catch (err) {
      Alert.alert(
        'Cannot Start Date Mode',
        err instanceof Error ? err.message : 'Unable to start Date Mode right now.'
      );
    } finally {
      setStartingDateMode(false);
    }
  };

  const handleSharePlan = async () => {
    if (!resolvedMatchId || sharing || !details?.datePlanId || !bothApproved) return;
    if (selectedRecipientIds.length === 0) {
      setShareError('Select at least one confirmed trusted contact to share with.');
      return;
    }
    setShareError('');
    setSharing(true);
    try {
      const res = await datingApi.shareDatePlan({
        planId: details.datePlanId,
        planVersion: details.version,
        matchId: resolvedMatchId,
        spotName: resolvedSpotName,
        scheduledTime: resolvedScheduledTime,
        expiryHours,
        recipientContactIds: selectedRecipientIds,
      });
      setLink(res);
      setActiveLinks((prev) => [res, ...prev.filter((l) => l.shareId !== res.shareId)]);
    } catch (err) {
      setShareError(
        err instanceof Error ? err.message : 'Unable to share date plan'
      );
    } finally {
      setSharing(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!resolvedDateId || cancelling) return;
    setCancelling(true);
    try {
      await datingApi.cancelDate(resolvedDateId);
      setShowCancelModal(false);
      router.replace(
        `/date-outcome?status=CANCELLED&matchId=${encodeURIComponent(resolvedMatchId)}&peerName=${encodeURIComponent(peerName)}` as never
      );
    } catch (err) {
      setShowCancelModal(false);
      Alert.alert(
        'Cancel failed',
        err instanceof Error ? err.message : 'Unable to cancel date'
      );
    } finally {
      setCancelling(false);
    }
  };

  const handleDismiss = () => {
    router.replace('/(tabs)/chats');
  };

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
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 20) + 20,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator
            size="large"
            color={colors.brandPrimary}
            style={{ marginTop: 40 }}
          />
        ) : loadError ? (
          <View style={styles.infoCard} testID="date-confirmed-error">
            <Text style={styles.spotTitle}>Unable to load date</Text>
            <Text style={styles.infoSub}>{loadError}</Text>
            <Pressable
              onPress={() => void loadDetails()}
              style={styles.sharePill}
              testID="date-confirmed-retry"
            >
              <Text style={styles.sharePillText}>Retry</Text>
            </Pressable>
          </View>
        ) : !details || details.status !== 'ACCEPTED' || !bothApproved ? (
          <View style={styles.infoCard} testID="date-awaiting-approval">
            <Text style={styles.spotTitle}>Awaiting mutual approval</Text>
            <Text style={styles.infoSub}>
              Both participants must approve the latest proposal before this date is confirmed.
            </Text>
          </View>
        ) : (
          <View>
            <Text style={styles.title} testID="date-confirmed-title">
              Date confirmed
            </Text>
            <Text style={styles.subtitle}>{resolvedScheduledTime}</Text>
            <Text style={styles.infoSub} testID="date-confirmed-approval-badge">
              Both Approved
              {details?.activity ? ` · ${details.activity}` : ''}
              {details?.budgetTier ? ` · ${details.budgetTier}` : ''}
            </Text>

            <LinearGradient
              colors={['#E2C8FD', '#BA8DF4']}
              start={{ x: 0.2, y: 0 }}
              end={{ x: 0.8, y: 1 }}
              style={styles.mapCard}
            >
              <Text style={styles.mapLabel}>
                {details?.provider === 'google_places'
                  ? 'Verified Google Places venue'
                  : 'Public & well-lit spot'}
              </Text>
            </LinearGradient>

            <View style={styles.infoCard}>
              <Text style={styles.spotTitle}>
                {resolvedSpotName}
                {resolvedDistance ? ` · ${resolvedDistance} km` : ''}
              </Text>
              {details?.address ? (
                <Text style={styles.infoSub}>{details.address}</Text>
              ) : null}
              {details?.hours ? (
                <Text style={styles.infoSub}>Hours: {details.hours}</Text>
              ) : null}
              {details?.accessibility ? (
                <Text style={styles.infoSub}>
                  Accessibility: {details.accessibility}
                </Text>
              ) : null}
              <Text style={styles.infoSub}>
                Date Mode remains off until you choose to start it.
              </Text>
              <Pressable
                onPress={() => { setShareError(''); setPanel('share'); }}
                style={styles.sharePill}
                testID="date-confirmed-share"
              >
                <Text style={styles.sharePillText}>
                  {sharing ? 'Sharing...' : 'Share date plan'}
                </Text>
              </Pressable>
              <SecondaryButton label="Open plan" onPress={() => setPanel('plan')} />
            </View>
          </View>
        )}

        <View style={styles.actionButtons}>
          {bothApproved ? (
            <Pressable
              onPress={() => void handleStartDateMode()}
              disabled={startingDateMode}
              style={{
                backgroundColor: '#7C3AED',
                borderRadius: 16,
                paddingVertical: 14,
                alignItems: 'center',
              }}
              testID={
                dateModeActive
                  ? 'date-confirmed-resume-date-btn'
                  : 'date-confirmed-start-date-btn'
              }
            >
              <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 16 }}>
                {startingDateMode
                  ? 'Starting Date Mode...'
                  : dateModeActive
                    ? 'Resume Date Mode'
                    : 'Start Date'}
              </Text>
            </Pressable>
          ) : null}
          <PrimaryGradientButton
            label="Directions"
            onPress={() =>
              router.push(
                `/directions?dateId=${encodeURIComponent(resolvedDateId || '')}` as never
              )
            }
          />
          {resolvedDateId ? (
            <PrimaryGradientButton
              label="Arrival Status"
              onPress={() =>
                router.push(
                  `/arrival-status?dateId=${encodeURIComponent(resolvedDateId)}` as never
                )
              }
            />
          ) : null}
          {resolvedMatchId ? (
            <SecondaryButton
              label="Compass"
              onPress={() =>
                router.push(
                  `/location-share/${encodeURIComponent(resolvedMatchId)}${peerName && peerName !== 'your match' ? `?peerName=${encodeURIComponent(peerName)}` : ''}` as never
                )
              }
            />
          ) : null}
          <PrimaryGradientButton
            label="Open chat"
            onPress={() =>
              router.replace(
                `/chat/${encodeURIComponent(resolvedMatchId)}${resolvedDateId ? `?dateId=${encodeURIComponent(resolvedDateId)}` : ''}` as never
              )
            }
          />
          <SecondaryButton
            label="Upcoming Dates"
            onPress={() => router.push('/upcoming-dates' as never)}
          />
          {resolvedDateId ? (
            <SecondaryButton
              label="Reschedule"
              onPress={() =>
                router.push(
                  `/counter-proposal?dateId=${encodeURIComponent(resolvedDateId)}&matchId=${encodeURIComponent(resolvedMatchId)}` as never
                )
              }
            />
          ) : null}
          {resolvedDateId ? (
            <SecondaryButton
              label="Cancel Date"
              onPress={() => setShowCancelModal(true)}
            />
          ) : null}
          <SecondaryButton
            label="Dismiss"
            onPress={handleDismiss}
          />
        </View>
      </ScrollView>

      <Modal visible={panel !== null} transparent animationType="fade" onRequestClose={() => setPanel(null)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 22, backgroundColor: 'rgba(18,12,24,0.48)' }}>
          <View style={styles.infoCard}>
            <Text style={styles.spotTitle}>{panel === 'share' ? 'Share date plan?' : 'Confirmed plan'}</Text>
            <Text style={styles.infoSub}>{resolvedSpotName} · {resolvedScheduledTime}</Text>
            <Text style={styles.infoSub}>{details?.address}</Text>
            <Text style={styles.infoSub}>{details?.activity} · {details?.budgetTier}</Text>
            {panel === 'share' && shareMetaError ? (
              <View style={{ gap: 6 }}>
                <Text style={styles.infoSub} testID="share-meta-error">{shareMetaError}</Text>
                <SecondaryButton
                  label="Retry Loading Links & Contacts"
                  onPress={() => {
                    if (resolvedMatchId) void loadShareMetadata(resolvedMatchId);
                  }}
                />
              </View>
            ) : null}
            {panel === 'share' && activeLinks.length > 0 ? (
              <View style={{ gap: 8 }}>
                {activeLinks.map((item, idx) => (
                  <View key={item.shareId} style={{ gap: 4 }}>
                    <Text style={styles.infoSub} testID={idx === 0 ? 'share-link-expiry' : `share-link-expiry-${idx}`}>
                      Browser-accessible link (no app required). Expires {new Date(item.expiresAt).toLocaleString()}.
                    </Text>
                    <Text selectable style={styles.infoSub} testID={idx === 0 ? 'share-link-url' : `share-link-url-${idx}`}>
                      {item.shareUrl ?? Linking.createURL('shared-plan', { queryParams: { id: item.shareId } })}
                    </Text>
                    {item.deliveryStatus ? (
                      <Text style={styles.infoSub} testID={idx === 0 ? 'share-delivery-status' : `share-delivery-status-${idx}`}>
                        Delivery: {item.deliveryStatus}
                        {item.deliveredToNames && item.deliveredToNames.length > 0
                          ? ` (${item.deliveredToNames.join(', ')})`
                          : ''}
                      </Text>
                    ) : null}
                    <SecondaryButton
                      label="Revoke link"
                      disabled={sharing}
                      onPress={async () => {
                        setSharing(true);
                        setShareError('');
                        try {
                          await datingApi.revokeSharedPlan(item.shareId);
                          const remaining = activeLinks.filter((l) => l.shareId !== item.shareId);
                          setActiveLinks(remaining);
                          setLink(remaining[0] ?? null);
                          if (remaining.length === 0) setPanel(null);
                        } catch {
                          setShareError('Could not revoke this link. Please retry.');
                        } finally {
                          setSharing(false);
                        }
                      }}
                    />
                  </View>
                ))}
                {shareError ? <Text style={styles.infoSub}>{shareError}</Text> : null}
              </View>
            ) : panel === 'share' && link ? (
              <>
                <Text style={styles.infoSub} testID="share-link-expiry">
                  Browser-accessible link (no app required). Expires {new Date(link.expiresAt).toLocaleString()}.
                </Text>
                <Text selectable style={styles.infoSub} testID="share-link-url">
                  {link.shareUrl ?? Linking.createURL('shared-plan', { queryParams: { id: link.shareId } })}
                </Text>
                {link.deliveryStatus ? (
                  <Text style={styles.infoSub} testID="share-delivery-status">
                    Delivery: {link.deliveryStatus}
                    {link.deliveredToNames && link.deliveredToNames.length > 0
                      ? ` (${link.deliveredToNames.join(', ')})`
                      : ''}
                  </Text>
                ) : null}
                {shareError ? <Text style={styles.infoSub}>{shareError}</Text> : null}
                <SecondaryButton label="Revoke link" disabled={sharing} onPress={async () => {
                  setSharing(true);
                  setShareError('');
                  try {
                    await datingApi.revokeSharedPlan(link.shareId);
                    setLink(null);
                    setPanel(null);
                  } catch {
                    setShareError('Could not revoke this link. Please retry.');
                  } finally { setSharing(false); }
                }} />
              </>
            ) : panel === 'share' ? (
              <>
                <Text style={styles.infoSub}>Link expiry:</Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {([1, 4, 8, 24] as const).map((hrs) => (
                    <Pressable
                      key={hrs}
                      testID={`share-expiry-${hrs}h`}
                      onPress={() => setExpiryHours(hrs)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: expiryHours === hrs ? colors.brandPrimary : '#E2C9F9',
                        backgroundColor: expiryHours === hrs ? '#F3E8FF' : '#FFFFFF',
                      }}
                    >
                      <Text style={{ fontFamily: fonts.bold, color: colors.textPrimary }}>{hrs}h</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.infoSub}>
                  {confirmedContacts.length > 0
                    ? 'Select confirmed trusted contacts to notify:'
                    : 'No confirmed trusted contacts yet — link can still be copied manually.'}
                </Text>
                {confirmedContacts.map((c) => {
                  const selected = selectedRecipientIds.includes(c.id);
                  return (
                    <Pressable
                      key={c.id}
                      testID={`share-recipient-${c.id}`}
                      onPress={() =>
                        setSelectedRecipientIds((prev) =>
                          selected ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                        )
                      }
                      style={{
                        paddingVertical: 6,
                        paddingHorizontal: 10,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: selected ? colors.brandPrimary : '#E5E7EB',
                        backgroundColor: selected ? '#F3E8FF' : '#FFFFFF',
                      }}
                    >
                      <Text style={{ fontFamily: fonts.medium, color: colors.textPrimary }}>
                        {selected ? '✓ ' : ''}{c.name} ({c.phone})
                      </Text>
                    </Pressable>
                  );
                })}
                {shareError ? <Text style={styles.infoSub}>{shareError}</Text> : null}
                <PrimaryGradientButton
                  label="Create & Share Link"
                  disabled={sharing || !details?.datePlanId || selectedRecipientIds.length === 0}
                  onPress={() => void handleSharePlan()}
                />
              </>
            ) : null}
            <SecondaryButton label="Back" onPress={() => setPanel(null)} />
          </View>
        </View>
      </Modal>
      <Modal
        visible={showCancelModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCancelModal(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(18, 12, 24, 0.48)',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <View style={styles.infoCard}>
            <Text style={styles.spotTitle}>Cancel this date?</Text>
            <Text style={styles.infoSub}>
              This will notify {peerName} and remove the date from your upcoming plans. Your match will stay active.
            </Text>
            <View style={{ gap: 10, marginTop: 14 }}>
              <PrimaryGradientButton
                label={cancelling ? 'Cancelling...' : 'Confirm Cancel'}
                onPress={() => void handleConfirmCancel()}
                disabled={cancelling}
              />
              <SecondaryButton
                label="Keep Date"
                onPress={() => setShowCancelModal(false)}
              />
            </View>
          </View>
        </View>
      </Modal>
    </LinearGradient>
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
    marginTop: 5,
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandSecondary,
    textAlign: 'center',
  },
  mapCard: {
    marginTop: 22,
    height: 180,
    borderRadius: 24,
    justifyContent: 'flex-end',
    padding: 16,
  },
  mapLabel: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.brandPrimary,
  },
  infoCard: {
    marginTop: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 16,
  },
  spotTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  infoSub: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  sharePill: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#F3E7FE',
  },
  sharePillText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.brandPrimary,
  },
  actionButtons: {
    gap: 12,
    marginTop: 24,
  },
});
