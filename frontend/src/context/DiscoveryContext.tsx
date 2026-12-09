import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  startBackgroundDiscoveryLocation,
  stopBackgroundDiscoveryLocation,
} from '../services/backgroundDiscovery';
import {
  initPhoneNotifications,
  showPhoneNotification,
} from '../services/localNotifications';
import {
  proximityApi,
  type DiscoverySession,
  type DiscoveryVibe,
  type EmergencyContactRecord,
} from '../services/proximityApi';
import { getConnectedSocket } from '../services/socketClient';
import { useAuth } from './AuthContext';

interface DiscoveryContextValue {
  session: DiscoverySession | null;
  isDiscoveryOn: boolean;
  remainingSeconds: number;
  selectedVibe: DiscoveryVibe;
  setSelectedVibe: (vibe: DiscoveryVibe) => void;
  emergencyContact: EmergencyContactRecord | null;
  isLoadingState: boolean;
  refreshEmergencyContact: () => Promise<EmergencyContactRecord | null>;
  startDiscovery: (vibe?: DiscoveryVibe) => Promise<void>;
  extendDiscovery: () => Promise<void>;
  stopDiscovery: () => Promise<void>;
}

const DiscoveryContext = createContext<DiscoveryContextValue | undefined>(
  undefined
);

export function DiscoveryProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isAuthenticated, isOnboardingComplete, onboardingStep } =
    useAuth();
  const [session, setSession] = useState<DiscoverySession | null>(null);
  const [selectedVibe, setSelectedVibe] =
    useState<DiscoveryVibe>('Coffee now');
  const [emergencyContact, setEmergencyContact] =
    useState<EmergencyContactRecord | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [isLoadingState, setIsLoadingState] = useState(false);

  const isDiscoveryOn = Boolean(session && remainingSeconds > 0);

  const refreshEmergencyContact = useCallback(async () => {
    try {
      const res = await proximityApi.getEmergencyContact();
      setEmergencyContact(res.contact);
      return res.contact;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (
      !isAuthenticated ||
      (!isOnboardingComplete && onboardingStep !== 'ONBOARDING_COMPLETED')
    ) {
      return;
    }
    void refreshEmergencyContact();
    void initPhoneNotifications();
    void proximityApi
      .getDiscoveryStatus()
      .then((res) => {
        if (res.session) {
          setSession(res.session);
          setSelectedVibe(res.session.vibe);
          void startBackgroundDiscoveryLocation().catch(() => {});
        }
      })
      .catch(() => {});

    const seenMessageIds = new Set<string>();
    let active = true;
    let cleanup: (() => void) | undefined;

    void getConnectedSocket().then((sock) => {
      if (!sock || !active) return;

      const onNewMessage = (msg: {
        id?: string;
        matchId: string;
        senderId: string;
        senderName?: string;
        text: string;
      }) => {
        if (msg.senderId === user?.id) return;
        if (msg.id) {
          if (seenMessageIds.has(msg.id)) return;
          seenMessageIds.add(msg.id);
          if (seenMessageIds.size > 100) {
            const first = seenMessageIds.values().next().value;
            if (first) seenMessageIds.delete(first);
          }
        }
        void showPhoneNotification({
          title: msg.senderName ?? 'New message',
          body: msg.text,
          data: { matchId: msg.matchId },
        });
      };

      const onInterestReceived = (payload: { fromName?: string }) => {
        void showPhoneNotification({
          title: 'Someone nearby is interested!',
          body: `${payload.fromName ?? 'Someone'} wants to connect with you`,
        });
      };

      const onMatchCreated = (payload: { matchId: string }) => {
        void showPhoneNotification({
          title: "It's a Match!",
          body: 'Chat is now unlocked for 15 minutes.',
          data: { matchId: payload.matchId },
        });
      };

      sock.on('new_message', onNewMessage);
      sock.on('interest_received', onInterestReceived);
      sock.on('match_created', onMatchCreated);
      cleanup = () => {
        sock.off('new_message', onNewMessage);
        sock.off('interest_received', onInterestReceived);
        sock.off('match_created', onMatchCreated);
      };
    });

    return () => {
      active = false;
      cleanup?.();
    };
  }, [
    isAuthenticated,
    isOnboardingComplete,
    onboardingStep,
    refreshEmergencyContact,
    user?.id,
  ]);

  useEffect(() => {
    if (!session) {
      setRemainingSeconds(0);
      return;
    }

    const updateTick = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000)
      );
      setRemainingSeconds(diff);
      if (diff === 0) {
        setSession(null);
        void stopBackgroundDiscoveryLocation();
      }
    };

    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
  }, [session]);

  const startDiscovery = useCallback(
    async (vibeOverride?: DiscoveryVibe) => {
      const vibe = vibeOverride ?? selectedVibe;
      setIsLoadingState(true);
      try {
        let verifiedOnly = false;
        let womenFirstOnly = false;
        try {
          const settingsRes = await proximityApi.getSettings();
          verifiedOnly = settingsRes.settings.verifiedOnly;
          womenFirstOnly = settingsRes.settings.womenFirstOnly;
        } catch {
          // Fall back to defaults if settings fetch fails
        }
        const res = await proximityApi.startDiscovery({
          vibe,
          verifiedOnly,
          womenFirstOnly,
        });
        setSession(res.session);
        setSelectedVibe(res.session.vibe);
        await startBackgroundDiscoveryLocation();
      } finally {
        setIsLoadingState(false);
      }
    },
    [selectedVibe]
  );

  const extendDiscovery = useCallback(async () => {
    setIsLoadingState(true);
    try {
      const res = await proximityApi.extendDiscovery();
      setSession(res.session);
    } finally {
      setIsLoadingState(false);
    }
  }, []);

  const stopDiscovery = useCallback(async () => {
    setIsLoadingState(true);
    try {
      await proximityApi.stopDiscovery();
      setSession(null);
      setRemainingSeconds(0);
      await stopBackgroundDiscoveryLocation();
    } finally {
      setIsLoadingState(false);
    }
  }, []);

  const value = useMemo<DiscoveryContextValue>(
    () => ({
      session,
      isDiscoveryOn,
      remainingSeconds,
      selectedVibe,
      setSelectedVibe,
      emergencyContact,
      isLoadingState,
      refreshEmergencyContact,
      startDiscovery,
      extendDiscovery,
      stopDiscovery,
    }),
    [
      session,
      isDiscoveryOn,
      remainingSeconds,
      selectedVibe,
      emergencyContact,
      isLoadingState,
      refreshEmergencyContact,
      startDiscovery,
      extendDiscovery,
      stopDiscovery,
    ]
  );

  return (
    <DiscoveryContext.Provider value={value}>
      {children}
    </DiscoveryContext.Provider>
  );
}

export function useDiscovery(): DiscoveryContextValue {
  const ctx = useContext(DiscoveryContext);
  if (!ctx) {
    throw new Error('useDiscovery must be used inside DiscoveryProvider');
  }
  return ctx;
}
