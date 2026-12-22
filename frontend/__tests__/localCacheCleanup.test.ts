import { beforeEach, describe, expect, jest, test } from '@jest/globals';

const mockSecureStoreMap = new Map<string, string>();
let mockFailDeleteKeys = new Set<string>();
let mockFailSetKeys = new Set<string>();
let mockFailGetKeys = new Set<string>();

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => {
    if (mockFailGetKeys.has(key)) {
      throw new Error(`getItemAsync failed for ${key}`);
    }
    return mockSecureStoreMap.get(key) ?? null;
  },
  setItemAsync: async (key: string, val: string) => {
    if (mockFailSetKeys.has(key)) {
      throw new Error(`setItemAsync failed for ${key}`);
    }
    mockSecureStoreMap.set(key, val);
  },
  deleteItemAsync: async (key: string) => {
    if (mockFailDeleteKeys.has(key)) {
      throw new Error(`deleteItemAsync failed for ${key}`);
    }
    mockSecureStoreMap.delete(key);
  },
}));

type LocalCacheModule = typeof import('../src/utils/localCache');

function loadLocalCache(): LocalCacheModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../src/utils/localCache') as LocalCacheModule;
}

describe('localCache — Native SecureStore Durability, Restart Recovery & Legacy Cleanup', () => {
  beforeEach(() => {
    mockSecureStoreMap.clear();
    mockFailDeleteKeys = new Set<string>();
    mockFailSetKeys = new Set<string>();
    mockFailGetKeys = new Set<string>();
    jest.resetModules();
  });

  test('serializes concurrent writeUserLocalJson index updates without losing keys', async () => {
    const cache = loadLocalCache();
    const [ok1, ok2, ok3] = await Promise.all([
      cache.writeUserLocalJson('user-1', 'draft_a', { text: 'A' }),
      cache.writeUserLocalJson('user-1', 'draft_b', { text: 'B' }),
      cache.writeUserLocalJson('user-1', 'draft_c', { text: 'C' }),
    ]);

    expect(ok1).toBe(true);
    expect(ok2).toBe(true);
    expect(ok3).toBe(true);

    const index = JSON.parse(
      mockSecureStoreMap.get('meetnow_u_index_user-1') ?? '[]'
    ) as string[];
    expect(index).toContain(cache.userScopedKey('user-1', 'draft_a'));
    expect(index).toContain(cache.userScopedKey('user-1', 'draft_b'));
    expect(index).toContain(cache.userScopedKey('user-1', 'draft_c'));
  });

  test('never leaves an untraceable draft on disk when index write fails before restart', async () => {
    const cache1 = loadLocalCache();
    await cache1.writeUserLocalJson('user-3', 'draft_existing', { note: 'keep-tracked' });

    // Index write fails on second draft -> write returns false and second draft is NOT written
    mockFailSetKeys.add('meetnow_u_index_user-3');
    const ok = await cache1.writeUserLocalJson('user-3', 'draft_unindexed', { note: 'secret' });
    expect(ok).toBe(false);

    const unindexedKey = cache1.userScopedKey('user-3', 'draft_unindexed');
    const existingKey = cache1.userScopedKey('user-3', 'draft_existing');
    expect(mockSecureStoreMap.has(unindexedKey)).toBe(false);
    expect(mockSecureStoreMap.has(existingKey)).toBe(true);

    // Simulate app restart (fresh module memory) and logout cleanup
    mockFailSetKeys.clear();
    jest.resetModules();
    const cache2 = loadLocalCache();
    await cache2.clearUserLocalCache('user-3');

    expect(mockSecureStoreMap.has(existingKey)).toBe(false);
    expect(mockSecureStoreMap.has(unindexedKey)).toBe(false);
    expect(mockSecureStoreMap.has('meetnow_u_index_user-3')).toBe(false);
  });

  test('preserves index when index read fails during logout and completes cleanup after restart', async () => {
    const cache1 = loadLocalCache();
    await cache1.writeUserLocalJson('user-4', 'draft_sensitive', { note: 'private' });
    const fullKey = cache1.userScopedKey('user-4', 'draft_sensitive');

    // Simulate index read failure during logout
    mockFailGetKeys.add('meetnow_u_index_user-4');
    await cache1.clearUserLocalCache('user-4');

    // Index MUST still be preserved (not wiped) and pending cleanup recorded
    expect(mockSecureStoreMap.has('meetnow_u_index_user-4')).toBe(true);
    expect(mockSecureStoreMap.has('meetnow_u_cleanup_users')).toBe(true);

    // Simulate app restart after transient read error clears
    mockFailGetKeys.clear();
    jest.resetModules();
    const cache2 = loadLocalCache();
    await cache2.retryPendingUserCleanups();

    expect(mockSecureStoreMap.has(fullKey)).toBe(false);
    expect(mockSecureStoreMap.has('meetnow_u_index_user-4')).toBe(false);
    expect(mockSecureStoreMap.has('meetnow_u_cleanup_users')).toBe(false);
  });

  test('retains failed cleanup entries in index for retry and clears them on subsequent cleanup', async () => {
    const cache = loadLocalCache();
    await cache.writeUserLocalJson('user-2', 'draft_keep_retry', { note: 'sensitive' });
    await cache.writeUserLocalJson('user-2', 'draft_clean_first', { note: 'gone' });

    const stickyKey = cache.userScopedKey('user-2', 'draft_keep_retry');
    const cleanKey = cache.userScopedKey('user-2', 'draft_clean_first');
    mockFailDeleteKeys.add(stickyKey);

    await cache.clearUserLocalCache('user-2');

    expect(mockSecureStoreMap.has(cleanKey)).toBe(false);
    expect(mockSecureStoreMap.has(stickyKey)).toBe(true);
    const remainingIndex = JSON.parse(
      mockSecureStoreMap.get('meetnow_u_index_user-2') ?? '[]'
    ) as string[];
    expect(remainingIndex).toEqual([stickyKey]);

    mockFailDeleteKeys.clear();
    await cache.clearUserLocalCache('user-2');
    expect(mockSecureStoreMap.has(stickyKey)).toBe(false);
    expect(mockSecureStoreMap.has('meetnow_u_index_user-2')).toBe(false);
  });

  test('removes unopened legacy native drafts on logout without reopening their screens', async () => {
    // Seed legacy dynamic native drafts directly in SecureStore (never opened after update)
    mockSecureStoreMap.set(
      'draft_feedback_user-5_date-99',
      JSON.stringify({ meetAgain: 'YES', notes: 'Legacy private feedback' })
    );
    mockSecureStoreMap.set(
      'draft_chat_report_user-5_match-44',
      JSON.stringify({ details: 'Legacy chat report' })
    );
    mockSecureStoreMap.set(
      'draft_safety_report_user-5_peer-77_date-99',
      JSON.stringify({ details: 'Legacy safety report' })
    );

    const cache = loadLocalCache();
    await cache.clearUserLocalCache('user-5', {
      matchIds: ['match-44'],
      peerIds: ['peer-77'],
      dateIds: ['date-99'],
    });

    expect(mockSecureStoreMap.has('draft_feedback_user-5_date-99')).toBe(false);
    expect(mockSecureStoreMap.has('draft_chat_report_user-5_match-44')).toBe(false);
    expect(mockSecureStoreMap.has('draft_safety_report_user-5_peer-77_date-99')).toBe(false);
  });

  test('removes unopened legacy native drafts during offline/post-delete logout using stored user context IDs', async () => {
    const cache1 = loadLocalCache();
    await cache1.recordUserLegacyContextIds('user-6', {
      dateIds: ['date-101'],
      matchIds: ['match-202'],
      peerIds: ['peer-303'],
    });
    mockSecureStoreMap.set(
      'draft_feedback_user-6_date-101',
      JSON.stringify({ meetAgain: 'NO', notes: 'Offline logout legacy draft' })
    );

    // Simulate app restart and offline/post-delete logout where caller has no network IDs
    jest.resetModules();
    const cache2 = loadLocalCache();
    await cache2.clearUserLocalCache('user-6');

    expect(mockSecureStoreMap.has('draft_feedback_user-6_date-101')).toBe(false);
    expect(mockSecureStoreMap.has('meetnow_u_ctx_user-6')).toBe(false);
  });

  test('preserves context IDs on read failure during logout and deletes legacy drafts after restart', async () => {
    const cache1 = loadLocalCache();
    await cache1.recordUserLegacyContextIds('user-7', { dateIds: ['date-777'] });
    mockSecureStoreMap.set(
      'draft_feedback_user-7_date-777',
      JSON.stringify({ meetAgain: 'YES', notes: 'Sensitive' })
    );

    mockFailGetKeys.add('meetnow_u_ctx_user-7');
    await cache1.clearUserLocalCache('user-7');

    // Context key MUST be preserved when reading it failed, and pending cleanup recorded
    expect(mockSecureStoreMap.has('meetnow_u_ctx_user-7')).toBe(true);
    expect(mockSecureStoreMap.has('meetnow_u_cleanup_users')).toBe(true);

    mockFailGetKeys.clear();
    jest.resetModules();
    const cache2 = loadLocalCache();
    await cache2.retryPendingUserCleanups();

    expect(mockSecureStoreMap.has('draft_feedback_user-7_date-777')).toBe(false);
    expect(mockSecureStoreMap.has('meetnow_u_ctx_user-7')).toBe(false);
    expect(mockSecureStoreMap.has('meetnow_u_cleanup_users')).toBe(false);
  });

  test('records legacy invalidation cutoff on logout even when context IDs are completely missing', async () => {
    mockSecureStoreMap.set(
      'draft_feedback_user-8_unknown-date-999',
      JSON.stringify({ meetAgain: 'NO', notes: 'Unknown historical draft' })
    );
    const cache = loadLocalCache();
    await cache.clearUserLocalCache('user-8');

    const cutoff = await cache.getUserLegacyCutoff('user-8');
    expect(typeof cutoff).toBe('number');
    expect(cutoff).toBeGreaterThan(0);
  });

  test('retains pending cleanup when logout cutoff marker write fails and persists cutoff after restart', async () => {
    mockFailSetKeys.add('meetnow_u_legacy_cutoff_user-9');
    const cache1 = loadLocalCache();
    await cache1.clearUserLocalCache('user-9');

    expect(mockSecureStoreMap.has('meetnow_u_cleanup_users')).toBe(true);
    expect(mockSecureStoreMap.has('meetnow_u_legacy_cutoff_user-9')).toBe(false);

    mockFailSetKeys.clear();
    jest.resetModules();
    const cache2 = loadLocalCache();
    await cache2.retryPendingUserCleanups();

    expect(mockSecureStoreMap.has('meetnow_u_legacy_cutoff_user-9')).toBe(true);
    expect(mockSecureStoreMap.has('meetnow_u_cleanup_users')).toBe(false);
    const status = await cache2.getUserLegacyCutoffStatus('user-9');
    expect(status.status).toBe('active');
  });

  test('distinguishes missing cutoff marker from storage read failure (uncertain status)', async () => {
    const cache = loadLocalCache();
    expect(await cache.getUserLegacyCutoffStatus('user-10')).toEqual({ status: 'none' });

    mockFailGetKeys.add('meetnow_u_legacy_cutoff_user-10');
    expect(await cache.getUserLegacyCutoffStatus('user-10')).toEqual({
      status: 'uncertain',
    });
  });

  test('returns uncertain when cutoff write failed and pending-cleanup list cannot be read', async () => {
    mockFailSetKeys.add('meetnow_u_legacy_cutoff_user-11');
    const cache1 = loadLocalCache();
    await cache1.clearUserLocalCache('user-11');

    // Also fail reading pending cleanup list
    mockFailGetKeys.add('meetnow_u_cleanup_users');
    expect(await cache1.getUserLegacyCutoffStatus('user-11')).toEqual({
      status: 'uncertain',
    });
    expect(await cache1.retryPendingUserCleanups()).toBe(false);

    // Even after restart with pending cleanup list unreadable, status remains uncertain
    jest.resetModules();
    const cache2 = loadLocalCache();
    expect(await cache2.getUserLegacyCutoffStatus('user-11')).toEqual({
      status: 'uncertain',
    });
    expect(await cache2.retryPendingUserCleanups()).toBe(false);
  });
});
