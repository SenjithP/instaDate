import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const DRAFT_KEY_PREFIX = 'meetnow_draft_';
const DRAFT_META_KEY = 'meetnow_draft_meta';

export const memoryFallback = new Map<string, string>();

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

export interface DraftMeta {
  userId: string;
  updatedAt: string;
  keys: string[];
}

export interface DraftData {
  dateVibes?: Record<string, unknown>;
  letsChat?: Record<string, unknown>;
  aboutMe?: Record<string, unknown>;
  profileSetup?: Record<string, unknown>;
  mediaPrompts?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface RecoveryContext {
  userId: string;
  route: string;
  conversationId?: string;
  draftText?: string;
  /** True ONLY when a terminal session expiry occurred and post-reauth recovery is pending. */
  pendingRecovery?: boolean;
  savedAt: string;
}

const RECOVERY_CONTEXT_KEY = 'meetnow_recovery_context';

const ALLOWED_RECOVERY_ROUTE_PREFIXES = ['/chat/', '/profile-setup', '/media-prompts', '/home', '/(tabs)/'];
const MONGO_OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const LEGACY_CONVERSATION_ID_REGEX = /^(match|room|conv|chat)[_-][A-Za-z0-9_-]{1,64}$/;

export function isValidMongoObjectId(id: unknown): id is string {
  return typeof id === 'string' && MONGO_OBJECT_ID_REGEX.test(id);
}

export function isValidUuid(id: unknown): id is string {
  return typeof id === 'string' && UUID_REGEX.test(id);
}

export function isValidProductionConversationId(id: unknown): id is string {
  return isValidMongoObjectId(id) || isValidUuid(id);
}

export function isValidLegacyConversationId(id: unknown): id is string {
  return typeof id === 'string' && LEGACY_CONVERSATION_ID_REGEX.test(id);
}

export function isSupportedConversationId(
  id: unknown,
  options: { allowLegacy?: boolean } = { allowLegacy: true }
): id is string {
  if (isValidProductionConversationId(id)) return true;
  if (options.allowLegacy && isValidLegacyConversationId(id)) return true;
  return false;
}

export function isValidConversationId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  const trimmed = id.trim();
  if (!trimmed || trimmed.length > 128) return false;
  return /^[A-Za-z0-9_-]+$/.test(trimmed);
}

export function isAllowedRecoveryRoute(route: string): boolean {
  if (!route || typeof route !== 'string' || !route.startsWith('/')) return false;
  if (route.includes('..') || route.includes('reset-password') || route.includes('session-expiry')) {
    return false;
  }
  const pathOnly = route.split('?')[0]?.split('#')[0] ?? '';
  if (pathOnly.startsWith('/chat/')) {
    const rest = pathOnly.slice('/chat/'.length);
    if (!rest || rest.includes('/')) return false;
    return isSupportedConversationId(rest, { allowLegacy: true });
  }
  return ALLOWED_RECOVERY_ROUTE_PREFIXES.some((prefix) => {
    if (prefix === '/chat/') return false;
    if (prefix.endsWith('/')) {
      return pathOnly.startsWith(prefix);
    }
    return pathOnly === prefix || pathOnly.startsWith(`${prefix}/`);
  });
}

