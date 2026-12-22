import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { proximityApi, type UserSettingsPayload } from '../services/proximityApi';
import { readLocalJson, writeLocalJson } from '../utils/localCache';

export const DEFAULT_USER_SETTINGS: UserSettingsPayload['settings'] = {
  notifications: {
    matches: true,
    invites: true,
    messages: true,
    promotions: false,
    mutedMatchIds: [],
    quietHours: {
      enabled: false,
      startHour: 22,
      startMinute: 0,
      endHour: 7,
      endMinute: 0,
      timezone: 'UTC',
    },
  },
  privacy: {
    hideAge: false,
    hideDistance: false,
    incognito: false,
    invisibleMode: false,
    visibility: 'public',
    showLastActive: false,
  },
  accessibility: {
    reducedMotion: false,
    textSize: 'medium',
    highContrast: false,
    hapticsEnabled: true,
  },
  verifiedOnly: false,
  womenFirstOnly: false,
};

export function useUserSettings() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<UserSettingsPayload['settings']>(
    DEFAULT_USER_SETTINGS
  );
  const [isPaused, setIsPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pauseError, setPauseError] = useState<string | null>(null);
  const [pausePending, setPausePending] = useState(false);

  const cacheKey = user?.id ? `cache_me_settings_${user.id}` : null;

  const persistCache = useCallback(
    async (nextSettings: UserSettingsPayload['settings'], nextPaused: boolean) => {
      if (!cacheKey) return;
      await writeLocalJson(cacheKey, {
        settings: nextSettings,
        isPaused: nextPaused,
      });
    },
    [cacheKey]
  );

  const loadSettings = useCallback(async () => {
    setError(null);
    if (cacheKey) {
      const cached = await readLocalJson<{
        settings: UserSettingsPayload['settings'];
        isPaused: boolean;
      }>(cacheKey);
      if (cached) {
        setSettings(cached.settings);
        setIsPaused(cached.isPaused);
      }
    }
    try {
      const res = await proximityApi.getSettings();
      setSettings(res.settings);
      setIsPaused(res.isPaused);
      await persistCache(res.settings, res.isPaused);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not refresh settings. Showing cached preferences.'
      );
    } finally {
      setLoading(false);
    }
  }, [cacheKey, persistCache]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadSettings();
    }, 0);
    return () => clearTimeout(t);
  }, [loadSettings]);

  const updatePartialSettings = useCallback(
    async (patch: Parameters<typeof proximityApi.updateSettings>[0]) => {
      const res = await proximityApi.updateSettings(patch);
      setSettings(res.settings);
      setIsPaused(res.isPaused);
      await persistCache(res.settings, res.isPaused);
      return res;
    },
    [persistCache]
  );

  const togglePause = useCallback(
    async (next: boolean) => {
      if (pausePending) return;
      const prev = isPaused;
      setPausePending(true);
      setPauseError(null);
      setIsPaused(next);
      try {
        const res = await proximityApi.updateSettings({ isPaused: next });
        setSettings(res.settings);
        setIsPaused(res.isPaused);
        await persistCache(res.settings, res.isPaused);
      } catch (err) {
        setIsPaused(prev);
        setPauseError(
          err instanceof Error
            ? err.message
            : 'Unable to update pause status. Please retry.'
        );
        // Reconcile authoritative server state so frontend and backend never disagree
        void loadSettings();
      } finally {
        setPausePending(false);
      }
    },
    [isPaused, pausePending, persistCache, loadSettings]
  );

  return {
    settings,
    isPaused,
    loading,
    error,
    pauseError,
    pausePending,
    loadSettings,
    updatePartialSettings,
    togglePause,
  };
}
