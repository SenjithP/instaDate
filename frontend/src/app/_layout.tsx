import { Caveat_600SemiBold } from '@expo-google-fonts/caveat';
import {
  Nunito_400Regular,
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/nunito';
import NetInfo from '@react-native-community/netinfo';
import { Button, Pressable, Text, View } from 'react-native';
import { Stack, router, usePathname, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { DiscoveryProvider } from '../context/DiscoveryContext';
import { ApiError } from '../services/apiClient';
import { flushAllPendingCompassStops } from '../services/compassRevocation';
import { datingApi } from '../services/datingApi';
import { draftStorage, isAllowedRecoveryRoute } from '../services/draftStorage';
import { proximityApi } from '../services/proximityApi';
import { flushPendingSosCancels } from '../services/sosRevocation';

SplashScreen.preventAutoHideAsync();

function isPermanentAuthzError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (err.status === 400 || err.status === 403 || err.status === 404 || err.status === 410) {
    return true;
  }
  return (
    err.code === 'BLOCKED' ||
    err.code === 'USER_BLOCKED' ||
    err.code === 'MATCH_NOT_FOUND' ||
    err.code === 'NOT_FOUND' ||
    err.code === 'FORBIDDEN' ||
    err.code === 'UNMATCHED' ||
    err.code === 'VALIDATION_ERROR'
  );
}

function SessionRecoveryCoordinator() {
  const { user, isAuthenticated } = useAuth();
  const pathname = usePathname();
  const handledKeyRef = useRef<string | null>(null);
  const [retryTick, setRetryTick] = React.useState(0);
  const [activeDateModeId, setActiveDateModeId] = React.useState<string | null>(null);
  const [activeDateModeVenue, setActiveDateModeVenue] = React.useState<string | null>(null);
  // Track if a retry is already scheduled to prevent premature retries on rapid online/offline events (FG-05)
  const retryScheduledRef = useRef(false);

  // Trigger retry when browser connectivity returns ONLY if a session recovery is actively pending (FG-05)
  // and always flush any pending Compass revocations at app level on reconnect (even off the Compass screen)
  useEffect(() => {
    const handleReconnect = () => {
      if (isAuthenticated && user?.id) {
        void flushAllPendingCompassStops(user.id);
        void flushPendingSosCancels(user.id);
      }
      void draftStorage.getRecoveryContext().then((ctx) => {
        if (!ctx || !ctx.pendingRecovery) return;
        // If a retry is already scheduled (e.g., from a recent 5xx error), don't trigger immediate retry
        if (retryScheduledRef.current) return;
        handledKeyRef.current = null;
        setRetryTick((t) => t + 1);
      });
    };

    let wasConnected: boolean | null = null;
    const unsubscribeNetInfo = NetInfo.addEventListener((state) => {
      const isConnected = state.isConnected ?? false;
      if (isConnected && wasConnected === false) {
        handleReconnect();
      }
      wasConnected = isConnected;
    });

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', handleReconnect);
    }
    return () => {
      unsubscribeNetInfo();
      if (typeof window !== 'undefined' && window.removeEventListener) {
        window.removeEventListener('online', handleReconnect);
      }
    };
  }, [isAuthenticated, user?.id]);

  // Flush any pending Compass revocations & offline SOS cancellations on authenticated startup / account restore
  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      return;
    }
    void flushAllPendingCompassStops(user.id);
    void flushPendingSosCancels(user.id);
    let active = true;
    void proximityApi
      .getActiveDateMode()
      .then((res) => {
        if (!active) return;
        const m = res?.activeMeetup;
        if (m && m.status === 'DATE_MODE_ACTIVE') {
          setActiveDateModeId(m.id);
          setActiveDateModeVenue(m.venueName ?? null);
        } else {
          setActiveDateModeId(null);
          setActiveDateModeVenue(null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.id, pathname]);

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      handledKeyRef.current = null;
      return;
    }

    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    void (async () => {
      const recovery = await draftStorage.getRecoveryContext();
      if (!active || !recovery) return;

      // Ordinary saved drafts MUST NEVER trigger navigation or API calls on normal auth/reconnect (FG-05)
      if (!recovery.pendingRecovery) return;

      const key = `${user.id}:${recovery.savedAt}:${recovery.route}`;
      if (handledKeyRef.current === key) return;
      handledKeyRef.current = key;

      if (recovery.userId !== user.id || !isAllowedRecoveryRoute(recovery.route)) {
        await draftStorage.clearRecoveryContext();
        retryScheduledRef.current = false;
        return;
      }

      const isChatRecovery = recovery.route.startsWith('/chat/') && Boolean(recovery.conversationId);

      // Revalidate actual server-side authorization for chat routes BEFORE navigating
      if (isChatRecovery && recovery.conversationId) {
        try {
          await datingApi.getMessages(recovery.conversationId);
        } catch (err) {
          if (isPermanentAuthzError(err)) {
            await draftStorage.clearRecoveryContext();
            retryScheduledRef.current = false;
          } else {
            // Transient offline/timeout/5xx error: preserve draft and schedule reliable retry (FG-05)
            handledKeyRef.current = null;
            if (active) {
              retryScheduledRef.current = true;
              retryTimer = setTimeout(() => {
                if (active) {
                  retryScheduledRef.current = false;
                  setRetryTick((t) => t + 1);
                }
              }, 5_000);
            }
          }
          return;
        }
      }

      // FIX-05: For chat recovery routes, keep pendingRecovery=true until the destination
      // chat screen finishes loading and explicitly acknowledges draft hydration.
      // For non-chat recovery routes, mark recovery complete immediately before navigating.
      if (!isChatRecovery) {
        await draftStorage.acknowledgeRecoveryCompletion({
          userId: recovery.userId,
          route: recovery.route,
          savedAt: recovery.savedAt,
          conversationId: recovery.conversationId,
          draftText: recovery.draftText,
        });
      }
      // Reset retry scheduled flag since we are proceeding to navigate
      retryScheduledRef.current = false;
      if (active) {
        router.replace(recovery.route as never);
      }
    })();

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
      // Reset retry scheduled flag on cleanup to allow future retries on re-auth
      retryScheduledRef.current = false;
    };
  }, [isAuthenticated, user?.id, retryTick]);

  if (!isAuthenticated || !user?.id || !activeDateModeId || pathname?.startsWith('/date-mode')) {
    return null;
  }

  return (
    <View
      testID="resume-date-mode-banner"
      style={{
        backgroundColor: '#4C1D95',
        paddingHorizontal: 16,
        paddingVertical: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600', flex: 1 }}>
        Date Mode active{activeDateModeVenue ? ` · ${activeDateModeVenue}` : ''}
      </Text>
      <Pressable
        testID="resume-date-mode-btn"
        onPress={() => router.push(`/date-mode/${encodeURIComponent(activeDateModeId)}` as never)}
        style={{
          backgroundColor: '#FFFFFF',
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: 999,
        }}
      >
        <Text style={{ color: '#4C1D95', fontSize: 12, fontWeight: '700' }}>Resume Date</Text>
      </Pressable>
    </View>
  );
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, padding: 32, justifyContent: 'center', gap: 16 }}>
      <Text>This screen could not load. You can retry or return to the start.</Text>
      <Button title="Retry" onPress={() => void retry()} />
      <Button title="Return to start" onPress={() => { router.replace('/'); void retry(); }} />
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Nunito_400Regular,
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Caveat_600SemiBold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <DiscoveryProvider>
          <SessionRecoveryCoordinator />
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }} />
        </DiscoveryProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
