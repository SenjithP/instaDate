import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  onBackgroundLocationInvalidated,
  startBackgroundDiscoveryLocation,
  stopBackgroundDiscoveryLocation,
} from '../services/backgroundDiscovery';
import {
  initPhoneNotifications,
  shouldDisplayLocalNotification,
  showPhoneNotification,
  type LocalNotificationSettings,
} from '../services/localNotifications';
import { datingApi } from '../services/datingApi';
import {
  readConfirmedContactsCache,
  syncConfirmedContactsCache,
} from '../services/trustedContactsCache';
import {
  proximityApi,
  type DiscoverySession,
  type DiscoveryVibe,
  type EmergencyContactRecord,
} from '../services/proximityApi';
import type {
  AvailabilityWindowOption,
  R1IntentionOption,
  RelationshipStructureOption,
} from '../schemas/intentAvailabilitySchema';
import { getConnectedSocket } from '../services/socketClient';
import { useAuth } from './AuthContext';

export interface GoLiveDraft {
  intentions: R1IntentionOption[];
  relationshipStructure?: RelationshipStructureOption;
  reciprocalPreferences: RelationshipStructureOption[];
  availabilityWindow: AvailabilityWindowOption;
  vibe?: DiscoveryVibe;
}

interface DiscoveryContextValue {
  session: DiscoverySession | null;
  isDiscoveryOn: boolean;
  remainingSeconds: number;
  selectedVibe: DiscoveryVibe;
  setSelectedVibe: (vibe: DiscoveryVibe) => void;
  selectedAvailability: AvailabilityWindowOption;
  setSelectedAvailability: (window: AvailabilityWindowOption) => void;
  goLiveDraft: GoLiveDraft;
  updateGoLiveDraft: (patch: Partial<GoLiveDraft>) => void;
  emergencyContact: EmergencyContactRecord | null;
  isLoadingState: boolean;
  statusError: boolean;
  refreshDiscoveryStatus: () => Promise<void>;
  refreshEmergencyContact: () => Promise<EmergencyContactRecord | null>;
  startDiscovery: (
    vibe?: DiscoveryVibe,
    availabilityWindow?: AvailabilityWindowOption
  ) => Promise<void>;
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
  const [sessionState, setSessionState] = useState<{
    ownerId: string | null;
    session: DiscoverySession | null;
  }>({ ownerId: null, session: null });
  const [draftState, setDraftState] = useState<{
    ownerId: string | null;
    overrides: Partial<GoLiveDraft>;
  }>({ ownerId: null, overrides: {} });
  const [emergencyContact, setEmergencyContact] =
    useState<EmergencyContactRecord | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [isLoadingState, setIsLoadingState] = useState(false);
  const [statusError, setStatusError] = useState(false);

  const currentOwnerId = isAuthenticated ? (user?.id ?? null) : null;
  const session = useMemo(
    () =>
      currentOwnerId && sessionState.ownerId === currentOwnerId
        ? sessionState.session
        : null,
    [currentOwnerId, sessionState]
  );
  const setSession = useCallback(
    (nextSession: DiscoverySession | null) => {
      setSessionState({ ownerId: currentOwnerId, session: nextSession });
    },
    [currentOwnerId]
  );

  const activeOverrides = useMemo(
    () =>
      currentOwnerId && draftState.ownerId === currentOwnerId
        ? draftState.overrides
        : {},
    [currentOwnerId, draftState]
  );

  const selectedVibe: DiscoveryVibe =
    activeOverrides.vibe ?? session?.vibe ?? 'Coffee now';
  const selectedAvailability: AvailabilityWindowOption =
    activeOverrides.availabilityWindow ??
    session?.availabilityWindow ??
    user?.availabilityWindow ??
    'NOW';

  const goLiveDraft = useMemo<GoLiveDraft>(
    () => ({
      intentions: activeOverrides.intentions ?? user?.intentions ?? [],
      relationshipStructure:
        activeOverrides.relationshipStructure ?? user?.relationshipStructure,
      reciprocalPreferences:
        activeOverrides.reciprocalPreferences ??
        user?.reciprocalPreferences ??
        [],
      availabilityWindow: selectedAvailability,
      vibe: selectedVibe,
    }),
    [activeOverrides, user, selectedAvailability, selectedVibe]
  );

