import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/apiClient';
import { datingApi } from '../services/datingApi';
import { acquireBoundedLocation } from '../services/safeLocation';
import { colors, fonts } from '../theme/tokens';
import { readUserLocalJson, removeUserLocalItem, writeUserLocalJson } from '../utils/localCache';

function isPermanentDirectionsError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (
    err.status === 401 ||
    err.status === 403 ||
    err.status === 404 ||
    err.status === 410
  ) {
    return true;
  }
  return (
    err.code === 'DATE_NOT_CONFIRMED' ||
    err.code === 'INVALID_DATE_STATUS' ||
    err.code === 'DATE_INVITE_NOT_FOUND' ||
    err.code === 'FORBIDDEN' ||
    err.code === 'NOT_FOUND' ||
    err.code === 'MATCH_NOT_FOUND' ||
    err.code === 'UNMATCHED' ||
    err.code === 'BLOCKED' ||
    err.code === 'USER_BLOCKED'
  );
}

interface Step {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
}

interface VenueInfo {
  name: string;
  address?: string;
  lat?: number;
  lng?: number;
  placeId?: string;
  directionsUrl?: string;
}

interface DirectionsData {
  durationSeconds: number;
  distanceMeters: number;
  polyline?: string;
  departureTime: string;
  arrivalTime: string;
  recommendedDepartureTime: string;
  steps: Step[];
  trafficConditions?: 'UNKNOWN' | 'LIGHT' | 'MODERATE' | 'HEAVY';
  venue?: VenueInfo;
}

const VENUE_CACHE_PREFIX = 'confirmed_venue_';