export function isConsistentRecoveryRecord(parsed: unknown): parsed is RecoveryContext {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  const record = parsed as Record<string, unknown>;

  if (typeof record.userId !== 'string' || !record.userId.trim()) return false;
  if (typeof record.route !== 'string' || !isAllowedRecoveryRoute(record.route)) return false;

  // Strict validation: savedAt must be a valid ISO 8601 date string
  if (typeof record.savedAt !== 'string' || !isValidIsoDate(record.savedAt)) return false;

  // Strict validation: pendingRecovery must be a boolean if present
  if (record.pendingRecovery !== undefined && typeof record.pendingRecovery !== 'boolean') return false;

  // Strict validation: draftText must be a string if present
  if (record.draftText !== undefined && typeof record.draftText !== 'string') return false;

  const pathOnly = record.route.split('?')[0]?.split('#')[0] ?? '';
  if (pathOnly.startsWith('/chat/')) {
    const routeMatchId = pathOnly.slice('/chat/'.length);
    if (!isSupportedConversationId(routeMatchId, { allowLegacy: true })) return false;
    if (
      typeof record.conversationId !== 'string' ||
      !isSupportedConversationId(record.conversationId, { allowLegacy: true })
    ) {
      return false;
    }
    if (record.conversationId !== routeMatchId) {
      return false;
    }
  } else if (
    record.conversationId !== undefined &&
    !isSupportedConversationId(record.conversationId, { allowLegacy: true })
  ) {
    return false;
  }
  return true;
}

