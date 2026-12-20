import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY_PREFIX = 'meetnow_active_interest_';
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

export async function saveActiveInterestId(
  userId: string,
  interestId: string
): Promise<void> {
  const key = `${KEY_PREFIX}${userId}`;
  memoryFallback.set(key, interestId);
  if (Platform.OS === 'web') {
    const ls = getWebStorage();
    if (ls) {
      ls.setItem(key, interestId);
      return;
    }
  }
  try {
    await SecureStore.setItemAsync(key, interestId);
  } catch {
    // memoryFallback already updated
  }
}

export async function getActiveInterestId(
  userId: string
): Promise<string | null> {
  const key = `${KEY_PREFIX}${userId}`;
  if (Platform.OS === 'web') {
    const ls = getWebStorage();
    if (ls) {
      return ls.getItem(key) ?? memoryFallback.get(key) ?? null;
    }
  }
  try {
    const val = await SecureStore.getItemAsync(key);
    return val ?? memoryFallback.get(key) ?? null;
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

export async function clearActiveInterestId(userId: string): Promise<void> {
  const key = `${KEY_PREFIX}${userId}`;
  memoryFallback.delete(key);
  if (Platform.OS === 'web') {
    const ls = getWebStorage();
    if (ls) {
      ls.removeItem(key);
      return;
    }
  }
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // memoryFallback already cleared
  }
}