function buildExternalMapsUrl(venue: VenueInfo): string | null {
  if (venue.directionsUrl) return venue.directionsUrl;
  if (typeof venue.lat === 'number' && typeof venue.lng === 'number') {
    const base = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${venue.lat},${venue.lng}`)}`;
    return venue.placeId
      ? `${base}&destination_place_id=${encodeURIComponent(venue.placeId)}`
      : base;
  }
  if (venue.address || venue.name) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([venue.name, venue.address].filter(Boolean).join(' '))}`;
  }
  return null;
}

export default function DirectionsScreen() {
  const { dateId } = useLocalSearchParams<{ dateId?: string }>();
  const { user } = useAuth();
  const userId = user?.id;
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [directions, setDirections] = useState<DirectionsData | null>(null);
  const [venue, setVenue] = useState<VenueInfo | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchDirections = useCallback(async () => {
    if (!dateId || typeof dateId !== 'string' || !dateId.trim()) {
      setError('Date identifier is missing. Please open Directions from a confirmed date.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const cacheKey = `${VENUE_CACHE_PREFIX}${dateId}`;
    const cachedVenue = await readUserLocalJson<VenueInfo>(userId, cacheKey);
    if (cachedVenue) {
      setVenue(cachedVenue);
    }

    // Load confirmed venue details so venue card works when GPS/routing fails offline,
    // but clear cached venue immediately if the date is cancelled or authorization is revoked.
    try {
      const detailsRes = await datingApi.getDateDetails(dateId);
      const inv = detailsRes.dateInvite;
      if (inv.status !== 'ACCEPTED') {
        await removeUserLocalItem(userId, cacheKey);
        setVenue(null);
        setDirections(null);
        setError('Directions are only available for confirmed dates.');
        setLoading(false);
        return;
      }
      const loadedVenue: VenueInfo = {
        name: inv.spotName,
        ...(inv.address ? { address: inv.address } : {}),
        ...(typeof inv.lat === 'number' && Number.isFinite(inv.lat) ? { lat: inv.lat } : {}),
        ...(typeof inv.lng === 'number' && Number.isFinite(inv.lng) ? { lng: inv.lng } : {}),
        ...(inv.placeId ? { placeId: inv.placeId } : {}),
      };
      setVenue(loadedVenue);
      await writeUserLocalJson(userId, cacheKey, loadedVenue);
    } catch (detailsErr) {
      if (isPermanentDirectionsError(detailsErr)) {
        await removeUserLocalItem(userId, cacheKey);
        setVenue(null);
        setDirections(null);
        setError(
          detailsErr instanceof Error
            ? detailsErr.message
            : 'Directions are unavailable for this date.'
        );
        setLoading(false);
        return;
      }
      // Keep cached venue only for temporary connectivity failures
    }

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('Location permission is required to compute turn-by-turn directions.');
        setLoading(false);
        return;
      }

      const loc = await acquireBoundedLocation({
        timeoutMs: 8_000,
        accuracy: Location.Accuracy.Balanced,
        requireForegroundPermission: false,
      });
      if (!loc) {
        setError('Unable to determine your current GPS location in time. Tap Retry or Open Maps.');
        setLoading(false);
        return;
      }

      const res = await datingApi.getDirections(dateId, {
        originLat: loc.latitude,
        originLng: loc.longitude,
      });

      setDirections(res);
      if (res.venue) {
        setVenue(res.venue);
        await writeUserLocalJson(userId, cacheKey, res.venue);
      }
    } catch (err) {
      if (isPermanentDirectionsError(err)) {
        await removeUserLocalItem(userId, cacheKey);
        setVenue(null);
        setDirections(null);
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load directions. Please check your internet connection and try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [dateId, userId]);

  const handleOpenMaps = useCallback(async () => {
    if (!venue) return;
    const url = buildExternalMapsUrl(venue);
    if (!url) {
      setError('Maps link unavailable for this venue. Copy the address below instead.');
      return;
    }
    try {
      const supported =
        Platform.OS === 'web' ? true : await Linking.canOpenURL(url);
      if (!supported) {
        setError('No maps application is available to open this link. Copy the address below.');
        return;
      }
      await Linking.openURL(url);
    } catch {
      setError('Unable to open Maps app. You can copy the address below or retry.');
    }
  }, [venue]);

  const handleCopyAddress = useCallback(async () => {
    const text = [venue?.name, venue?.address].filter(Boolean).join(', ');
    if (!text) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        await Clipboard.setStringAsync(text);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      return;
    } catch {
      // Fall through to Alert fallback only if clipboard access fails
    }
    Alert.alert('Venue Address', text);
  }, [venue]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDirections();
    }, 0);
    return () => clearTimeout(timer);
  }, [dateId, fetchDirections]);

  const formatDuration = (seconds: number) => {
    const mins = Math.ceil(seconds / 60);
    if (mins < 60) return `${mins} min`;
    const hrs = Math.floor(mins / 60);
    const remainingMins = mins % 60;
    return `${hrs}h ${remainingMins}m`;
  };

  const formatDistance = (meters: number) => {
    if (meters < 1000) return `${meters}m`;
    return `${(meters / 1000).toFixed(1)}km`;
  };

  const formatTime = (isoString: string) => {
    return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const renderStep = ({ item }: { item: Step }) => (
    <View style={styles.stepItem}>
      <Text style={styles.stepInstruction}>{item.instruction.replace(/<[^>]*>?/gm, '')}</Text>
      <Text style={styles.stepMeta}>
        {formatDistance(item.distanceMeters)} • {formatDuration(item.durationSeconds)}
      </Text>
    </View>
  );

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={10}>
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <Text style={styles.title}>Directions</Text>
        <View style={styles.placeholder} />
      </View>

      {venue ? (
        <View style={styles.venueCard} testID="directions-venue-card">
          <Text style={styles.venueName}>{venue.name}</Text>
          {venue.address ? (
            <Text style={styles.venueAddress}>{venue.address}</Text>
          ) : null}
          <View style={styles.venueActionsRow}>
            {buildExternalMapsUrl(venue) ? (
              <Pressable
                style={styles.venueActionBtn}
                onPress={handleOpenMaps}
                testID="directions-open-maps"
              >
                <Text style={styles.venueActionBtnText}>Open Maps</Text>
              </Pressable>
            ) : null}
            {venue.address || venue.name ? (
              <Pressable
                style={styles.venueSecondaryBtn}
                onPress={() => void handleCopyAddress()}
                testID="directions-copy-address"
              >
                <Text style={styles.venueSecondaryBtnText}>
                  {copied ? 'Copied!' : 'Copy Address'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.brandPrimary} />
          <Text style={styles.loadingText}>Computing optimal route...</Text>
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <View style={styles.errorActionsRow}>
            {dateId ? (
              <Pressable style={styles.retryBtn} onPress={fetchDirections} testID="directions-retry">
                <Text style={styles.retryBtnText}>Retry</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.secondaryActionBtn}
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace('/upcoming-dates' as never)
              }
              testID="directions-back-btn"
            >
              <Text style={styles.secondaryActionBtnText}>
                {dateId ? 'Back' : 'Upcoming Dates'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : directions ? (
        <View style={{ flex: 1 }}>
          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <View>
                <Text style={styles.summaryValue}>{formatDuration(directions.durationSeconds)}</Text>
                <Text style={styles.summaryLabel}>{formatDistance(directions.distanceMeters)}</Text>
              </View>
              <View style={styles.divider} />
              <View>
                <Text style={styles.summaryValue}>{formatTime(directions.arrivalTime)}</Text>
                <Text style={styles.summaryLabel}>Arrival time</Text>
              </View>
            </View>

            <View style={styles.departureInfo}>
              <Text style={styles.departureText}>
                Recommended departure: <Text style={styles.bold}>{formatTime(directions.recommendedDepartureTime)}</Text>
              </Text>
              {directions.trafficConditions && directions.trafficConditions !== 'UNKNOWN' && (
                <Text style={[
                  styles.trafficText,
                  directions.trafficConditions === 'HEAVY' ? styles.trafficHeavy :
                  directions.trafficConditions === 'MODERATE' ? styles.trafficModerate : styles.trafficLight
                ]}>
                  Traffic: {directions.trafficConditions.toLowerCase()}
                </Text>
              )}
            </View>
          </View>

          <FlatList
            data={directions.steps}
            keyExtractor={(_, index) => index.toString()}
            renderItem={renderStep}
            contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 20 }]}
            ListHeaderComponent={<Text style={styles.listHeader}>Step-by-step</Text>}
          />

          <View style={[styles.bottomAction, { paddingBottom: insets.bottom + 16 }]}>
             <Pressable
              style={styles.arrivalBtn}
              onPress={() => router.push({
                pathname: '/arrival-status',
                params: { dateId }
              } as never)}
            >
              <Text style={styles.arrivalBtnText}>I&apos;m on my way</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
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
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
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
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  loadingText: {
    marginTop: 16,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
  },
  retryBtn: {
    paddingHorizontal: 24,
    paddingVertical: 10,
    backgroundColor: colors.brandPrimary,
    borderRadius: 20,
  },
  retryBtnText: {
    color: 'white',
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  venueCard: {
    marginHorizontal: 16,
    marginTop: 8,
    padding: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2C9F9',
  },
  venueName: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  venueAddress: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
  },
  venueActionsRow: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 10,
  },
  venueActionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: colors.brandPrimary,
  },
  venueActionBtnText: {
    color: 'white',
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  venueSecondaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: '#F3E8FF',
  },
  venueSecondaryBtnText: {
    color: colors.brandPrimary,
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  errorActionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  secondaryActionBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#F3E8FF',
    borderRadius: 20,
  },
  secondaryActionBtnText: {
    color: colors.brandPrimary,
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  summaryCard: {
    margin: 16,
    padding: 20,
    backgroundColor: 'white',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginBottom: 16,
  },
  summaryValue: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  summaryLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  divider: {
    width: 1,
    height: 40,
    backgroundColor: '#E2C9F9',
  },
  departureInfo: {
    borderTopWidth: 1,
    borderTopColor: '#F0E0FF',
    paddingTop: 12,
    alignItems: 'center',
  },
  departureText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textPrimary,
  },
  bold: {
    fontFamily: fonts.bold,
  },
  trafficText: {
    marginTop: 4,
    fontFamily: fonts.bold,
    fontSize: 12,
    textTransform: 'uppercase',
  },
  trafficLight: { color: '#27AE60' },
  trafficModerate: { color: '#F2994A' },
  trafficHeavy: { color: '#EB5757' },
  listContent: {
    paddingHorizontal: 16,
  },
  listHeader: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
    marginBottom: 12,
    marginTop: 8,
  },
  stepItem: {
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
    padding: 14,
    borderRadius: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#F3E7FE',
  },
  stepInstruction: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
  },
  stepMeta: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
  },
  bottomAction: {
    padding: 16,
    backgroundColor: 'transparent',
  },
  arrivalBtn: {
    backgroundColor: colors.brandPrimary,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  arrivalBtnText: {
    color: 'white',
    fontFamily: fonts.bold,
    fontSize: 16,
  },
});
