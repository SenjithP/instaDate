import type { TrustedContact } from './datingApi';
import {
  readLocalJsonStrict,
  readUserLocalJson,
  removeUserLocalItem,
  writeUserLocalJson,
} from '../utils/localCache';

const CONFIRMED_CONTACTS_KEY = 'confirmed_trusted_contacts';
const CONFIRMED_CACHE_UNSAFE_KEY = 'confirmed_trusted_contacts_unsafe';

export interface CachedConfirmedContact {
  id: string;
  name: string;
  phone: string;
  relation?: string;
}

const memoryConfirmedByUser = new Map<string, CachedConfirmedContact[]>();
const invalidatedStorageUsers = new Set<string>();
const sessionVerifiedUsers = new Set<string>();

export function resetConfirmedContactsMemoryForTests(): void {
  memoryConfirmedByUser.clear();
  invalidatedStorageUsers.clear();
  sessionVerifiedUsers.clear();
}

export async function syncConfirmedContactsCache(
  userId: string | undefined | null,
  contacts: TrustedContact[]
): Promise<{ contacts: CachedConfirmedContact[]; persisted: boolean }> {
  const confirmed: CachedConfirmedContact[] = contacts
    .filter((c) => c.consentConfirmed === true)
    .map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      ...(c.relation ? { relation: c.relation } : {}),
    }));
  if (!userId) {
    return { contacts: confirmed, persisted: false };
  }
  memoryConfirmedByUser.set(userId, confirmed);
  const wrote = await writeUserLocalJson(userId, CONFIRMED_CONTACTS_KEY, { contacts: confirmed });
  if (!wrote) {
    invalidatedStorageUsers.add(userId);
    sessionVerifiedUsers.delete(userId);
    await removeUserLocalItem(userId, CONFIRMED_CONTACTS_KEY).catch(() => {});
    await writeUserLocalJson(userId, CONFIRMED_CACHE_UNSAFE_KEY, { unsafe: true }).catch(() => {});
    return { contacts: confirmed, persisted: false };
  }
  invalidatedStorageUsers.delete(userId);
  sessionVerifiedUsers.add(userId);
  await removeUserLocalItem(userId, CONFIRMED_CACHE_UNSAFE_KEY).catch(() => {});
  return { contacts: confirmed, persisted: true };
}

export async function readConfirmedContactsCache(
  userId: string | undefined | null
): Promise<CachedConfirmedContact[]> {
  if (!userId) return [];
  if (invalidatedStorageUsers.has(userId) || memoryConfirmedByUser.has(userId)) {
    return memoryConfirmedByUser.get(userId) ?? [];
  }
  if (!sessionVerifiedUsers.has(userId)) {
    return [];
  }
  const unsafeMarker = await readUserLocalJson<{ unsafe?: boolean }>(
    userId,
    CONFIRMED_CACHE_UNSAFE_KEY
  );
  if (unsafeMarker?.unsafe) {
    invalidatedStorageUsers.add(userId);
    return [];
  }
  const key = `meetnow_u_${userId.replace(/[^a-zA-Z0-9_-]/g, '_')}_${CONFIRMED_CONTACTS_KEY}`;
  const strict = await readLocalJsonStrict<{ contacts?: CachedConfirmedContact[] }>(key);
  if (!strict.ok) {
    return [];
  }
  const list = Array.isArray(strict.value?.contacts) ? strict.value.contacts : [];
  memoryConfirmedByUser.set(userId, list);
  return list;
}

export async function clearConfirmedContactsCache(
  userId: string | undefined | null
): Promise<void> {
  if (!userId) return;
  memoryConfirmedByUser.delete(userId);
  invalidatedStorageUsers.add(userId);
  sessionVerifiedUsers.delete(userId);
  const removed = await removeUserLocalItem(userId, CONFIRMED_CONTACTS_KEY).catch(() => false);
  if (!removed) {
    await writeUserLocalJson(userId, CONFIRMED_CACHE_UNSAFE_KEY, { unsafe: true }).catch(() => {});
  }
}
