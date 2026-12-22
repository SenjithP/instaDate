import { API_BASE_URL } from '../config/api';

export interface ServiceReadinessResult {
  ready: boolean;
  status: 'ready' | 'degraded' | 'unreachable';
  database?: string;
}

let inFlightCheck: Promise<ServiceReadinessResult> | null = null;
let lastReturnRoute: string | null = null;
const outageListeners = new Set<() => void>();

export function buildReturnRoute(
  pathname: string,
  params?: Record<string, string | string[] | undefined>
): string {
  const cleanPath = pathname && pathname.startsWith('/') ? pathname : '/';
  if (
    typeof window !== 'undefined' &&
    window.location?.pathname === cleanPath &&
    window.location.search
  ) {
    return `${cleanPath}${window.location.search}`;
  }
  if (!params) return cleanPath;
  const search = new URLSearchParams();
  for (const [key, raw] of Object.entries(params)) {
    const val = Array.isArray(raw) ? raw[0] : raw;
    if (typeof val === 'string' && val.length > 0 && !cleanPath.endsWith(`/${val}`)) {
      search.set(key, val);
    }
  }
  const qs = search.toString();
  return qs ? `${cleanPath}?${qs}` : cleanPath;
}

export function setServiceOutageReturnRoute(route: string | null): void {
  if (
    route &&
    route.startsWith('/') &&
    !route.startsWith('//') &&
    !route.startsWith('/service-unavailable') &&
    !route.startsWith('/update-required')
  ) {
    lastReturnRoute = route;
  }
}

export function consumeServiceOutageReturnRoute(): string {
  const next = lastReturnRoute;
  lastReturnRoute = null;
  return next || '/';
}

export function onServiceUnavailable(listener: () => void): () => void {
  outageListeners.add(listener);
  return () => {
    outageListeners.delete(listener);
  };
}

export function notifyServiceUnavailable(): void {
  for (const listener of outageListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

export async function checkServiceReadiness(): Promise<ServiceReadinessResult> {
  if (inFlightCheck) {
    return inFlightCheck;
  }

  inFlightCheck = (async (): Promise<ServiceReadinessResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${API_BASE_URL}/health/ready`, {
        method: 'GET',
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => null)) as {
        status?: string;
        dependencies?: { database?: string };
      } | null;
      return {
        ready: res.ok && json?.status === 'ready',
        status: res.ok ? 'ready' : 'degraded',
        ...(json?.dependencies?.database ? { database: json.dependencies.database } : {}),
      };
    } catch {
      return { ready: false, status: 'unreachable' };
    } finally {
      clearTimeout(timer);
      inFlightCheck = null;
    }
  })();

  return inFlightCheck;
}
