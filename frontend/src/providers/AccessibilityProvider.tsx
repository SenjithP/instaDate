import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import NetInfo from '@react-native-community/netinfo';
import { AccessibilityInfo } from 'react-native';
import { useAuth } from '../context/AuthContext';
import {
  proximityApi,
  type AccessibilityConfig,
} from '../services/proximityApi';
import { readLocalJson, writeLocalJson } from '../utils/localCache';

const DEFAULT_ACCESSIBILITY: AccessibilityConfig = {
  reducedMotion: false,
  textSize: 'medium',
  highContrast: false,
  hapticsEnabled: true,
};

interface AccessibilityContextValue extends AccessibilityConfig {
  textScale: number;
  syncPending: boolean;
  updateAccessibility: (patch: Partial<AccessibilityConfig>) => Promise<void>;
}

const AccessibilityContext = createContext<AccessibilityContextValue>({
  ...DEFAULT_ACCESSIBILITY,
  textScale: 1,
  syncPending: false,
  updateAccessibility: async () => {},
});

export function AccessibilityProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isAuthenticated } = useAuth();
  const [config, setConfig] = useState<AccessibilityConfig>(
    DEFAULT_ACCESSIBILITY
  );
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);
  const [syncPending, setSyncPending] = useState(false);

  const cacheKey = user?.id ? `cache_accessibility_${user.id}` : null;
  const pendingKey = user?.id ? `pending_accessibility_${user.id}` : null;

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((val) => setSystemReducedMotion(Boolean(val)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !cacheKey) {
      let active = true;
      void Promise.resolve().then(() => {
        if (!active) return;
        setConfig(DEFAULT_ACCESSIBILITY);
        setSyncPending(false);
      });
      return () => {
        active = false;
      };
    }

    let active = true;
    void (async () => {
      const cached = await readLocalJson<AccessibilityConfig>(cacheKey);
      if (active && cached) {
        setConfig({ ...DEFAULT_ACCESSIBILITY, ...cached });
      }
      if (pendingKey) {
        const pending = await readLocalJson<Partial<AccessibilityConfig>>(
          pendingKey
        );
        if (pending && Object.keys(pending).length > 0) {
          try {
            const res = await proximityApi.updateSettings({
              accessibility: pending,
            });
            const merged = {
              ...DEFAULT_ACCESSIBILITY,
              ...(res.settings.accessibility ?? {}),
            };
            if (active) {
              setConfig(merged);
              setSyncPending(false);
            }
            await writeLocalJson(cacheKey, merged);
            await writeLocalJson(pendingKey, {});
            return;
          } catch {
            if (active) setSyncPending(true);
          }
        }
      }
      try {
        const res = await proximityApi.getSettings();
        const serverCfg = {
          ...DEFAULT_ACCESSIBILITY,
          ...(res.settings.accessibility ?? {}),
        };
        if (active) setConfig(serverCfg);
        await writeLocalJson(cacheKey, serverCfg);
      } catch {
        // Retain cached values offline
      }
    })();

    return () => {
      active = false;
    };
  }, [isAuthenticated, cacheKey, pendingKey]);

  const updateAccessibility = useCallback(
    async (patch: Partial<AccessibilityConfig>) => {
      const next: AccessibilityConfig = { ...config, ...patch };
      setConfig(next);
      if (cacheKey) {
        await writeLocalJson(cacheKey, next);
      }
      try {
        const res = await proximityApi.updateSettings({ accessibility: next });
        const confirmed = {
          ...DEFAULT_ACCESSIBILITY,
          ...(res.settings.accessibility ?? next),
        };
        setConfig(confirmed);
        setSyncPending(false);
        if (cacheKey) await writeLocalJson(cacheKey, confirmed);
        if (pendingKey) await writeLocalJson(pendingKey, {});
      } catch {
        setSyncPending(true);
        if (pendingKey) await writeLocalJson(pendingKey, next);
      }
    },
    [config, cacheKey, pendingKey]
  );

  useEffect(() => {
    if (!isAuthenticated || !pendingKey || !cacheKey) return;
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) {
        void (async () => {
          const pending = await readLocalJson<Partial<AccessibilityConfig>>(pendingKey);
          if (!pending || Object.keys(pending).length === 0) return;
          try {
            const res = await proximityApi.updateSettings({ accessibility: pending });
            const confirmed = {
              ...DEFAULT_ACCESSIBILITY,
              ...(res.settings.accessibility ?? pending),
            };
            setConfig(confirmed);
            setSyncPending(false);
            await writeLocalJson(cacheKey, confirmed);
            await writeLocalJson(pendingKey, {});
          } catch {
            // Keep pending for next reconnect
          }
        })();
      }
    });
    return () => {
      unsubscribe();
    };
  }, [isAuthenticated, pendingKey, cacheKey]);

  const textScale =
    config.textSize === 'small' ? 0.9 : config.textSize === 'large' ? 1.18 : 1;

  const value = useMemo<AccessibilityContextValue>(
    () => ({
      ...config,
      reducedMotion: config.reducedMotion || systemReducedMotion,
      textScale,
      syncPending,
      updateAccessibility,
    }),
    [config, systemReducedMotion, textScale, syncPending, updateAccessibility]
  );

  return (
    <AccessibilityContext.Provider value={value}>
      {children}
    </AccessibilityContext.Provider>
  );
}

export function useAccessibility() {
  return useContext(AccessibilityContext);
}