  const updateGoLiveDraft = useCallback(
    (patch: Partial<GoLiveDraft>) => {
      setDraftState((prev) => ({
        ownerId: currentOwnerId,
        overrides: {
          ...(prev.ownerId === currentOwnerId ? prev.overrides : {}),
          ...patch,
        },
      }));
    },
    [currentOwnerId]
  );

  const setSelectedVibe = useCallback(
    (vibe: DiscoveryVibe) => {
      updateGoLiveDraft({ vibe });
    },
    [updateGoLiveDraft]
  );

  const setSelectedAvailability = useCallback(
    (availabilityWindow: AvailabilityWindowOption) => {
      updateGoLiveDraft({ availabilityWindow });
    },
    [updateGoLiveDraft]
  );

  const isDiscoveryOn = Boolean(session && remainingSeconds > 0 && !statusError);

  const refreshDiscoveryStatus = useCallback(async () => {
    try {
      const res = await proximityApi.getDiscoveryStatus();
      setStatusError(false);
      if (res.session) {
        setSession(res.session);
        void startBackgroundDiscoveryLocation().catch(() => {});
      } else {
        setSession(null);
        void stopBackgroundDiscoveryLocation();
      }
    } catch {
      setStatusError(true);
      setSession(null);
    }
  }, [setSession]);

  const refreshEmergencyContact = useCallback(async () => {
    try {
      const res = await datingApi.getTrustedContacts();
      const { contacts: confirmedList } = await syncConfirmedContactsCache(
        currentOwnerId,
        res.contacts
      );
      const first = confirmedList[0] ?? null;
      const mapped = first
        ? {
            id: first.id,
            name: first.name,
            phone: first.phone,
            ...(first.relation ? { relation: first.relation } : {}),
            consentConfirmed: true,
          }
        : null;
      setEmergencyContact(mapped);
      return mapped;
    } catch {
      const cached = await readConfirmedContactsCache(currentOwnerId);
      const first = cached[0] ?? null;
      const mapped = first
        ? {
            id: first.id,
            name: first.name,
            phone: first.phone,
            ...(first.relation ? { relation: first.relation } : {}),
            consentConfirmed: true,
          }
        : null;
      setEmergencyContact(mapped);
      return mapped;
    }
  }, [currentOwnerId]);

