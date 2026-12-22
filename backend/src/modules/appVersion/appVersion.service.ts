export type AppPlatform = 'ios' | 'android' | 'web';

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .slice(0, 3)
      .map((n) => {
        const parsed = Number.parseInt(n.replace(/[^\d].*$/, ''), 10);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
      });
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

export interface VersionPolicyResult {
  platform: AppPlatform;
  minSupportedVersion: string;
  latestVersion: string;
  storeUrl: string;
  updateRequired: boolean;
}

export function getAppVersionPolicy(
  platform: AppPlatform,
  installedVersion?: string
): VersionPolicyResult {
  const minByPlatform: Record<AppPlatform, string> = {
    ios: process.env.MIN_SUPPORTED_VERSION_IOS?.trim() || '1.0.0',
    android: process.env.MIN_SUPPORTED_VERSION_ANDROID?.trim() || '1.0.0',
    web: process.env.MIN_SUPPORTED_VERSION_WEB?.trim() || '1.0.0',
  };
  const latestByPlatform: Record<AppPlatform, string> = {
    ios: process.env.LATEST_VERSION_IOS?.trim() || minByPlatform.ios,
    android: process.env.LATEST_VERSION_ANDROID?.trim() || minByPlatform.android,
    web: process.env.LATEST_VERSION_WEB?.trim() || minByPlatform.web,
  };
  const storeByPlatform: Record<AppPlatform, string> = {
    ios:
      process.env.STORE_URL_IOS?.trim() ||
      'https://apps.apple.com/app/meetnow',
    android:
      process.env.STORE_URL_ANDROID?.trim() ||
      'https://play.google.com/store/apps/details?id=com.instaDate.app',
    web: process.env.STORE_URL_WEB?.trim() || 'https://meetnow.app',
  };

  const minSupportedVersion = minByPlatform[platform];
  const updateRequired = Boolean(
    installedVersion &&
      installedVersion.trim() &&
      compareSemver(installedVersion, minSupportedVersion) < 0
  );

  return {
    platform,
    minSupportedVersion,
    latestVersion: latestByPlatform[platform],
    storeUrl: storeByPlatform[platform],
    updateRequired,
  };
}
