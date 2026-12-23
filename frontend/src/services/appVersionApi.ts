import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { API_BASE_URL } from '../config/api';

export interface AppVersionPolicy {
  platform: 'ios' | 'android' | 'web';
  minSupportedVersion: string;
  latestVersion: string;
  storeUrl: string;
  updateRequired: boolean;
}

const versionListeners = new Set<(policy: AppVersionPolicy) => void>();

export function onVersionPolicyResolved(
  listener: (policy: AppVersionPolicy) => void
): () => void {
  versionListeners.add(listener);
  return () => {
    versionListeners.delete(listener);
  };
}

export function notifyVersionPolicyResolved(policy: AppVersionPolicy): void {
  for (const listener of versionListeners) {
    try {
      listener(policy);
    } catch {
      // Ignore listener errors
    }
  }
}

export function isValidStoreUrl(
  rawUrl: string | undefined | null,
  platform: 'ios' | 'android' | 'web' = getAppPlatform()
): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (platform === 'ios') {
      return (
        (host === 'apps.apple.com' || host === 'itunes.apple.com') &&
        parsed.pathname.length > 1
      );
    }
    if (platform === 'android') {
      return host === 'play.google.com' && parsed.pathname.startsWith('/store/apps/');
    }
    return host === 'meetnow.app' || host === 'www.meetnow.app';
  } catch {
    return false;
  }
}

export function getInstalledAppVersion(): string {
  return Constants.expoConfig?.version?.trim() || '1.0.0';
}

export function getAppPlatform(): 'ios' | 'android' | 'web' {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return 'web';
}

export const appVersionApi = {
  async reportRenderFailure(): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      await fetch(API_BASE_URL + '/api/v1/app-version/client-error', {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: getAppPlatform(), version: getInstalledAppVersion(),
          event: 'screen_render_failed' }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  },
  /**
   * Checks minimum supported app version against the server.
   * Returns null when offline or on transient/5xx failure so offline users
   * are never falsely forced onto the mandatory update screen.
   */
  async checkMinimumVersion(
    installedVersion = getInstalledAppVersion(),
    platform = getAppPlatform()
  ): Promise<AppVersionPolicy | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `${API_BASE_URL}/api/v1/app-version?platform=${encodeURIComponent(
        platform
      )}&version=${encodeURIComponent(installedVersion)}`;
      const res = await fetch(url, { method: 'GET', signal: controller.signal });
      if (!res.ok) {
        return null;
      }
      const json = (await res.json()) as { success?: boolean; data?: AppVersionPolicy };
      if (json?.success && json.data) {
        notifyVersionPolicyResolved(json.data);
        return json.data;
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  },
};
