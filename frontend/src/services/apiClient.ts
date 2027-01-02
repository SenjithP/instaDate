import { API_BASE_URL } from '../config/api';
import { authStorage } from './authStorage';
import { draftStorage } from './draftStorage';
import { updateSocketToken } from './socketClient';
import { router } from 'expo-router';
import { notifyServiceUnavailable } from './serviceHealth';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

type RefreshOutcome =
  | { status: 'REFRESHED'; accessToken: string }
  | { status: 'TERMINAL_EXPIRED' }
  | { status: 'TRANSIENT_ERROR'; error: ApiError };

let refreshPromise: Promise<RefreshOutcome> | null = null;
let isRedirectingToSessionExpiry = false;
const terminalExpiryListeners = new Set<() => void>();

export function onTerminalSessionExpiry(listener: () => void): () => void {
  terminalExpiryListeners.add(listener);
  return () => {
    terminalExpiryListeners.delete(listener);
  };
}

function notifyTerminalSessionExpiry(): void {
  for (const listener of terminalExpiryListeners) {
    try {
      listener();
    } catch {
      // Listener errors must never block expiry handling
    }
  }
}

export function resetSessionExpiryGuard(): void {
  isRedirectingToSessionExpiry = false;
}

export function isSessionExpiryRedirectActive(): boolean {
  return isRedirectingToSessionExpiry;
}

async function tryRefreshAccessToken(): Promise<RefreshOutcome> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async (): Promise<RefreshOutcome> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const tokens = await authStorage.getTokens();
      if (!tokens?.refreshToken) {
        return { status: 'TERMINAL_EXPIRED' };
      }

      const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
        signal: controller.signal,
      });

      const sessionChanged = async () =>
        (await authStorage.getTokens())?.refreshToken !== tokens.refreshToken;
      if (await sessionChanged()) throw new Error('Session changed');
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as
          | { error?: { code?: string; message?: string } }
          | null;
        const errCode = errJson?.error?.code;
        if (res.status === 409 || errCode === 'REFRESH_CONCURRENT') {
          return {
            status: 'TRANSIENT_ERROR',
            error: new ApiError(
              errJson?.error?.message ?? 'Session refresh in progress. Please try again.',
              res.status,
              'REFRESH_CONCURRENT'
            ),
          };
        }
        // Only clear credentials on terminal auth errors (401/403), NEVER on transient 5xx/409/network issues
        if (res.status === 401 || res.status === 403) {
          await authStorage.clearTokens();
          return { status: 'TERMINAL_EXPIRED' };
        }
        return {
          status: 'TRANSIENT_ERROR',
          error: new ApiError(
            'Unable to verify your session right now. Please try again.',
            res.status,
            res.status === 503 ? 'SERVICE_UNAVAILABLE' : 'INTERNAL_ERROR'
          ),
        };
      }

      const json = (await res.json()) as ApiEnvelope<{
        tokens: { accessToken: string; refreshToken: string };
      }>;

      if (await sessionChanged()) throw new Error('Session changed');
      if (!json.success || !json.data?.tokens) {
        await authStorage.clearTokens();
        return { status: 'TERMINAL_EXPIRED' };
      }

      await authStorage.saveTokens(json.data.tokens);
      updateSocketToken(json.data.tokens.accessToken);
      isRedirectingToSessionExpiry = false;
      return { status: 'REFRESHED', accessToken: json.data.tokens.accessToken };
    } catch (err) {
      // Transient network/timeout error must NOT clear tokens or trigger false session-expiry
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          status: 'TRANSIENT_ERROR',
          error: new ApiError('Request timed out. Please try again.', 408, 'TIMEOUT'),
        };
      }
      return {
        status: 'TRANSIENT_ERROR',
        error: new ApiError(
          'Unable to connect right now. Please check your internet connection and try again.',
          0,
          'NETWORK_ERROR'
        ),
      };
    } finally {
      clearTimeout(timer);
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    authenticated?: boolean;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    authenticated = false,
    timeoutMs = 12_000,
  } = options;

  const performFetch = async (accessToken?: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
      // Keep the timeout active until the body has arrived, not just the headers.
      const text = await res.text();
      return { status: res.status, ok: res.ok, text };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiError('Request timed out. Please try again.', 408, 'TIMEOUT');
      }
      throw new ApiError(
        'Unable to connect right now. Please check your internet connection and try again.',
        0,
        'NETWORK_ERROR'
      );
    } finally {
      clearTimeout(timer);
    }
  };

  let accessToken: string | undefined;
  if (authenticated) {
    const stored = await authStorage.getTokens();
    accessToken = stored?.accessToken;
  }

  let response = await performFetch(accessToken);

  const shouldNotifyOutage = !path.startsWith('/api/v1/auth/');

  if (authenticated && response.status === 401) {
    const refreshResult = await tryRefreshAccessToken();
    if (refreshResult.status === 'REFRESHED') {
      response = await performFetch(refreshResult.accessToken);
    } else if (refreshResult.status === 'TRANSIENT_ERROR') {
      // Preserve tokens and drafts on offline/timeout/5xx refresh failure
      if (refreshResult.error.status === 503 && shouldNotifyOutage) {
        notifyServiceUnavailable();
      }
      throw refreshResult.error;
    } else {
      // Terminal session expiry - preserve eligible drafts, mark recovery pending,
      // clear in-memory auth state via listeners, and redirect exactly once (P2-FINAL-01).
      await draftStorage.markSessionRecoveryPending().catch(() => {});
      notifyTerminalSessionExpiry();
      if (!isRedirectingToSessionExpiry) {
        isRedirectingToSessionExpiry = true;
        router.replace('/session-expiry');
      }
      throw new ApiError(
        'Your session has expired. Please sign in again.',
        401,
        'SESSION_EXPIRED'
      );
    }
  }

  let parsed: ApiEnvelope<T> | null = null;
  const rawText = response.text;
  try {
    parsed = JSON.parse(rawText) as ApiEnvelope<T>;
    if (!parsed || typeof parsed !== "object") throw new Error("Invalid envelope");
  } catch {
    if (response.status === 503 && shouldNotifyOutage) {
      notifyServiceUnavailable();
    }
    throw new ApiError(
      'Something went wrong on our end. Please try again in a moment.',
      response.status,
      'INVALID_RESPONSE'
    );
  }

  if (!response.ok || !parsed.success || parsed.data === undefined) {
    // The planner handles a venue provider outage inline and retains the match.
    const venueLookupFailed =
      path.split('?')[0] === '/api/v1/dates/spots' &&
      parsed.error?.code === 'VENUES_UNAVAILABLE';
    if (response.status === 503 && shouldNotifyOutage && !venueLookupFailed) {
      notifyServiceUnavailable();
    }
    let message = parsed.error?.message || 'Something went wrong. Please try again.';
    if (
      parsed.error?.code === 'VALIDATION_ERROR' &&
      parsed.error.details &&
      typeof parsed.error.details === 'object'
    ) {
      for (const value of Object.values(
        parsed.error.details as Record<string, unknown>
      )) {
        if (Array.isArray(value) && typeof value[0] === 'string' && value[0]) {
          message = value[0];
          break;
        }
      }
    }

    throw new ApiError(
      message,
      response.status,
      parsed.error?.code || 'REQUEST_FAILED',
      parsed.error?.details
    );
  }

  return parsed.data;
}
