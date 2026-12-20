import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  draftStorage,
  isConsistentRecoveryRecord,
  isSupportedConversationId,
  isValidConversationId,
  isValidIsoDate,
  isValidProductionConversationId,
  memoryFallback,
} from '../../src/services/draftStorage';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    setItemAsync: jest.fn(async (k: string, v: string) => {
      store.set(k, v);
    }),
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    deleteItemAsync: jest.fn(async (k: string) => {
      store.delete(k);
    }),
  };
});

describe('Draft Recovery Validation — FG-05 & Task C', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await draftStorage.clearRecoveryContext();
  });

  describe('isValidConversationId', () => {
    it('accepts valid alphanumeric IDs with underscore and hyphen', () => {
      expect(isValidConversationId('match-123')).toBe(true);
      expect(isValidConversationId('match_123')).toBe(true);
      expect(isValidConversationId('abc123XYZ')).toBe(true);
    });

    it('rejects empty string', () => {
      expect(isValidConversationId('')).toBe(false);
    });

    it('rejects strings with invalid characters', () => {
      expect(isValidConversationId('match@123')).toBe(false);
      expect(isValidConversationId('match 123')).toBe(false);
      expect(isValidConversationId('match/123')).toBe(false);
      expect(isValidConversationId('match.123')).toBe(false);
    });

    it('rejects strings longer than 128 chars', () => {
      expect(isValidConversationId('a'.repeat(129))).toBe(false);
      expect(isValidConversationId('a'.repeat(128))).toBe(true);
    });

    it('rejects non-string inputs', () => {
      expect(isValidConversationId(null as unknown)).toBe(false);
      expect(isValidConversationId(undefined as unknown)).toBe(false);
      expect(isValidConversationId(123 as unknown)).toBe(false);
      expect(isValidConversationId({} as unknown)).toBe(false);
    });

    it('trims whitespace before validation', () => {
      expect(isValidConversationId('  match-123  ')).toBe(true);
      expect(isValidConversationId('   ')).toBe(false);
    });
  });

  describe('isValidIsoDate', () => {
    it('accepts valid ISO 8601 date strings', () => {
      expect(isValidIsoDate('2026-12-14T10:00:00.000Z')).toBe(true);
      expect(isValidIsoDate('2026-01-01T00:00:00.000Z')).toBe(true);
      expect(isValidIsoDate('2026-12-31T23:59:59.999Z')).toBe(true);
    });

    it('rejects non-ISO date strings', () => {
      expect(isValidIsoDate('2026-12-14 10:00:00')).toBe(false);
      expect(isValidIsoDate('14/12/2026')).toBe(false);
      expect(isValidIsoDate('invalid')).toBe(false);
      expect(isValidIsoDate('')).toBe(false);
    });

    it('rejects dates that don\'t round-trip correctly', () => {
      // These would parse but not serialize back to the same string
      expect(isValidIsoDate('2026-12-14T10:00:00Z')).toBe(false); // missing milliseconds
    });
  });

  describe('isConsistentRecoveryRecord', () => {
    it('accepts valid recovery record with all required fields', () => {
      const record = {
        userId: 'user-123',
        route: '/chat/match-1',
        conversationId: 'match-1',
        draftText: 'Hello',
        pendingRecovery: true,
        savedAt: '2026-12-14T10:00:00.000Z',
      };
      expect(isConsistentRecoveryRecord(record)).toBe(true);
    });

    it('accepts valid recovery record without optional fields', () => {
      const record = {
        userId: 'user-123',
        route: '/profile-setup',
        pendingRecovery: false,
        savedAt: '2026-12-14T10:00:00.000Z',
      };
      expect(isConsistentRecoveryRecord(record)).toBe(true);
    });

    it('rejects null or non-object', () => {
      expect(isConsistentRecoveryRecord(null)).toBe(false);
      expect(isConsistentRecoveryRecord(undefined)).toBe(false);
      expect(isConsistentRecoveryRecord('string')).toBe(false);
      expect(isConsistentRecoveryRecord(123)).toBe(false);
    });

    it('rejects missing or empty userId', () => {
      expect(isConsistentRecoveryRecord({ userId: '', route: '/chat/m1', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
      expect(isConsistentRecoveryRecord({ route: '/chat/m1', savedAt: '2026-12-14T10:00:00.000Z' } as any)).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: '  ', route: '/chat/m1', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
    });

    it('rejects invalid route', () => {
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/reset-password', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/session-expiry', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/../secret', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: 'chat/m1', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
    });

    it('rejects invalid savedAt format', () => {
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/m1', savedAt: 'invalid' })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/m1', savedAt: '2026-12-14 10:00:00' })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/m1', savedAt: 123 as any })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/m1' } as any)).toBe(false);
    });

    it('rejects invalid pendingRecovery type', () => {
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/m1', savedAt: '2026-12-14T10:00:00.000Z', pendingRecovery: 'true' as any })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/m1', savedAt: '2026-12-14T10:00:00.000Z', pendingRecovery: 1 as any })).toBe(false);
    });

    it('rejects invalid draftText type', () => {
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/m1', savedAt: '2026-12-14T10:00:00.000Z', draftText: 123 as any })).toBe(false);
    });

    it('validates chat route conversationId matches route', () => {
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/match-1', conversationId: 'match-1', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(true);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/507f1f77bcf86cd799439011', conversationId: '507f1f77bcf86cd799439011', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(true);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/550e8400-e29b-41d4-a716-446655440000', conversationId: '550e8400-e29b-41d4-a716-446655440000', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(true);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/match-1', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/match-1', conversationId: 'different', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/invalid@id', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/match-1/extra', conversationId: 'match-1', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/chat/random-id', conversationId: 'random-id', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/home-evil', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
    });

    it('distinguishes production Mongo/UUID IDs from legacy and unsupported IDs (A-03)', () => {
      const mongoId = '507f1f77bcf86cd799439011';
      const uuid = '550e8400-e29b-41d4-a716-446655440000';
      expect(isValidProductionConversationId(mongoId)).toBe(true);
      expect(isValidProductionConversationId(uuid)).toBe(true);
      expect(isValidProductionConversationId('match-1')).toBe(false);
      expect(isValidProductionConversationId('foo')).toBe(false);

      expect(isSupportedConversationId('match-1', { allowLegacy: true })).toBe(true);
      expect(isSupportedConversationId('match-1', { allowLegacy: false })).toBe(false);
      expect(isSupportedConversationId('random-string', { allowLegacy: true })).toBe(false);
      expect(isSupportedConversationId(mongoId, { allowLegacy: false })).toBe(true);
      expect(isSupportedConversationId(uuid, { allowLegacy: false })).toBe(true);
    });

    it('validates conversationId on non-chat routes', () => {
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/profile-setup', conversationId: 'match-1', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(true);
      expect(isConsistentRecoveryRecord({ userId: 'u1', route: '/profile-setup', conversationId: 'invalid@id', savedAt: '2026-12-14T10:00:00.000Z' })).toBe(false);
    });
  });

  describe('draftStorage integration', () => {
    it('saves and retrieves valid recovery context', async () => {
      await draftStorage.saveRecoveryContext({
        userId: 'user-123',
        route: '/chat/match-1',
        conversationId: 'match-1',
        draftText: 'Test draft',
        pendingRecovery: true,
      });

      const ctx = await draftStorage.getRecoveryContext();
      expect(ctx).not.toBeNull();
      expect(ctx?.userId).toBe('user-123');
      expect(ctx?.route).toBe('/chat/match-1');
      expect(ctx?.conversationId).toBe('match-1');
      expect(ctx?.draftText).toBe('Test draft');
      expect(ctx?.pendingRecovery).toBe(true);
      expect(ctx?.savedAt).toBeDefined();
    });

    it('rejects malformed stored records and returns null', async () => {
      // Directly write malformed JSON to storage
      memoryFallback.set('meetnow_recovery_context', JSON.stringify({
        userId: 'user-123',
        route: '/chat/match-1',
        savedAt: 'invalid-date', // Invalid ISO date
      }));

      const ctx = await draftStorage.getRecoveryContext();
      expect(ctx).toBeNull();
    });

    it('rejects records with invalid pendingRecovery type', async () => {
      memoryFallback.set('meetnow_recovery_context', JSON.stringify({
        userId: 'user-123',
        route: '/chat/match-1',
        savedAt: '2026-12-14T10:00:00.000Z',
        pendingRecovery: 'yes', // Should be boolean
      }));

      const ctx = await draftStorage.getRecoveryContext();
      expect(ctx).toBeNull();
    });

    it('rejects records with invalid draftText type', async () => {
      memoryFallback.set('meetnow_recovery_context', JSON.stringify({
        userId: 'user-123',
        route: '/chat/match-1',
        savedAt: '2026-12-14T10:00:00.000Z',
        draftText: 123, // Should be string
      }));

      const ctx = await draftStorage.getRecoveryContext();
      expect(ctx).toBeNull();
    });

    it('rejects records with conversationId mismatch on chat routes', async () => {
      memoryFallback.set('meetnow_recovery_context', JSON.stringify({
        userId: 'user-123',
        route: '/chat/match-1',
        conversationId: 'match-2', // Mismatch
        savedAt: '2026-12-14T10:00:00.000Z',
      }));

      const ctx = await draftStorage.getRecoveryContext();
      expect(ctx).toBeNull();
    });

    it('rejects records with invalid conversationId format on chat routes', async () => {
      memoryFallback.set('meetnow_recovery_context', JSON.stringify({
        userId: 'user-123',
        route: '/chat/invalid@id',
        savedAt: '2026-12-14T10:00:00.000Z',
      }));

      const ctx = await draftStorage.getRecoveryContext();
      expect(ctx).toBeNull();
    });

    it('marks session recovery pending and clears flag', async () => {
      await draftStorage.saveRecoveryContext({
        userId: 'user-123',
        route: '/chat/match-1',
        conversationId: 'match-1',
        draftText: 'Test draft',
        pendingRecovery: false,
      });

      let ctx = await draftStorage.getRecoveryContext();
      expect(ctx?.pendingRecovery).toBe(false);

      await draftStorage.markSessionRecoveryPending();
      ctx = await draftStorage.getRecoveryContext();
      expect(ctx?.pendingRecovery).toBe(true);

      await draftStorage.clearPendingRecoveryFlag();
      ctx = await draftStorage.getRecoveryContext();
      expect(ctx?.pendingRecovery).toBe(false);
      expect(ctx?.draftText).toBe('Test draft'); // Draft text preserved
    });

    it('clears recovery context completely', async () => {
      await draftStorage.saveRecoveryContext({
        userId: 'user-123',
        route: '/chat/match-1',
        conversationId: 'match-1',
        draftText: 'Test draft',
        pendingRecovery: true,
      });

      await draftStorage.clearRecoveryContext();
      expect(await draftStorage.getRecoveryContext()).toBeNull();
    });
  });
});