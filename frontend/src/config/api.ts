import Constants from 'expo-constants';
import { Platform } from 'react-native';

function resolveDevHostUrl(): string {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
      .manifest2?.extra?.expoGo?.debuggerHost;

  if (hostUri) {
    const host = hostUri.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1' && !host.endsWith('.exp.direct')) {
      return `http://${host}:4000`;
    }
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000';
  }
  return 'http://localhost:4000';
}

function isNonPublicIpv4Octets(octets: number[]): boolean {
  if (octets.length !== 4 || octets.some((n) => n < 0 || n > 255)) return true;
  const [a, b, c] = octets;
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // link-local 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // private 172.16.0.0/12
  if (a === 192 && b === 168) return true; // private 192.168.0.0/16
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isNonPublicIpv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  return isNonPublicIpv4Octets(m.slice(1).map((n) => Number(n)));
}

function expandIpv6ToWords(host: string): number[] | null {
  const dblIdx = host.indexOf('::');
  if (dblIdx !== -1 && host.indexOf('::', dblIdx + 2) !== -1) {
    return null;
  }
  const parsePart = (part: string): number[] | null => {
    if (!part) return [];
    const tokens = part.split(':');
    const words: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      if (tok.includes('.')) {
        if (i !== tokens.length - 1) return null;
        const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(tok);
        if (!m) return null;
        const octets = m.slice(1).map((n) => Number(n));
        if (octets.some((n) => n < 0 || n > 255)) return null;
        words.push((octets[0]! << 8) | octets[1]!, (octets[2]! << 8) | octets[3]!);
      } else {
        if (!/^[0-9a-f]{1,4}$/i.test(tok)) return null;
        words.push(parseInt(tok, 16));
      }
    }
    return words;
  };

  if (dblIdx === -1) {
    const words = parsePart(host);
    return words && words.length === 8 ? words : null;
  }
  const left = parsePart(host.slice(0, dblIdx));
  const right = parsePart(host.slice(dblIdx + 2));
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isNonPublicIpv6(host: string): boolean {
  if (!host.includes(':')) return false;
  const words = expandIpv6ToWords(host);
  if (!words) return true;
  const [w0, w1, w2, w3, w4, w5, w6, w7] = words;
  // Unspecified ::/128 or Loopback ::1/128
  if (words.slice(0, 7).every((w) => w === 0) && (w7 === 0 || w7 === 1)) {
    return true;
  }
  // IPv4-mapped ::ffff:0:0/96 or IPv4-compatible ::/96
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && (w5 === 0xffff || w5 === 0)) {
    return isNonPublicIpv4Octets([
      (w6! >> 8) & 0xff,
      w6! & 0xff,
      (w7! >> 8) & 0xff,
      w7! & 0xff,
    ]);
  }
  // IPv4-translated ::ffff:0:0:0/96
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0xffff && w5 === 0) {
    return isNonPublicIpv4Octets([
      (w6! >> 8) & 0xff,
      w6! & 0xff,
      (w7! >> 8) & 0xff,
      w7! & 0xff,
    ]);
  }
  if (w0 === 0x0100 && w1 === 0 && w2 === 0 && w3 === 0) return true; // Discard 100::/64
  if (w0 === 0x0064 && w1 === 0xff9b) return true; // NAT64 64:ff9b::/96 & 64:ff9b:1::/48
  if (w0 === 0x2001 && w1 === 0x0db8) return true; // Documentation 2001:db8::/32
  if (w0 === 0x2001 && w1 === 0x0002 && w2 === 0) return true; // Benchmarking 2001:2::/48
  if (w0 === 0x2001 && ((w1! & 0xfff0) === 0x0010 || (w1! & 0xfff0) === 0x0020)) return true; // ORCHID/v2
  if ((w0! & 0xfe00) === 0xfc00) return true; // Unique local fc00::/7
  if ((w0! & 0xffc0) === 0xfe80) return true; // Link-local fe80::/10
  if ((w0! & 0xffc0) === 0xfec0) return true; // Deprecated site-local fec0::/10
  if ((w0! & 0xff00) === 0xff00) return true; // Multicast ff00::/8
  return false;
}

function isDisallowedReleaseHost(hostname: string): boolean {
  const normalized = hostname
    .replace(/^\[|\]$/g, '')
    .trim()
    .replace(/\.+$/, '')
    .toLowerCase();
  if (!normalized) return true;
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized.endsWith('.lan') ||
    normalized.endsWith('.home')
  ) {
    return true;
  }
  if (isNonPublicIpv4(normalized) || isNonPublicIpv6(normalized)) {
    return true;
  }
  // Disallow single-label non-IP hostnames (e.g. "api", "backend")
  if (!normalized.includes('.') && !normalized.includes(':')) {
    return true;
  }
  return false;
}

export function resolveApiBaseUrl(options?: {
  envApiUrl?: string;
  isDev?: boolean;
  isTest?: boolean;
  isIsolatedE2E?: boolean;
  appEnv?: string;
  easProfile?: string;
}): string {
  const isDev =
    options?.isDev ??
    (typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production');
  const isTest =
    options?.isTest ??
    (process.env.NODE_ENV === 'test' || Boolean(process.env.JEST_WORKER_ID));
  const isIsolatedE2E =
    options?.isIsolatedE2E ?? process.env.EXPO_PUBLIC_ISOLATED_E2E === '1';
  const appEnv = (options?.appEnv ?? process.env.EXPO_PUBLIC_APP_ENV ?? '').trim().toLowerCase();
  const easProfile = (options?.easProfile ?? process.env.EAS_BUILD_PROFILE ?? '').trim().toLowerCase();
  const isReleaseEnv =
    appEnv === 'production' ||
    appEnv === 'preview' ||
    easProfile === 'production' ||
    easProfile === 'preview';

  if (isReleaseEnv && isIsolatedE2E) {
    throw new Error(
      'EXPO_PUBLIC_ISOLATED_E2E=1 cannot be enabled in production or preview builds.'
    );
  }

  const rawUrl = (options?.envApiUrl ?? process.env.EXPO_PUBLIC_API_URL ?? '')
    .trim()
    .replace(/\/+$/, '');

  const isReleaseBuild = isReleaseEnv || (!isDev && !isTest && !isIsolatedE2E);

  if (rawUrl) {
    if (isReleaseBuild) {
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        throw new Error(`Invalid EXPO_PUBLIC_API_URL for release build: "${rawUrl}"`);
      }
      if (parsed.protocol !== 'https:' || isDisallowedReleaseHost(parsed.hostname)) {
        throw new Error(
          `Release builds require a public HTTPS EXPO_PUBLIC_API_URL (received "${rawUrl}")`
        );
      }
    }
    return rawUrl;
  }

  if (isReleaseBuild) {
    throw new Error(
      'EXPO_PUBLIC_API_URL is required for production/release builds and cannot fall back to localhost or emulator addresses.'
    );
  }

  return resolveDevHostUrl().replace(/\/+$/, '');
}

export const API_BASE_URL = resolveApiBaseUrl();
