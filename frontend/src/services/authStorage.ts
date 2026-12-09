import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { CompletedProfileData } from '../schemas/profileSetupSchema';

const ACCESS_TOKEN_KEY = 'meetnow_access_token';
const REFRESH_TOKEN_KEY = 'meetnow_refresh_token';
const PROFILE_KEY_PREFIX = 'meetnow_profile_';
const LAST_PROFILE_USER_KEY = 'meetnow_last_profile_user';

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

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    const ls = getWebStorage();
    if (ls) {
      ls.setItem(key, value);
      return;
    }
    memoryFallback.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    const ls = getWebStorage();
    if (ls) return ls.getItem(key);
    return memoryFallback.get(key) ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    const ls = getWebStorage();
    if (ls) {
      ls.removeItem(key);
      return;
    }
    memoryFallback.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export const authStorage = {
  async saveTokens(tokens: StoredTokens): Promise<void> {
    await Promise.all([
      setItem(ACCESS_TOKEN_KEY, tokens.accessToken),
      setItem(REFRESH_TOKEN_KEY, tokens.refreshToken),
    ]);
  },

  async getTokens(): Promise<StoredTokens | null> {
    const [accessToken, refreshToken] = await Promise.all([
      getItem(ACCESS_TOKEN_KEY),
      getItem(REFRESH_TOKEN_KEY),
    ]);
    if (!accessToken || !refreshToken) return null;
    return { accessToken, refreshToken };
  },

  async clearTokens(): Promise<void> {
    const lastUserId = await getItem(LAST_PROFILE_USER_KEY);
    await Promise.all([
      deleteItem(ACCESS_TOKEN_KEY),
      deleteItem(REFRESH_TOKEN_KEY),
      deleteItem(LAST_PROFILE_USER_KEY),
      ...(lastUserId ? [deleteItem(`${PROFILE_KEY_PREFIX}${lastUserId}`)] : []),
    ]);
  },

  async saveProfile(userId: string, profile: CompletedProfileData): Promise<void> {
    await Promise.all([
      setItem(LAST_PROFILE_USER_KEY, userId),
      setItem(`${PROFILE_KEY_PREFIX}${userId}`, JSON.stringify(profile)),
    ]);
  },

  async getProfile(userId: string): Promise<CompletedProfileData | null> {
    const raw = await getItem(`${PROFILE_KEY_PREFIX}${userId}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as CompletedProfileData;
    } catch {
      return null;
    }
  },
};
