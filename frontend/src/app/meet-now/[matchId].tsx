import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PrimaryGradientButton } from '../../components/PrimaryGradientButton';
import { ProfileBackground } from '../../components/ProfileBackground';
import { AnimatedPressable } from '../../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../../components/ui/ResponsiveContainer';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { SkeletonCard } from '../../components/ui/SkeletonCard';
import {
  proximityApi,
  type MeetupRecord,
  type SuggestedVenue,
} from '../../services/proximityApi';
import { getConnectedSocket } from '../../services/socketClient';
import { colors, fonts, radii } from '../../theme/tokens';

export default function MeetNowVenuesRoute() {
  const { matchId, peerName } = useLocalSearchParams<{
    matchId: string;
    peerName?: string;
  }>();

  const [venues, setVenues] = useState<SuggestedVenue[]>([]);
  const [selected, setSelected] = useState<SuggestedVenue | null>(null);
  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customAddress, setCustomAddress] = useState('');
  const [midpoint, setMidpoint] = useState({ lat: 12.9716, lng: 77.5946 });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [meetup, setMeetup] = useState<MeetupRecord | null>(null);

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    void proximityApi
      .suggestMeetups(matchId)
      .then((res) => {
        if (!active) return;
        const top3 = (res.venues ?? []).slice(0, 3);
        setVenues(top3);
        setSelected(top3[0] ?? null);
        setMidpoint(res.midpoint);
      })
      .catch(() => {
        if (active) {
          Alert.alert('Unable to load venues', 'Please try again.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [matchId]);

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    let cleanup: (() => void) | undefined;

    void getConnectedSocket().then((sock) => {
      if (!sock || !active) return;
      sock.emit('join_match', { matchId });
      const onDateActive = (payload: {
        meetupId: string;
        matchId: string;
        venueName?: string;
        lat?: number;
        lng?: number;
      }) => {
        if (payload.matchId !== matchId) return;
        const qs = new URLSearchParams({
          peerName: peerName ?? 'Match',
          ...(payload.venueName ? { venueName: payload.venueName } : {}),
          ...(payload.lat !== undefined ? { lat: String(payload.lat) } : {}),
          ...(payload.lng !== undefined ? { lng: String(payload.lng) } : {}),
        });
        router.replace(
          `/date-mode/${encodeURIComponent(payload.meetupId)}?${qs.toString()}` as never
        );
      };
      sock.on('date_mode_active', onDateActive);
      cleanup = () => sock.off('date_mode_active', onDateActive);
    });

    return () => {
      active = false;
      cleanup?.();
    };
  }, [matchId, peerName]);

  const handleConfirm = async () => {
    if (!matchId) return;
    const venue = showCustom
      ? {
          venueId: `custom_${customName.trim().toLowerCase().replace(/\s+/g, '_')}`,
          name: customName.trim(),
          address: customAddress.trim() || 'Public spot',
          lat: midpoint.lat,
          lng: midpoint.lng,
        }
      : selected
        ? {
            venueId: selected.venueId,
            name: selected.name,
            address: selected.address,
            lat: selected.lat,
            lng: selected.lng,
          }
        : null;

    if (!venue || !venue.name) return;

    setSubmitting(true);
    try {
      const res = await proximityApi.confirmMeetup({
        matchId,
        venueId: venue.venueId,
        venueName: venue.name,
        venueAddress: venue.address,
        lat: venue.lat,
        lng: venue.lng,
      });
      setMeetup(res);
      if (res.status === 'DATE_MODE_ACTIVE') {
        router.replace(
          `/date-mode/${encodeURIComponent(res.id)}?peerName=${encodeURIComponent(peerName ?? 'Match')}&venueName=${encodeURIComponent(res.venueName)}&lat=${res.lat}&lng=${res.lng}` as never
        );
      }
    } catch (err) {
      Alert.alert(
        'Confirmation failed',
        err instanceof Error ? err.message : 'Could not confirm venue.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openMaps = (lat: number, lng: number, label: string) => {
    const url =
      Platform.OS === 'ios'
        ? `maps://?q=${encodeURIComponent(label)}&ll=${lat},${lng}`
        : `https://maps.google.com/?q=${lat},${lng}`;
    void Linking.openURL(url);
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={{ flex: 1 }}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ResponsiveContainer>
          <ScreenHeader
            title="Meet now"
            subtitle="3 public places near the midpoint."
            onBack={() => router.back()}
          />
        </ResponsiveContainer>

        <ScrollView contentContainerStyle={styles.scrollBody}>
          <ResponsiveContainer>
          {loading ? (
            <View style={{ marginTop: 8 }}>
              <SkeletonCard rows={3} />
              <SkeletonCard rows={3} />
              <SkeletonCard rows={3} />
            </View>
          ) : (
            <>
              {venues.map((v) => {
                const isSelected = !showCustom && selected?.venueId === v.venueId;
                const walkMins = Math.max(
                  1,
                  Math.round(v.distanceFromMidpointMeters / 75)
                );
                return (
                  <AnimatedPressable
                    key={v.venueId}
                    onPress={() => {
                      setShowCustom(false);
                      setSelected(v);
                    }}
                    style={[
                      styles.venueCard,
                      isSelected && styles.venueCardSelected,
                    ]}
                  >
                    <View style={styles.venueTopRow}>
                      <Text style={styles.venueName}>{v.name}</Text>
                      {v.isOpenNow ? (
                        <View style={styles.openBadge}>
                          <Text style={styles.openBadgeText}>Open now</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.venueMeta}>
                      {v.category.toUpperCase()} · {walkMins} min from both
                    </Text>
                    <Text style={styles.venueAddress}>{v.address}</Text>
                  </AnimatedPressable>
                );
              })}

              <Pressable
                onPress={() => setShowCustom((prev) => !prev)}
                style={styles.customToggle}
              >
                <Text style={styles.customToggleText}>
                  {showCustom
                    ? '← Pick from suggested places'
                    : '+ Choose another place'}
                </Text>
              </Pressable>

              {showCustom ? (
                <View style={styles.customBox}>
                  <TextInput
                    value={customName}
                    onChangeText={setCustomName}
                    placeholder="Public café or park name"
                    placeholderTextColor={colors.textPlaceholder}
                    style={styles.input}
                  />
                  <TextInput
                    value={customAddress}
                    onChangeText={setCustomAddress}
                    placeholder="Area / landmark (optional)"
                    placeholderTextColor={colors.textPlaceholder}
                    style={styles.input}
                  />
                </View>
              ) : null}

              <View style={styles.noticeBox}>
                <Text style={styles.noticeText}>
                  Both of you must confirm the same place.
                </Text>
              </View>

              {meetup && meetup.status === 'PENDING_CONFIRMATION' ? (
                <View style={styles.pendingBox}>
                  <Text style={styles.pendingTitle}>
                    Confirmed {meetup.venueName}!
                  </Text>
                  <Text style={styles.pendingBody}>
                    Waiting for {peerName ?? 'your match'} to confirm the same
                    place to enter Date Mode.
                  </Text>
                  <Pressable
                    onPress={() =>
                      openMaps(meetup.lat, meetup.lng, meetup.venueName)
                    }
                    style={styles.mapsBtn}
                  >
                    <Text style={styles.mapsBtnText}>Open in Maps</Text>
                  </Pressable>
                </View>
              ) : null}
            </>
          )}
          </ResponsiveContainer>
        </ScrollView>

        <ResponsiveContainer>
          <View style={styles.footer}>
            <PrimaryGradientButton
              label={submitting ? 'Confirming...' : 'Confirm place'}
              onPress={() => void handleConfirm()}
              disabled={submitting || loading}
            />
          </View>
        </ResponsiveContainer>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    color: colors.brandPrimary,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
  },
  scrollBody: {
    paddingHorizontal: 18,
    paddingBottom: 24,
    gap: 12,
  },
  venueCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    borderWidth: 1.5,
    borderColor: colors.borderDivider,
  },
  venueCardSelected: {
    borderColor: '#16A34A',
    backgroundColor: '#F0FDF4',
  },
  venueTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  venueName: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.brandPrimary,
    flex: 1,
  },
  openBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  openBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#15803D',
  },
  venueMeta: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#15803D',
    marginBottom: 3,
  },
  venueAddress: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
  },
  customToggle: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  customToggleText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textLinkAccent,
  },
  customBox: {
    gap: 8,
  },
  input: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  noticeBox: {
    backgroundColor: colors.surfaceSelectedBand,
    borderRadius: radii.md,
    padding: 12,
  },
  noticeText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  pendingBox: {
    backgroundColor: '#ECFDF5',
    borderRadius: radii.card,
    padding: 16,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    alignItems: 'center',
    gap: 6,
  },
  pendingTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: '#15803D',
  },
  pendingBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: '#065F46',
    textAlign: 'center',
  },
  mapsBtn: {
    marginTop: 6,
    backgroundColor: '#15803D',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radii.pill,
  },
  mapsBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.white,
  },
  footer: {
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
});