export function isValidIsoDate(dateString: string): boolean {
  const date = new Date(dateString);
  return !isNaN(date.getTime()) && date.toISOString() === dateString;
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

async function setRecoveryItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    // Avoid persisting sensitive unsent chat drafts in plaintext localStorage across sessions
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

async function getRecoveryItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    const ss = getWebSessionStorage();
    if (ss) return ss.getItem(key);
    return memoryFallback.get(key) ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function deleteRecoveryItem(key: string): Promise<void> {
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

export const draftStorage = {
  async saveRecoveryContext(ctx: Omit<RecoveryContext, 'savedAt'>): Promise<void> {
    if (!ctx.userId || !ctx.userId.trim() || !isAllowedRecoveryRoute(ctx.route)) return;
    const payload: RecoveryContext = {
      userId: ctx.userId,
      route: ctx.route,
      ...(ctx.conversationId ? { conversationId: ctx.conversationId } : {}),
      ...(ctx.draftText !== undefined ? { draftText: ctx.draftText } : {}),
      pendingRecovery: Boolean(ctx.pendingRecovery),
      savedAt: new Date().toISOString(),
    };
    if (!isConsistentRecoveryRecord(payload)) return;
    await setRecoveryItem(RECOVERY_CONTEXT_KEY, JSON.stringify(payload));
  },

  /**
   * Marks any existing saved recovery context as actively pending post-reauthentication
   * recovery. Called ONLY on terminal session expiry (never on ordinary draft typing).
   */
  async markSessionRecoveryPending(): Promise<void> {
    const existing = await this.getRecoveryContext();
    if (!existing) return;
    await setRecoveryItem(
      RECOVERY_CONTEXT_KEY,
      JSON.stringify({ ...existing, pendingRecovery: true })
    );
  },

  async clearPendingRecoveryFlag(): Promise<void> {
    const existing = await this.getRecoveryContext();
    if (!existing || !existing.pendingRecovery) return;
    await setRecoveryItem(
      RECOVERY_CONTEXT_KEY,
      JSON.stringify({ ...existing, pendingRecovery: false })
    );
  },

  /**
   * Explicitly acknowledges that a pending chat recovery has been successfully
   * hydrated into the destination screen. Only clears `pendingRecovery` if the
   * stored record still matches the exact recovery identity, preventing an older
   * recovery operation from clearing a newer draft or another account's record.
   */
  async acknowledgeRecoveryCompletion(expected: {
    userId: string;
    route: string;
    savedAt: string;
    conversationId?: string;
    draftText?: string;
  }): Promise<boolean> {
    const existing = await this.getRecoveryContext();
    if (!existing) return false;
    if (existing.userId !== expected.userId) return false;
    if (existing.route !== expected.route) return false;
    if (existing.savedAt !== expected.savedAt) return false;
    if (expected.conversationId !== undefined && existing.conversationId !== expected.conversationId) {
      return false;
    }
    if (expected.draftText !== undefined && existing.draftText !== expected.draftText) {
      return false;
    }
    if (!existing.pendingRecovery) return true;
    await setRecoveryItem(
      RECOVERY_CONTEXT_KEY,
      JSON.stringify({ ...existing, pendingRecovery: false })
    );
    return true;
  },

  async getRecoveryContext(): Promise<RecoveryContext | null> {
    const raw = await getRecoveryItem(RECOVERY_CONTEXT_KEY);
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isConsistentRecoveryRecord(parsed)) return null;
      return parsed;
    } catch {
      return null;
    }
  },

  async clearRecoveryContext(): Promise<void> {
    await deleteRecoveryItem(RECOVERY_CONTEXT_KEY);
  },

  /**
   * Save draft data for a specific user and draft type
   */
  async saveDraft<T>(
    userId: string,
    draftType: string,
    data: T
  ): Promise<void> {
    const key = `${DRAFT_KEY_PREFIX}${userId}_${draftType}`;
    await setItem(key, JSON.stringify(data));

    // Update metadata
    const meta = await this.getMeta();
    if (!meta) {
      await this.setMeta({
        userId,
        updatedAt: new Date().toISOString(),
        keys: [draftType],
      });
    } else if (meta.userId === userId) {
      if (!meta.keys.includes(draftType)) {
        meta.keys.push(draftType);
      }
      meta.updatedAt = new Date().toISOString();
      await this.setMeta(meta);
    }
  },

  /**
   * Get draft data for a specific user and draft type
   */
  async getDraft<T>(
    userId: string,
    draftType: string
  ): Promise<T | null> {
    const key = `${DRAFT_KEY_PREFIX}${userId}_${draftType}`;
    const raw = await getItem(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },

  /**
   * Get all draft data for a user
   */
  async getAllDrafts(userId: string): Promise<DraftData> {
    const meta = await this.getMeta();
    if (!meta || meta.userId !== userId) return {};

    const drafts: DraftData = {};
    for (const key of meta.keys) {
      const data = await this.getDraft<Record<string, unknown>>(userId, key);
      if (data) {
        drafts[key] = data;
      }
    }
    return drafts;
  },

  /**
   * Get draft metadata
   */
  async getMeta(): Promise<DraftMeta | null> {
    const raw = await getItem(DRAFT_META_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as DraftMeta;
    } catch {
      return null;
    }
  },

  /**
   * Set draft metadata
   */
  async setMeta(meta: DraftMeta): Promise<void> {
    await setItem(DRAFT_META_KEY, JSON.stringify(meta));
  },

  /**
   * Clear all drafts for a user (on successful completion or logout)
   */
  async clearDrafts(userId: string): Promise<void> {
    const meta = await this.getMeta();
    if (!meta || meta.userId !== userId) return;

    for (const key of meta.keys) {
      await deleteItem(`${DRAFT_KEY_PREFIX}${userId}_${key}`);
    }
    await deleteItem(DRAFT_META_KEY);
  },

  /**
   * Clear a specific draft type
   */
  async clearDraft(userId: string, draftType: string): Promise<void> {
    await deleteItem(`${DRAFT_KEY_PREFIX}${userId}_${draftType}`);
    const meta = await this.getMeta();
    if (meta && meta.userId === userId) {
      meta.keys = meta.keys.filter((k) => k !== draftType);
      if (meta.keys.length === 0) {
        await deleteItem(DRAFT_META_KEY);
      } else {
        meta.updatedAt = new Date().toISOString();
        await this.setMeta(meta);
      }
    }
  },

  /**
   * Check if user has any drafts
   */
  async hasDrafts(userId: string): Promise<boolean> {
    const meta = await this.getMeta();
    return Boolean(meta && meta.userId === userId && meta.keys.length > 0);
  },

  // Simple key-value cache for conversations (Phase 9B offline support)
  setItem(key: string, value: string): Promise<void> {
    return setItem(key, value);
  },

  getItem(key: string): Promise<string | null> {
    return getItem(key);
  },
};