import { useCallback, useRef, useState } from 'react';

export interface SafeSubmissionResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

/**
 * Prevents duplicate concurrent submissions (e.g. rapid multi-tap) and
 * always releases the lock on completion or failure so retries remain possible.
 */
export function useSafeSubmission<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>
) {
  const inFlightRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = useCallback(
    async (...args: TArgs): Promise<SafeSubmissionResult<TResult> | null> => {
      if (inFlightRef.current) {
        return null;
      }
      inFlightRef.current = true;
      setIsSubmitting(true);
      try {
        const data = await fn(...args);
        return { ok: true, data };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to complete request. Please try again.',
        };
      } finally {
        inFlightRef.current = false;
        setIsSubmitting(false);
      }
    },
    [fn]
  );

  return { submit, isSubmitting };
}

/**
 * Per-key submission lock so unrelated actions (e.g. different settings toggles)
 * can proceed independently while duplicate taps or retries on the same operation key
 * share a single lock.
 */
export function useKeyedSafeSubmission<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>
) {
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  const [pendingKeys, setPendingKeys] = useState<string[]>([]);

  const isKeySubmitting = useCallback(
    (key: string) => pendingKeys.includes(key),
    [pendingKeys]
  );

  const submitForKey = useCallback(
    async (
      key: string,
      ...args: TArgs
    ): Promise<SafeSubmissionResult<TResult> | null> => {
      if (inFlightKeysRef.current.has(key)) {
        return null;
      }
      inFlightKeysRef.current.add(key);
      setPendingKeys(Array.from(inFlightKeysRef.current));
      try {
        const data = await fn(...args);
        return { ok: true, data };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to complete request. Please try again.',
        };
      } finally {
        inFlightKeysRef.current.delete(key);
        setPendingKeys(Array.from(inFlightKeysRef.current));
      }
    },
    [fn]
  );

  return {
    submitForKey,
    isKeySubmitting,
    isAnySubmitting: pendingKeys.length > 0,
  };
}
