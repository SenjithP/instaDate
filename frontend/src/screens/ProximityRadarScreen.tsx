import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line } from 'react-native-svg';
import { ProfileBackground } from '../components/ProfileBackground';
import { FiltersModal } from '../components/discover/FiltersModal';
import { EmergencyContactModal } from '../components/proximity/EmergencyContactModal';
import { NearbyProfileModal } from '../components/proximity/NearbyProfileModal';
import { ProximityMatchModal } from '../components/proximity/ProximityMatchModal';
import { AnimatedPressable } from '../components/ui/AnimatedPressable';
import { ResponsiveContainer } from '../components/ui/ResponsiveContainer';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { SurfaceCard } from '../components/ui/SurfaceCard';
import { useAuth } from '../context/AuthContext';
import { useDiscovery } from '../context/DiscoveryContext';
import { useNetwork } from '../providers/NetworkProvider';
import { pushCurrentLocationOnce } from '../services/backgroundDiscovery';
import {
  datingApi,
  type DiscoveryFilters,
} from '../services/datingApi';
import {
  proximityApi,
  type NearbyRadarUser,
} from '../services/proximityApi';
import { getConnectedSocket } from '../services/socketClient';
import { colors, fonts, radii, shadows } from '../theme/tokens';
import { resolveDiscoveryActionGate } from '../utils/communityRulesFlow';
import {
  executeWithdrawInterest,
  pruneExpiredPendingInterests,
  reconcilePendingInterestsFromServer,
  removePendingInterestById,
  removePendingInterestByPeerId,
  upsertPendingInterest,
  type PendingInterestState,
} from '../utils/interestWithdrawal';
import { saveActiveInterestId } from '../utils/pendingInterestStorage';

const RADAR_SIZE = 300;
const CENTER = RADAR_SIZE / 2;

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getDotPosition(angleDeg: number, distanceBand: string | null) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  // Map 0..3000 m onto 3 rings: 500 m (r=46), 1.5 km (r=90), 3 km (r=134)
  const numericMatch = distanceBand ? distanceBand.match(/(\d+(?:\.\d+)?)/) : null;
  const rawNum = numericMatch ? Number(numericMatch[1]) : 1500;
  const distM = distanceBand && /km/i.test(distanceBand) ? rawNum * 1000 : rawNum;
  const clamped = Math.min(3000, Math.max(0, distM));
  let r: number;
  if (clamped <= 500) {
    r = 26 + (clamped / 500) * 20;
  } else if (clamped <= 1500) {
    r = 46 + ((clamped - 500) / 1000) * 44;
  } else {
    r = 90 + ((clamped - 1500) / 1500) * 44;
  }
  // When distance is hidden (incognito/hide-distance), center the dot so no
  // precise position is revealed on the radar.
  const radius = distanceBand ? r : 0;
  return {
    left: CENTER + radius * Math.cos(rad) - 22,
    top: CENTER + radius * Math.sin(rad) - 22,
  };
}

