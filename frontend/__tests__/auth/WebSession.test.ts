import { expect, jest, test } from '@jest/globals';
import { authStorage } from '../../src/services/authStorage';

jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('expo-secure-store', () => ({}));

function storage() {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    key: (index: number) => [...values.keys()][index] ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  };
}

test('web migration clears persistent credentials and profiles and keeps new tokens tab scoped', async () => {
  const local = storage();
  const session = storage();
  const descriptors = Object.getOwnPropertyDescriptors(window);
  try {
    Object.defineProperties(window, {
      localStorage: { configurable: true, value: local },
      sessionStorage: { configurable: true, value: session },
    });
    for (const key of ['meetnow_access_token', 'meetnow_refresh_token', 'meetnow_profile_old', 'meetnow_last_profile_user']) {
      local.setItem(key, 'old');
    }
    local.setItem('unrelated', 'retain');
    expect(await authStorage.getTokens()).toBeNull();
    expect(local.length).toBe(1);
    expect(local.getItem('unrelated')).toBe('retain');
    const tokens = { accessToken: 'access', refreshToken: 'refresh' };
    await authStorage.saveTokens(tokens);
    expect(await authStorage.getTokens()).toEqual(tokens);
    expect(local.length).toBe(1);
    session.clear();
    expect(await authStorage.getTokens()).toBeNull();
    await authStorage.saveTokens(tokens);
    await authStorage.clearTokens();
    expect(session.length).toBe(0);
  } finally {
    for (const key of ['localStorage', 'sessionStorage'] as const) {
      if (descriptors[key]) Object.defineProperty(window, key, descriptors[key]);
      else Reflect.deleteProperty(window, key);
    }
  }
});