  useEffect(() => {
    if (
      !isAuthenticated ||
      (!isOnboardingComplete && onboardingStep !== 'ONBOARDING_COMPLETED')
    ) {
      return;
    }
    setTimeout(() => {
      void refreshEmergencyContact();
      void refreshDiscoveryStatus();
    }, 0);
    void initPhoneNotifications();

    const seenMessageIds = new Set<string>();
    let active = true;
    let cleanup: (() => void) | undefined;

    void getConnectedSocket().then((sock) => {
      if (!sock || !active) return;

      let lastVerifiedNotifSettings: LocalNotificationSettings | null = null;
      const resolveNotificationSettings = async (): Promise<LocalNotificationSettings | null> => {
        try {
          const settingsRes = await datingApi.getSettings();
          lastVerifiedNotifSettings = settingsRes.settings.notifications ?? null;
          return lastVerifiedNotifSettings;
        } catch {
          return lastVerifiedNotifSettings;
        }
      };

      const onNewMessage = async (msg: {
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
        const notifSettings = await resolveNotificationSettings();
        if (!shouldDisplayLocalNotification(notifSettings, 'messages', { matchId: msg.matchId })) {
          return;
        }
        void showPhoneNotification({
          title: msg.senderName ?? 'New message',
          body: msg.text,
          data: {
            matchId: msg.matchId,
            ...(msg.id ? { messageId: msg.id } : {}),
          },
        });
      };

      const onInterestReceived = (payload: { fromName?: string }) => {
        void (async () => {
          const notifSettings = await resolveNotificationSettings();
          if (!shouldDisplayLocalNotification(notifSettings, 'matches')) return;
          void showPhoneNotification({
            title: 'Someone nearby is interested!',
            body: `${payload.fromName ?? 'Someone'} wants to connect with you`,
          });
        })();
      };

      const onMatchCreated = (payload: { matchId: string; notificationId?: string }) => {
        void (async () => {
          const notifSettings = await resolveNotificationSettings();
          if (!shouldDisplayLocalNotification(notifSettings, 'matches', { matchId: payload.matchId })) {
            return;
          }
          void showPhoneNotification({
            title: "It's a Match!",
            body: 'You matched! Chat is unlocked — start a conversation anytime.',
            data: {
              matchId: payload.matchId,
              notificationId: payload.notificationId ?? `match:${payload.matchId}`,
              notificationType: 'MATCH_CREATED',
            },
          });
        })();
      };

      const onDiscoveryExpired = () => {
        setSession(null);
        void stopBackgroundDiscoveryLocation();
      };

      const onDiscoveryExpiringSoon = () => {
        void showPhoneNotification({
          title: 'Discovery ending soon',
          body: 'Your 90-minute Live Radar session expires in 10 minutes.',
        });
      };

      sock.on('new_message', onNewMessage);
      sock.on('interest_received', onInterestReceived);
      sock.on('match_created', onMatchCreated);
      sock.on('discovery_expired', onDiscoveryExpired);
      sock.on('discovery_expiring_soon', onDiscoveryExpiringSoon);
      cleanup = () => {
        sock.off('new_message', onNewMessage);
        sock.off('interest_received', onInterestReceived);
        sock.off('match_created', onMatchCreated);
        sock.off('discovery_expired', onDiscoveryExpired);
        sock.off('discovery_expiring_soon', onDiscoveryExpiringSoon);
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
    refreshDiscoveryStatus,
    refreshEmergencyContact,
    setSession,
    user?.id,
  ]);

  useEffect(() => {
    if (!session) {
      const t = setTimeout(() => setRemainingSeconds(0), 0);
      return () => clearTimeout(t);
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
  }, [session, setSession]);

  const startDiscovery = useCallback(
    async (
      vibeOverride?: DiscoveryVibe,
      availabilityOverride?: AvailabilityWindowOption
    ) => {
      const vibe = vibeOverride ?? selectedVibe;
      const availabilityWindow =
        availabilityOverride ??
        goLiveDraft.availabilityWindow ??
        selectedAvailability;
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
        // Start & validate client GPS tracking BEFORE creating a server session
        // so GPS tracking failures never leave an orphaned active session on the server.
        try {
          await startBackgroundDiscoveryLocation(true);
        } catch (trackErr) {
          await stopBackgroundDiscoveryLocation().catch(() => {});
          setSession(null);
          throw trackErr;
        }
        let res;
        try {
          res = await proximityApi.startDiscovery({
            vibe,
            availabilityWindow,
            verifiedOnly,
            womenFirstOnly,
          });
        } catch (startErr) {
          await stopBackgroundDiscoveryLocation().catch(() => {});
          setSession(null);
          throw startErr;
        }
        setStatusError(false);
        setSession(res.session);
        updateGoLiveDraft({
          vibe: res.session.vibe,
          availabilityWindow:
            res.session.availabilityWindow ?? availabilityWindow,
        });
      } finally {
        setIsLoadingState(false);
      }
    },
    [
      selectedVibe,
      selectedAvailability,
      goLiveDraft.availabilityWindow,
      setSession,
      updateGoLiveDraft,
    ]
  );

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
  }, [setSession]);

  useEffect(() => {
    if (!session) return;
    const unsubLocation = onBackgroundLocationInvalidated(() => {
      void stopDiscovery().catch(() => {
        setSession(null);
        setRemainingSeconds(0);
      });
    });
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshDiscoveryStatus();
      }
    });
    return () => {
      unsubLocation();
      appSub.remove();
    };
  }, [session, stopDiscovery, refreshDiscoveryStatus, setSession]);

  const value = useMemo<DiscoveryContextValue>(
    () => ({
      session,
      isDiscoveryOn,
      remainingSeconds,
      selectedVibe,
      setSelectedVibe,
      selectedAvailability,
      setSelectedAvailability,
      goLiveDraft,
      updateGoLiveDraft,
      emergencyContact,
      isLoadingState,
      statusError,
      refreshDiscoveryStatus,
      refreshEmergencyContact,
      startDiscovery,
      stopDiscovery,
    }),
    [
      session,
      isDiscoveryOn,
      remainingSeconds,
      selectedVibe,
      setSelectedVibe,
      selectedAvailability,
      setSelectedAvailability,
      goLiveDraft,
      updateGoLiveDraft,
      emergencyContact,
      isLoadingState,
      statusError,
      refreshDiscoveryStatus,
      refreshEmergencyContact,
      startDiscovery,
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
