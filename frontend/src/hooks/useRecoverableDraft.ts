import { useCallback, useEffect, useRef, useState } from 'react';
import {
  readLocalJson,
  readUserLocalJson,
  removeLocalItem,
  removeUserLocalItem,
  writeLocalJson,
  writeUserLocalJson,
} from '../utils/localCache';

const SENSITIVE_FIELD_RE = /(password|passcode|otp|pin|token|secret|cvv|ssn)/i;

/**
 * Recursively strips sensitive fields (passwords, OTPs, PINs, tokens, secrets)
 * across nested objects and arrays before persisting any draft to device storage.
 */
export function sanitizeDraftForPersistence<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeDraftForPersistence(item)) as unknown as T;
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  const clone: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_FIELD_RE.test(k)) {
      continue;
    }
    clone[k] = sanitizeDraftForPersistence(v);
  }
  return clone as T;
}

export interface RecoverableDraftOptions {
  userId?: string | null;
}

export function useRecoverableDraft<T>(
  draftKey: string | null,
  initialValue: T | (() => T),
  options?: RecoverableDraftOptions
) {
  const userId = options?.userId ?? null;
  const [draft, setDraftState] = useState<T>(initialValue);
  const [hydrated, setHydrated] = useState(!draftKey);
  const [draftSaveError, setDraftSaveError] = useState<string | null>(null);
  const initialRef = useRef(initialValue);
  const prevBindingRef = useRef<string>(`${userId ?? ''}::${draftKey ?? ''}`);
  const dirtySinceBindRef = useRef(false);

  useEffect(() => {
    initialRef.current = initialValue;
  }, [initialValue]);

  useEffect(() => {
    let active = true;
    const binding = `${userId ?? ''}::${draftKey ?? ''}`;
    const keyChanged = prevBindingRef.current !== binding;
    prevBindingRef.current = binding;
    if (keyChanged) {
      dirtySinceBindRef.current = false;
    }

    const resolveInitial = () =>
      typeof initialRef.current === 'function'
        ? (initialRef.current as () => T)()
        : initialRef.current;

    if (!draftKey) {
      if (keyChanged) {
        const t = setTimeout(() => {
          if (active) {
            if (!dirtySinceBindRef.current) {
              setDraftState(resolveInitial());
            }
            setDraftSaveError(null);
            setHydrated(true);
          }
        }, 0);
        return () => {
          active = false;
          clearTimeout(t);
        };
      }
      return;
    }

    const loadStored = async (): Promise<T | null> => {
      if (!userId) {
        return readLocalJson<T>(draftKey);
      }
      const scoped = await readUserLocalJson<T>(userId, draftKey);
      if (scoped !== null) {
        return scoped;
      }
      // Permanently fail-closed for unverified legacy unscoped keys:
      // never restore or migrate unindexed legacy drafts that may have survived a storage-failed logout.
      await removeLocalItem(draftKey);
      return null;
    };

    if (keyChanged) {
      const t = setTimeout(() => {
        if (!active) return;
        if (!dirtySinceBindRef.current) {
          setDraftState(resolveInitial());
        }
        setDraftSaveError(null);
        setHydrated(false);
        void loadStored()
          .then((saved) => {
            if (active && saved !== null && !dirtySinceBindRef.current) {
              setDraftState(saved);
            }
          })
          .finally(() => {
            if (active) setHydrated(true);
          });
      }, 0);
      return () => {
        active = false;
        clearTimeout(t);
      };
    }

    void loadStored()
      .then((saved) => {
        if (active && saved !== null && !dirtySinceBindRef.current) {
          setDraftState(saved);
        }
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [draftKey, userId]);

  const setDraft = useCallback(
    (updater: T | ((prev: T) => T)) => {
      dirtySinceBindRef.current = true;
      setDraftState((prev) => {
        const next =
          typeof updater === 'function'
            ? (updater as (p: T) => T)(prev)
            : updater;
        if (draftKey) {
          const sanitized = sanitizeDraftForPersistence(next);
          const writePromise = userId
            ? writeUserLocalJson(userId, draftKey, sanitized)
            : writeLocalJson(draftKey, sanitized);
          void writePromise.then((ok) => {
            setDraftSaveError(
              ok
                ? null
                : 'Unable to save draft to device storage; your input remains in memory.'
            );
          });
        }
        return next;
      });
    },
    [draftKey, userId]
  );

  const clearDraft = useCallback(async () => {
    dirtySinceBindRef.current = false;
    setDraftSaveError(null);
    if (draftKey) {
      if (userId) {
        await removeUserLocalItem(userId, draftKey);
      }
      await removeLocalItem(draftKey);
    }
  }, [draftKey, userId]);

  return { draft, setDraft, clearDraft, hydrated, draftSaveError };
}
