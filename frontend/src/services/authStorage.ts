import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { CompletedProfileData } from '../schemas/profileSetupSchema';

const ACCESS_TOKEN_KEY = 'meetnow_access_token';
const REFRESH_TOKEN_KEY = 'meetnow_refresh_token';
const PROFILE_KEY_PREFIX = 'meetnow_profile_';
const LAST_PROFILE_USER_KEY = 'meetnow_last_profile_user';
const OTP_CHALLENGE_KEY = 'meetnow_otp_challenge';
const PHONE_DRAFT_KEY = 'meetnow_phone_auth_draft';

export interface PendingOtpChallenge {
  challengeId: string;
  contact: string;
  channel: 'SMS' | 'WHATSAPP';
}

export interface PhoneAuthDraft {
  countryCode: string;
  phoneNumber: string;
  channel: 'SMS' | 'WHATSAPP';
}

const memoryFallback = new Map<string, string>();

function getWebStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null;
  } catch {
    return null;
  }
}

function getWebSessionStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage
      ? window.sessionStorage
      : null;
  } catch {
    return null;
  }
}

async function setSessionItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    const ss = getWebSessionStorage();
    if (ss) {
      ss.setItem(key, value);
      return;
    }
    memoryFallback.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getSessionItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    const ss = getWebSessionStorage();
    if (ss) return ss.getItem(key);
    return memoryFallback.get(key) ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function deleteSessionItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    const ss = getWebSessionStorage();
    if (ss) {
      ss.removeItem(key);
      return;
    }
    memoryFallback.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

// Browser credentials and cached profile are tab-scoped. Remove old persistent
// entries rather than silently restoring a session after a browser restart.
function clearLegacyWebAuth(): void {
  if (Platform.OS !== 'web') return;
  const legacy = getWebStorage();
  if (!legacy) return;
  legacy.removeItem(ACCESS_TOKEN_KEY);
  legacy.removeItem(REFRESH_TOKEN_KEY);
  legacy.removeItem(LAST_PROFILE_USER_KEY);
  for (let i = legacy.length - 1; i >= 0; i--) {
    const key = legacy.key(i);
    if (key?.startsWith(PROFILE_KEY_PREFIX)) legacy.removeItem(key);
  }
}

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export const authStorage = {
  async saveTokens(tokens: StoredTokens): Promise<void> {
    clearLegacyWebAuth();
    await Promise.all([
      setSessionItem(ACCESS_TOKEN_KEY, tokens.accessToken),
      setSessionItem(REFRESH_TOKEN_KEY, tokens.refreshToken),
    ]);
  },

  async getTokens(): Promise<StoredTokens | null> {
    clearLegacyWebAuth();
    const [accessToken, refreshToken] = await Promise.all([
      getSessionItem(ACCESS_TOKEN_KEY),
      getSessionItem(REFRESH_TOKEN_KEY),
    ]);
    if (!accessToken || !refreshToken) return null;
    return { accessToken, refreshToken };
  },

  async clearTokens(): Promise<void> {
    clearLegacyWebAuth();
    const lastUserId = await getSessionItem(LAST_PROFILE_USER_KEY);
    await Promise.all([
      deleteSessionItem(ACCESS_TOKEN_KEY),
      deleteSessionItem(REFRESH_TOKEN_KEY),
      deleteSessionItem(LAST_PROFILE_USER_KEY),
      ...(lastUserId ? [deleteSessionItem(`${PROFILE_KEY_PREFIX}${lastUserId}`)] : []),
    ]);
  },

  async saveProfile(userId: string, profile: CompletedProfileData): Promise<void> {
    await Promise.all([
      setSessionItem(LAST_PROFILE_USER_KEY, userId),
      setSessionItem(`${PROFILE_KEY_PREFIX}${userId}`, JSON.stringify(profile)),
    ]);
  },

  async getProfile(userId: string): Promise<CompletedProfileData | null> {
    const raw = await getSessionItem(`${PROFILE_KEY_PREFIX}${userId}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as CompletedProfileData;
    } catch {
      return null;
    }
  },

  async savePendingOtpChallenge(challenge: PendingOtpChallenge): Promise<void> {
    await setSessionItem(OTP_CHALLENGE_KEY, JSON.stringify(challenge));
  },

  async getPendingOtpChallenge(): Promise<PendingOtpChallenge | null> {
    const raw = await getSessionItem(OTP_CHALLENGE_KEY);
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const rec = parsed as Record<string, unknown>;
      if (
        typeof rec.challengeId !== 'string' ||
        !rec.challengeId.trim() ||
        typeof rec.contact !== 'string' ||
        !rec.contact.trim() ||
        (rec.channel !== 'SMS' && rec.channel !== 'WHATSAPP')
      ) {
        return null;
      }
      return {
        challengeId: rec.challengeId,
        contact: rec.contact,
        channel: rec.channel,
      };
    } catch {
      return null;
    }
  },

  async clearPendingOtpChallenge(): Promise<void> {
    await deleteSessionItem(OTP_CHALLENGE_KEY);
  },

  async savePhoneAuthDraft(draft: PhoneAuthDraft): Promise<void> {
    await setSessionItem(PHONE_DRAFT_KEY, JSON.stringify(draft));
  },

  async getPhoneAuthDraft(): Promise<PhoneAuthDraft | null> {
    const raw = await getSessionItem(PHONE_DRAFT_KEY);
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const rec = parsed as Record<string, unknown>;
      if (
        typeof rec.countryCode !== 'string' ||
        typeof rec.phoneNumber !== 'string' ||
        (rec.channel !== 'SMS' && rec.channel !== 'WHATSAPP')
      ) {
        return null;
      }
      return {
        countryCode: rec.countryCode,
        phoneNumber: rec.phoneNumber,
        channel: rec.channel,
      };
    } catch {
      return null;
    }
  },

  async clearPhoneAuthDraft(): Promise<void> {
    await deleteSessionItem(PHONE_DRAFT_KEY);
  },
};
