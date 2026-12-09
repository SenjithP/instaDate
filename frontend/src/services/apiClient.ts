import { API_BASE_URL } from '../config/api';
import { authStorage } from './authStorage';
import { updateSocketToken } from './socketClient';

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

let refreshPromise: Promise<string | null> | null = null;

async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const tokens = await authStorage.getTokens();
      if (!tokens?.refreshToken) return null;

      const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });

      if (!res.ok) {
        await authStorage.clearTokens();
        return null;
      }

      const json = (await res.json()) as ApiEnvelope<{
        tokens: { accessToken: string; refreshToken: string };
      }>;

      if (!json.success || !json.data?.tokens) {
        await authStorage.clearTokens();
        return null;
      }

      await authStorage.saveTokens(json.data.tokens);
      updateSocketToken(json.data.tokens.accessToken);
      return json.data.tokens.accessToken;
    } catch {
      return null;
    } finally {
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

  const performFetch = async (accessToken?: string): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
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

  if (authenticated && response.status === 401) {
    const newToken = await tryRefreshAccessToken();
    if (newToken) {
      response = await performFetch(newToken);
    }
  }

  let parsed: ApiEnvelope<T> | null = null;
  const rawText = await response.text();
  try {
    parsed = JSON.parse(rawText) as ApiEnvelope<T>;
  } catch {
    throw new ApiError(
      'Something went wrong on our end. Please try again in a moment.',
      response.status,
      'INVALID_RESPONSE'
    );
  }

  if (!response.ok || !parsed.success || parsed.data === undefined) {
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