export function ProximityRadarScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const {
    isDiscoveryOn,
    remainingSeconds,
    isLoadingState,
    stopDiscovery,
  } = useDiscovery();
  const reducedMotion = useReducedMotion();
  const { isOnline, isOffline, reconnectGeneration, needsFreshGps, markGpsValidated } = useNetwork();
  const isOnlineRef = useRef(isOnline);
  const reconnectGenRef = useRef(reconnectGeneration);

  // Declare all state and refs at the top level
  const [viewMode, setViewMode] = useState<'RADAR' | 'LIST'>('RADAR');
  const [nearby, setNearby] = useState<NearbyRadarUser[]>([]);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [nearbyNeedsLocation, setNearbyNeedsLocation] = useState(false);
  const hasLoadedOnceRef = useRef(false);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [filters, setFilters] = useState<DiscoveryFilters>({
    maxDistanceKm: 3,
    minAge: 18,
    maxAge: 45,
    freeNowOnly: false,
  });
  const [pendingFilters, setPendingFilters] = useState<DiscoveryFilters | null>(null);
  const [selectedDot, setSelectedDot] = useState<NearbyRadarUser | null>(null);
  const selectedDotRef = useRef<NearbyRadarUser | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [profileModalPerson, setProfileModalPerson] =
    useState<NearbyRadarUser | null>(null);
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [matchPopup, setMatchPopup] = useState<{
    matchId: string;
    partnerUserId?: string;
    partnerName: string;
    partnerPhotoUrl?: string | null;
    sharedInterests?: string[];
  } | null>(null);
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [pendingInterests, setPendingInterests] = useState<PendingInterestState[]>([]);
  const [withdrawingIds, setWithdrawingIds] = useState<Record<string, boolean>>({});
  const [stopError, setStopError] = useState<string | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeUserIdRef = useRef<string | null>(user?.id ?? null);
  const isDiscoveryOnRef = useRef<boolean>(isDiscoveryOn);
  const wasDiscoveryOnRef = useRef<boolean>(isDiscoveryOn);
  const explicitlyStoppedRef = useRef<boolean>(false);
  const pulse = useSharedValue(0);
  const sweep = useSharedValue(0);

  // Load saved filters from server on mount (Issue 4)
  const loadSavedFilters = useCallback(async () => {
    try {
      const res = await datingApi.getDiscoverFeed();
      const appliedFilters = res.appliedFilters;
      setFilters({
        maxDistanceKm: appliedFilters.maxDistanceKm ?? 3,
        minAge: appliedFilters.minAge ?? 18,
        maxAge: appliedFilters.maxAge ?? 45,
        freeNowOnly: appliedFilters.freeNowOnly ?? false,
        intentions: appliedFilters.intentions,
      });
    } catch {
      // Fall back to default filters on error
      setFilters({
        maxDistanceKm: 3,
        minAge: 18,
        maxAge: 45,
        freeNowOnly: false,
      });
    }
  }, []);

  const handleLocationFailure = useCallback((err: unknown) => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    const isLocError =
      code === 'LOCATION_REQUIRED' ||
      code === 'INACCURATE_LOCATION' ||
      code === 'STALE_LOCATION' ||
      code === 'PERMISSION_DENIED';
    if (isLocError) {
      setNearbyNeedsLocation(true);
      setNearbyError(
        'Live GPS is unavailable or out of date. Update location to continue discovering nearby.'
      );
    } else {
      setNearbyNeedsLocation(false);
      setNearbyError(
        'Could not refresh nearby people. Check your connection and try again.'
      );
    }
  }, []);

  // Load saved filters on mount and when discovery turns on (Issue 4)
  useEffect(() => {
    let active = true;
    void (async () => {
      if (!active) return;
      await loadSavedFilters();
    })();
    return () => {
      active = false;
    };
  }, [loadSavedFilters]);

  // Reload filters when discovery turns on
  useEffect(() => {
    if (!isDiscoveryOn) return;
    let active = true;
    void (async () => {
      if (!active) return;
      await loadSavedFilters();
    })();
    return () => {
      active = false;
    };
  }, [isDiscoveryOn, loadSavedFilters]);

  useEffect(() => {
    selectedDotRef.current = selectedDot;
  }, [selectedDot]);

  useEffect(() => {
    activeUserIdRef.current = user?.id ?? null;
  }, [user?.id]);

  useEffect(() => {
    isDiscoveryOnRef.current = isDiscoveryOn;
  }, [isDiscoveryOn]);

  const showTemporaryBanner = useCallback((text: string, durationMs = 6000) => {
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current);
    }
    setBannerText(text);
    bannerTimerRef.current = setTimeout(() => {
      setBannerText(null);
      bannerTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) {
        clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  // Clear local pending interests on logout or account switch to prevent cross-account leakage
  useEffect(() => {
    const t = setTimeout(() => {
      setPendingInterests([]);
      setWithdrawingIds({});
    }, 0);
    return () => clearTimeout(t);
  }, [user?.id]);

  // Periodically prune only expired pending interests while keeping non-expired ones active
  useEffect(() => {
    if (pendingInterests.length === 0) return;
    const interval = setInterval(() => {
      setPendingInterests((prev) => pruneExpiredPendingInterests(prev));
    }, 5000);
    return () => clearInterval(interval);
  }, [pendingInterests.length]);

  const refreshPendingInterests = useCallback(async () => {
    const requestUserId = user?.id ?? null;
    if (!requestUserId) {
      setPendingInterests([]);
      return;
    }
    try {
      const res = await proximityApi.getPendingSentInterests();
      // Prevent an in-flight response from a previous account populating another account's state
      if (activeUserIdRef.current !== requestUserId) {
        return;
      }
      setPendingInterests(
        reconcilePendingInterestsFromServer(
          (res.interests ?? []).map((item) => ({
            id: item.id,
            toUserId: item.toUserId,
            toName: item.toName,
            expiresAt: item.expiresAt,
          }))
        )
      );
    } catch {
      // Preserve current pending list on transient network failure
    }
  }, [user?.id]);

  // Independently restore/refresh pending interests even when discovery is OFF
  useEffect(() => {
    if (!user?.id) return;
    const initTimer = setTimeout(() => {
      void refreshPendingInterests();
    }, 0);
    const pollTimer = setInterval(() => {
      void refreshPendingInterests();
    }, 15_000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(pollTimer);
    };
  }, [user?.id, refreshPendingInterests]);

  useEffect(() => {
    if (isDiscoveryOn) {
      explicitlyStoppedRef.current = false;
    } else if (wasDiscoveryOnRef.current && !explicitlyStoppedRef.current) {
      wasDiscoveryOnRef.current = false;
      router.replace('/live-session-ended?reason=expired' as never);
      return;
    }
    wasDiscoveryOnRef.current = isDiscoveryOn;
  }, [isDiscoveryOn, router]);

  const pulseRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 0.45 + pulse.value * 0.55 }],
    opacity: 0.65 * (1 - pulse.value),
  }));

  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${sweep.value}deg` }],
  }));

  const nearbyRequest = useRef(0);
  const needsFreshGpsRef = useRef(needsFreshGps);
  const gpsPromiseRef = useRef<{
    gen: number;
    promise: Promise<{ latitude: number; longitude: number } | null>;
  } | null>(null);

  useEffect(() => {
    isOnlineRef.current = isOnline;
    reconnectGenRef.current = reconnectGeneration;
    needsFreshGpsRef.current = needsFreshGps;
    if (!isOnline) {
      // Immediately invalidate any pending response, clear GPS cache, and clear stale Radar pins
      nearbyRequest.current += 1;
      gpsPromiseRef.current = null;
      void Promise.resolve().then(() => {
        if (!isOnlineRef.current) {
          setNearby([]);
          setSelectedDot(null);
          setProfileModalPerson(null);
          setNearbyError('You are offline. Reconnect with fresh GPS to view nearby people.');
        }
      });
    }
  }, [isOnline, reconnectGeneration, needsFreshGps]);

  const ensureFreshLocation = useCallback(async (): Promise<boolean> => {
    if (!isOnlineRef.current) return false;
    if (!needsFreshGpsRef.current) return true;
    const targetGen = reconnectGenRef.current;
    if (!gpsPromiseRef.current || gpsPromiseRef.current.gen !== targetGen) {
      const promise = pushCurrentLocationOnce(true).finally(() => {
        if (gpsPromiseRef.current?.promise === promise) {
          gpsPromiseRef.current = null;
        }
      });
      gpsPromiseRef.current = { gen: targetGen, promise };
    }
    const coords = await gpsPromiseRef.current.promise;
    if (!isOnlineRef.current || targetGen !== reconnectGenRef.current) {
      return false;
    }
    if (!coords) {
      needsFreshGpsRef.current = true;
      return false;
    }
    needsFreshGpsRef.current = false;
    markGpsValidated(targetGen);
    return true;
  }, [markGpsValidated]);

  const fetchNearby = useCallback(
    async (overrideFilters?: DiscoveryFilters) => {
      if (!isDiscoveryOn || !isOnlineRef.current) return;
      if (!filters) return;
      const request = ++nearbyRequest.current;
      const activeFilters = overrideFilters ?? filters;
      const isInitial = !hasLoadedOnceRef.current;
      if (isInitial) {
        setLoadingNearby(true);
      }
      try {
        const hasFreshLocation = await ensureFreshLocation();
        if (request !== nearbyRequest.current || !isDiscoveryOnRef.current || !isOnlineRef.current) return;
        if (!hasFreshLocation) {
          setNearby([]);
          setSelectedDot(null);
          setProfileModalPerson(null);
          setNearbyNeedsLocation(true);
          setNearbyError('Fresh GPS location is required to resume Radar.');
          return;
        }
        const res = await proximityApi.getNearby({
          maxDistanceKm: activeFilters.maxDistanceKm,
          minAge: activeFilters.minAge,
          maxAge: activeFilters.maxAge,
          freeNowOnly: activeFilters.freeNowOnly,
          intentions: activeFilters.intentions,
        });
        if (request !== nearbyRequest.current || !isDiscoveryOnRef.current || !isOnlineRef.current) return;
        const nextList = res.nearby ?? [];
        setNearbyError(null);
        setNearbyNeedsLocation(false);
        setNearby((prev) => {
          const prevSig = prev
            .map((p) => `${p.userId}:${p.distanceBand}:${p.approximateAngleDeg}`)
            .join('|');
          const nextSig = nextList
            .map((p) => `${p.userId}:${p.distanceBand}:${p.approximateAngleDeg}`)
            .join('|');
          return prevSig === nextSig ? prev : nextList;
        });
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (request !== nearbyRequest.current || !isDiscoveryOnRef.current) return;
        // Clear stale profiles immediately when GPS or network refresh fails
        setNearby([]);
        setSelectedDot(null);
        setProfileModalPerson(null);
        handleLocationFailure(err);
      } finally {
        if (request === nearbyRequest.current) {
          setLoadingNearby(false);
        }
      }
    },
    [ensureFreshLocation, filters, isDiscoveryOn, handleLocationFailure]
  );

  useEffect(() => {
    if (reconnectGeneration > 0 && !isOffline && isDiscoveryOn) {
      void Promise.resolve().then(() => {
        if (isOnlineRef.current && isDiscoveryOnRef.current) {
          void fetchNearby();
        }
      });
    }
  }, [reconnectGeneration, isOffline, isDiscoveryOn, fetchNearby]);

  const handleApplyFilters = useCallback(
    async (nextFilters: DiscoveryFilters) => {
      const clamped: DiscoveryFilters = {
        ...nextFilters,
        maxDistanceKm: Math.min(3, Math.max(1, nextFilters.maxDistanceKm)),
        minAge: Math.max(18, nextFilters.minAge),
        maxAge: Math.max(Math.max(18, nextFilters.minAge), nextFilters.maxAge),
      };
      setPendingFilters(clamped);
      try {
        await datingApi.updateFilters(clamped);
        setFilters(clamped);
        setPendingFilters(null);
        await fetchNearby(clamped);
        setFilterError(null);
      } catch (err) {
        setFilterError(
          err instanceof Error
            ? err.message
            : 'Unable to save filters right now. Please try again.'
        );
      }
    },
    [fetchNearby]
  );

  // Filter error retry handler (Issue 3)
  const retrySaveFilters = useCallback(async () => {
    const targetFilters = pendingFilters ?? filters;
    setFilterError(null);
    try {
      await datingApi.updateFilters(targetFilters);
      setFilters(targetFilters);
      setPendingFilters(null);
      await fetchNearby(targetFilters);
    } catch (err) {
      setFilterError(
        err instanceof Error
          ? err.message
          : 'Unable to save filters right now. Please try again.'
      );
    }
  }, [pendingFilters, filters, fetchNearby]);

  const handleStopLive = useCallback(async () => {
    explicitlyStoppedRef.current = true;
    try {
      await stopDiscovery();
    } catch (err) {
      setStopError(
        err instanceof Error
          ? err.message
          : 'Unable to stop Live session right now. Please try again.'
      );
      return;
    }
    router.replace('/live-session-ended?reason=stopped' as never);
  }, [router, stopDiscovery]);

  useEffect(() => {
    if (!isDiscoveryOn) {
      hasLoadedOnceRef.current = false;
      const t = setTimeout(() => {
        setNearby([]);
        setSelectedDot(null);
        setProfileModalPerson(null);
        setLoadingNearby(false);
      }, 0);
      return () => clearTimeout(t);
    }
    const initialTimer = setTimeout(() => {
      void fetchNearby();
      void refreshPendingInterests();
    }, 0);
    const timer = setInterval(() => {
      void fetchNearby();
      void refreshPendingInterests();
    }, 15_000);
    return () => {
      // Intentionally increment to invalidate any pending request on unmount
      nearbyRequest.current++;
      clearTimeout(initialTimer);
      clearInterval(timer);
    };
  }, [isDiscoveryOn, fetchNearby, refreshPendingInterests]);

  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | undefined;
    void getConnectedSocket().then((socket) => {
      if (!socket || !active) return;
      const onMatchCreated = (payload: {
        matchId: string;
        partnerUserId?: string;
        sharedInterests?: string[];
      }) => {
        const current = selectedDotRef.current;
        if (payload.partnerUserId) {
          setPendingInterests((prev) =>
            removePendingInterestByPeerId(prev, payload.partnerUserId)
          );
        }
        void refreshPendingInterests();
        setMatchPopup({
          matchId: payload.matchId,
          partnerUserId: payload.partnerUserId,
          partnerName: current?.name ?? 'Your Match',
          partnerPhotoUrl: current?.primaryPhoto ?? null,
          sharedInterests: payload.sharedInterests ?? [],
        });
      };
      socket.on('match_created', onMatchCreated);
      cleanup = () => {
        socket.off('match_created', onMatchCreated);
      };
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [selectedDot, refreshPendingInterests]);

  const handleTurnOn = async () => {
    const rulesGate = resolveDiscoveryActionGate(user);
    if (rulesGate) {
      router.push(rulesGate as never);
      return;
    }
    router.push('/go-live/intentions' as never);
  };

  const handleSkip = async (userId: string) => {
    await proximityApi.sendInterest({ toUserId: userId, action: 'SKIP' });
    const remaining = nearby.filter((p) => p.userId !== userId);
    setNearby(remaining);
    setSelectedDot(null);
    setProfileModalPerson(remaining[0] ?? null);
  };

  const handleInterested = async (userId: string) => {
    const targetPerson = nearby.find((p) => p.userId === userId) ?? selectedDot;
    const res = await proximityApi.sendInterest({
      toUserId: userId,
      action: 'INTERESTED',
    });
    const remaining = nearby.filter((p) => p.userId !== userId);
    setNearby(remaining);
    setSelectedDot(null);
    if (res.matched && res.match) {
      setPendingInterests((prev) => removePendingInterestByPeerId(prev, userId));
      setProfileModalPerson(null);
      setMatchPopup({
        matchId: res.match.id,
        partnerUserId: userId,
        partnerName: targetPerson?.name ?? 'Your Match',
        partnerPhotoUrl: targetPerson?.primaryPhoto ?? null,
        sharedInterests: res.sharedInterests ?? [],
      });
    } else if (res.interest) {
      setProfileModalPerson(null);
      const nextItem: PendingInterestState = {
        id: res.interest.id,
        toUserId: userId,
        toName: targetPerson?.name ?? 'Nearby user',
        expiresAt: res.interest.expiresAt,
      };
      setPendingInterests((prev) => upsertPendingInterest(prev, nextItem));
      if (user?.id) {
        void saveActiveInterestId(user.id, nextItem.id);
      }
      router.push(
        `/interest-sent?interestId=${encodeURIComponent(nextItem.id)}&toUserId=${encodeURIComponent(userId)}&toName=${encodeURIComponent(nextItem.toName)}&expiresAt=${encodeURIComponent(nextItem.expiresAt)}` as never
      );
    } else {
      setProfileModalPerson(remaining[0] ?? null);
    }
  };

  const handleWithdrawPending = async (target: PendingInterestState) => {
    if (withdrawingIds[target.id]) return;
    setWithdrawingIds((prev) => ({ ...prev, [target.id]: true }));
    try {
      const outcome = await executeWithdrawInterest({
        pendingInterest: target,
        isWithdrawing: false,
        withdrawFn: (id) => proximityApi.withdrawInterest(id),
      });
      if (outcome.kind === 'IGNORED') return;
      if (outcome.clearPending) {
        setPendingInterests((prev) => removePendingInterestById(prev, target.id));
      }
      showTemporaryBanner(outcome.message);
      if (outcome.refresh) {
        await refreshPendingInterests();
        if (isDiscoveryOnRef.current) {
          await fetchNearby();
        }
      }
    } finally {
      setWithdrawingIds((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
    }
  };

  const myPhotoUrl = useMemo(
    () => user?.avatarUrl ?? null,
    [user?.avatarUrl]
  );

  const renderPendingSection = () => (
    <>
      {bannerText ? (
        <View style={styles.toastBanner}>
          <Text style={styles.toastBannerText}>{bannerText}</Text>
        </View>
      ) : null}

      {pendingInterests.map((item) => {
        const busy = Boolean(withdrawingIds[item.id]);
        return (
          <View key={item.id} style={styles.toastBanner}>
            <Text style={styles.toastBannerText}>
              Interest pending for {item.toName}
            </Text>
            <Pressable
              disabled={busy}
              onPress={() => void handleWithdrawPending(item)}
              style={{ marginTop: 6, alignSelf: 'flex-end', opacity: busy ? 0.6 : 1 }}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700', textDecorationLine: 'underline' }}>
                {busy ? 'Withdrawing...' : 'Withdraw'}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </>
  );

  return (
    <LinearGradient colors={colors.canvasGradient} style={{ flex: 1 }}>
      <ProfileBackground />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {!isDiscoveryOn ? (
          <View style={styles.lockedWrap}>
            <ResponsiveContainer>
              <View style={styles.utilityHeaderRow}>
                <Pressable
                  onPress={() => router.replace('/(tabs)' as never)}
                  style={styles.utilityBtn}
                  testID="radar-back-button"
                >
                  <Text style={styles.utilityBtnText}>Back</Text>
                </Pressable>
                <View style={styles.utilityRightRow}>
                  <Pressable
                    onPress={() => router.push('/help-center' as never)}
                    style={styles.utilityBtn}
                    testID="radar-help-button"
                  >
                    <Text style={styles.utilityBtnText}>Help</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => router.replace('/(tabs)' as never)}
                    style={styles.utilityBtn}
                    testID="radar-exit-button"
                  >
                    <Text style={styles.utilityBtnText}>Exit</Text>
                  </Pressable>
                </View>
              </View>
              <SurfaceCard style={styles.lockedCard}>
                <Text style={styles.lockedTitle}>Proximity Radar</Text>
                <Text style={styles.lockedSubtitle}>
                  Turn ON to discover verified people within 3 km.
                </Text>
                <AnimatedPressable
                  onPress={() => void handleTurnOn()}
                  disabled={isLoadingState}
                  style={styles.turnOnBtn}
                  testID="radar-turn-on-button"
                >
                  <Text style={styles.turnOnBtnText}>
                    {isLoadingState ? 'Turning ON...' : 'Turn ON'}
                  </Text>
                </AnimatedPressable>
              </SurfaceCard>
              <View style={{ marginTop: 12 }}>
                {renderPendingSection()}
              </View>
            </ResponsiveContainer>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <ResponsiveContainer>
            {/* Utility Navigation Row */}
            <View style={styles.utilityHeaderRow}>
              <Pressable
                onPress={() => router.replace('/(tabs)' as never)}
                style={styles.utilityBtn}
                testID="radar-back-button"
              >
                <Text style={styles.utilityBtnText}>← Back</Text>
              </Pressable>
              <View style={styles.utilityRightRow}>
                <Pressable
                  onPress={() => router.push('/help-center' as never)}
                  style={styles.utilityBtn}
                  testID="radar-help-button"
                >
                  <Text style={styles.utilityBtnText}>Help</Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleStopLive()}
                  style={styles.utilityBtn}
                  testID="radar-exit-button"
                >
                  <Text style={styles.utilityBtnText}>Exit</Text>
                </Pressable>
              </View>
            </View>

            {/* Top Bar */}
            <View style={styles.topBar}>
              <View style={styles.livePill}>
                <View style={styles.liveDot} />
                <Text style={styles.livePillText}>
                  Live · {formatTimer(remainingSeconds)}
                </Text>
              </View>

              <View style={styles.topBarActions}>
                <Pressable
                  onPress={() => setFiltersVisible(true)}
                  style={styles.toggleBtn}
                  testID="radar-filters-button"
                >
                  <Text style={styles.toggleBtnText}>Filters</Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    setViewMode((v) => (v === 'RADAR' ? 'LIST' : 'RADAR'))
                  }
                  style={styles.toggleBtn}
                  testID="radar-view-people-button"
                >
                  <Text style={styles.toggleBtnText}>
                    {viewMode === 'RADAR' ? 'View People' : 'Radar View'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {filterError && filters ? (
              <View style={styles.errorBanner} testID="radar-filter-error-banner">
                <Text style={styles.errorBannerText}>{filterError}</Text>
                <View style={styles.errorBannerActions}>
                  <Pressable
                    onPress={() => {
                      setFilterError(null);
                      void retrySaveFilters();
                    }}
                    style={styles.retryBtn}
                    testID="radar-filter-retry-button"
                  >
                    <Text style={styles.retryBtnText}>Retry</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {nearbyError ? (
              <View style={styles.errorBanner} testID="radar-error-banner">
                <Text style={styles.errorBannerText}>{nearbyError}</Text>
                <View style={styles.errorBannerActions}>
                  <Pressable
                    onPress={() => void fetchNearby()}
                    style={styles.retryBtn}
                    testID="radar-retry-button"
                  >
                    <Text style={styles.retryBtnText}>Retry</Text>
                  </Pressable>
                  {nearbyNeedsLocation ? (
                    <Pressable
                      onPress={() => router.push('/location-unavailable' as never)}
                      style={styles.retryBtn}
                      testID="radar-fix-location-button"
                    >
                      <Text style={styles.retryBtnText}>Update Location</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}

            {renderPendingSection()}

            {viewMode === 'RADAR' ? (
              <View style={styles.radarContainer}>
                <View style={styles.radarCircleBox}>
                  <Svg width={RADAR_SIZE} height={RADAR_SIZE}>
                    {/* Outer solid 3 km ring */}
                    <Circle
                      cx={CENTER}
                      cy={CENTER}
                      r={134}
                      stroke="#7E3AF2"
                      strokeWidth={2}
                      fill="rgba(126, 58, 242, 0.05)"
                    />
                    {/* Middle dashed 1.5 km ring */}
                    <Circle
                      cx={CENTER}
                      cy={CENTER}
                      r={90}
                      stroke="#9C5CE8"
                      strokeWidth={1.5}
                      strokeDasharray="6 6"
                      fill="rgba(255,255,255,0.22)"
                    />
                    {/* Inner dashed 500 m ring */}
                    <Circle
                      cx={CENTER}
                      cy={CENTER}
                      r={46}
                      stroke="#9C5CE8"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      fill="rgba(255,255,255,0.48)"
                    />
                    <Line
                      x1={CENTER}
                      y1={16}
                      x2={CENTER}
                      y2={RADAR_SIZE - 16}
                      stroke="rgba(126, 58, 242, 0.14)"
                    />
                    <Line
                      x1={16}
                      y1={CENTER}
                      x2={RADAR_SIZE - 16}
                      y2={CENTER}
                      stroke="rgba(126, 58, 242, 0.14)"
                    />
                  </Svg>

                  {!reducedMotion ? (
                    <>
                      <Animated.View
                        pointerEvents="none"
                        style={[styles.pulseRing, pulseRingStyle]}
                      />
                      <Animated.View
                        pointerEvents="none"
                        style={[styles.sweepBeam, sweepStyle]}
                      />
                    </>
                  ) : null}

                  <Text style={styles.ringLabel500}>500 m</Text>
                  <Text style={styles.ringLabel1500}>1.5 km</Text>
                  <Text style={styles.ringLabel3000}>3 km</Text>

                  {/* Center YOU */}
                  <View style={styles.youBadge}>
                    <Text style={styles.youText}>YOU</Text>
                  </View>

                  {/* User Dots */}
                  {nearby.map((person) => {
                    const pos = getDotPosition(
                      person.approximateAngleDeg,
                      person.distanceBand
                    );
                    const isSelected = selectedDot?.userId === person.userId;
                    return (
                      <Pressable
                        key={person.userId}
                        onPress={() => setSelectedDot(person)}
                        style={[
                          styles.userDot,
                          pos,
                          isSelected && styles.userDotSelected,
                        ]}
                      >
                        {person.primaryPhoto ? (
                          <Image
                            source={{ uri: person.primaryPhoto }}
                            style={styles.dotAvatar}
                          />
                        ) : (
                          <Text style={styles.dotInitial}>
                            {person.name.slice(0, 1).toUpperCase()}
                          </Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>

                {selectedDot ? (
                  <Animated.View
                    entering={reducedMotion ? undefined : FadeInUp.duration(220)}
                    style={{ width: '100%' }}
                  >
                    <AnimatedPressable
                      onPress={() => setProfileModalPerson(selectedDot)}
                      style={[styles.floatingCard, shadows.floating]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.floatingName}>
                          {selectedDot.name}
                          {selectedDot.age ? `, ${selectedDot.age}` : ''}{' '}
                          {selectedDot.distanceBand ? `· ${selectedDot.distanceBand}` : ''}
                        </Text>
                        <Text style={styles.floatingVibe}>
                          {selectedDot.vibe} · Tap to view profile
                        </Text>
                      </View>
                      <Text style={styles.floatingArrow}>View →</Text>
                    </AnimatedPressable>
                  </Animated.View>
                ) : null}
              </View>
            ) : (
              <View style={styles.listContainer}>
                {nearby.map((person) => (
                  <Pressable
                    key={person.userId}
                    onPress={() => setProfileModalPerson(person)}
                    style={styles.listCard}
                  >
                    {person.primaryPhoto ? (
                      <Image
                        source={{ uri: person.primaryPhoto }}
                        style={styles.listAvatar}
                      />
                    ) : (
                      <View style={[styles.listAvatar, styles.avatarFallback]}>
                        <Text style={styles.dotInitial}>
                          {person.name.slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.listName}>
                        {person.name}
                        {person.age ? `, ${person.age}` : ''}
                      </Text>
                      <Text style={styles.listMeta}>
                        {person.distanceBand ? `${person.distanceBand} · ` : ''}
                        {person.vibe}
                      </Text>
                    </View>
                    <Text style={styles.floatingArrow}>Open</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {/* R1 Empty State (1.031) */}
            {loadingNearby && nearby.length === 0 ? (
              <View style={{ marginVertical: 12 }}>
                <SkeletonCard />
              </View>
            ) : nearby.length === 0 && !nearbyError ? (
              <View testID="radar-empty-card">
              <SurfaceCard style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No nearby people right now</Text>
                <Text style={styles.emptySub}>
                  No verified compatible people are Live within 3 km matching your current filters.
                </Text>
                <View style={styles.emptyActionsCol}>
                  <Pressable
                    onPress={() => setFiltersVisible(true)}
                    style={styles.emptyPrimaryBtn}
                    testID="radar-empty-adjust-filters"
                  >
                    <Text style={styles.emptyPrimaryBtnText}>Adjust filters</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => router.push('/explore' as never)}
                    style={styles.emptySecondaryBtn}
                    testID="radar-empty-future-plans"
                  >
                    <Text style={styles.emptySecondaryBtnText}>Local future plans</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => router.push('/(tabs)/chats' as never)}
                    style={styles.emptySecondaryBtn}
                    testID="radar-empty-existing-chats"
                  >
                    <Text style={styles.emptySecondaryBtnText}>Existing chats</Text>
                  </Pressable>
                </View>
              </SurfaceCard>
              </View>
            ) : null}

            {stopError ? (
              <View style={styles.errorBanner} testID="radar-stop-error-banner">
                <Text style={styles.errorBannerText}>{stopError}</Text>
                <View style={styles.errorBannerActions}>
                  <Pressable
                    onPress={() => {
                      setStopError(null);
                      return handleStopLive();
                    }}
                    style={styles.retryBtn}
                    testID="radar-stop-retry-button"
                  >
                    <Text style={styles.retryBtnText}>Retry</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <AnimatedPressable
              onPress={() => void handleStopLive()}
              style={styles.bottomOffBtn}
              testID="radar-stop-live-button"
            >
              <Text style={styles.bottomOffText}>Stop Live</Text>
            </AnimatedPressable>
            </ResponsiveContainer>
          </ScrollView>
        )}

        <FiltersModal
          key={filtersVisible ? 'filters-open' : 'filters-closed'}
          visible={filtersVisible}
          initialFilters={pendingFilters ?? filters}
          onApply={handleApplyFilters}
          onClose={() => setFiltersVisible(false)}
        />

        <NearbyProfileModal
          visible={Boolean(profileModalPerson)}
          person={profileModalPerson}
          onClose={() => setProfileModalPerson(null)}
          onSkip={handleSkip}
          onInterested={handleInterested}
          onBlocked={(blockedUserId) => {
            const remaining = nearby.filter((p) => p.userId !== blockedUserId);
            setNearby(remaining);
            setSelectedDot(null);
            setProfileModalPerson(null);
          }}
        />

        <ProximityMatchModal
          visible={Boolean(matchPopup)}
          matchId={matchPopup?.matchId ?? null}
          partnerName={matchPopup?.partnerName ?? 'Your Match'}
          partnerPhotoUrl={matchPopup?.partnerPhotoUrl}
          myPhotoUrl={myPhotoUrl}
          sharedInterests={matchPopup?.sharedInterests ?? []}
          onSendMessage={(id) => {
            const pId = matchPopup?.partnerUserId ?? '';
            const pName = matchPopup?.partnerName ?? 'Match';
            setMatchPopup(null);
            router.push(
              `/chat/${encodeURIComponent(id)}?peerId=${encodeURIComponent(pId)}&peerName=${encodeURIComponent(pName)}` as never
            );
          }}
          onMeetNow={(id) => {
            const name = matchPopup?.partnerName ?? 'Your Match';
            setMatchPopup(null);
            router.push(`/meet-now/${encodeURIComponent(id)}?peerName=${encodeURIComponent(name)}` as never);
          }}
          onClose={() => setMatchPopup(null)}
        />

        <EmergencyContactModal
          visible={showEmergencyModal}
          onClose={() => setShowEmergencyModal(false)}
          onSaved={() => router.push('/go-live/intentions' as never)}
        />
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  lockedWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 22,
  },
  lockedCard: {
    backgroundColor: colors.white,
    borderRadius: radii.modal,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSheet,
  },
  lockedTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
    color: colors.brandPrimary,
    marginBottom: 8,
  },
  lockedSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
  },
  turnOnBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: radii.pill,
  },
  turnOnBtnText: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.white,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 32,
  },
  utilityHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  utilityRightRow: {
    flexDirection: 'row',
    gap: 8,
  },
  utilityBtn: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderInput,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  utilityBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  topBarActions: {
    flexDirection: 'row',
    gap: 8,
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radii.md,
    padding: 12,
    marginBottom: 12,
  },
  errorBannerText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#B91C1C',
    marginBottom: 8,
  },
  errorBannerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  retryBtn: {
    backgroundColor: '#B91C1C',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  retryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.white,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#16A34A',
  },
  livePillText: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    color: '#15803D',
  },
  toggleBtn: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderInput,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  toggleBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  toastBanner: {
    backgroundColor: '#ECFDF5',
    borderRadius: radii.md,
    padding: 10,
    marginBottom: 12,
  },
  toastBannerText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#065F46',
    textAlign: 'center',
  },
  radarContainer: {
    alignItems: 'center',
    marginBottom: 16,
  },
  radarCircleBox: {
    width: RADAR_SIZE,
    height: RADAR_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  pulseRing: {
    position: 'absolute',
    width: 264,
    height: 264,
    borderRadius: 132,
    borderWidth: 2,
    borderColor: '#7E3AF2',
  },
  sweepBeam: {
    position: 'absolute',
    width: 264,
    height: 2,
    backgroundColor: 'rgba(126, 58, 242, 0.25)',
  },
  ringLabel500: {
    position: 'absolute',
    top: CENTER - 58,
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.textMuted,
  },
  ringLabel1500: {
    position: 'absolute',
    top: CENTER - 103,
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.textMuted,
  },
  ringLabel3000: {
    position: 'absolute',
    top: 3,
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.textMuted,
  },
  youBadge: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: colors.white,
  },
  youText: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    color: colors.white,
  },
  userDot: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 2.5,
    borderColor: '#F97316',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userDotSelected: {
    borderColor: '#16A34A',
    transform: [{ scale: 1.12 }],
  },
  dotAvatar: { width: '100%', height: '100%' },
  dotInitial: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  floatingCard: {
    marginTop: 12,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.borderSheet,
  },
  floatingName: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  floatingVibe: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  floatingArrow: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  listContainer: {
    gap: 10,
    marginBottom: 16,
  },
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.borderDivider,
  },
  listAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    marginRight: 12,
  },
  avatarFallback: {
    backgroundColor: colors.surfaceSelectedBand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  listMeta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  emptyCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.borderSheet,
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.brandPrimary,
    marginBottom: 4,
  },
  emptySub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: 14,
  },
  emptyActionsCol: {
    gap: 8,
  },
  emptyPrimaryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: radii.pill,
    paddingVertical: 11,
    alignItems: 'center',
  },
  emptyPrimaryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.white,
  },
  emptySecondaryBtn: {
    backgroundColor: colors.surfaceSelectedBand,
    borderRadius: radii.pill,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  emptySecondaryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  bottomOffBtn: {
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bottomOffText: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    color: '#B91C1C',
  },
});
