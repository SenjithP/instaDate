import { AppState, type AppStateStatus } from 'react-native';
import { flushAllPendingCompassStops, hasPendingCompassStop } from './compassRevocation';
import { flushPendingSosCancels } from './sosRevocation';

let activeTimer: ReturnType<typeof setTimeout> | null = null;
let activeUserId: string | null = null;
let attemptCount = 0;
let inFlight = false;

const BACKOFF_STEPS_MS = [15_000, 30_000, 60_000, 120_000];

function clearScheduledRetry(): void {
  if (activeTimer !== null) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }
}

export async function runRevocationRecoveryPass(userId: string): Promise<void> {
  if (!userId || inFlight) return;
  inFlight = true;
  try {
    await Promise.allSettled([
      flushAllPendingCompassStops(userId),
      flushPendingSosCancels(userId),
    ]);
  } finally {
    inFlight = false;
  }
}

export function startRevocationRetryScheduler(userId: string | undefined | null): () => void {
  clearScheduledRetry();
  attemptCount = 0;
  activeUserId = userId ?? null;
  if (!userId) {
    return () => undefined;
  }

  let disposed = false;

  const scheduleNext = () => {
    clearScheduledRetry();
    if (disposed || activeUserId !== userId) return;
    const delayMs =
      BACKOFF_STEPS_MS[Math.min(attemptCount, BACKOFF_STEPS_MS.length - 1)] ?? 120_000;
    attemptCount += 1;
    activeTimer = setTimeout(() => {
      if (disposed || activeUserId !== userId) return;
      void runRevocationRecoveryPass(userId).then(() => {
        if (!disposed && activeUserId === userId) {
          scheduleNext();
        }
      });
    }, delayMs);
    (activeTimer as { unref?: () => void }).unref?.();
  };

  void runRevocationRecoveryPass(userId).then(() => {
    if (!disposed && activeUserId === userId) {
      scheduleNext();
    }
  });

  const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
    if (nextState === 'active' && !disposed && activeUserId === userId) {
      attemptCount = 0;
      void runRevocationRecoveryPass(userId);
    }
  });

  return () => {
    disposed = true;
    if (activeUserId === userId) {
      activeUserId = null;
    }
    clearScheduledRetry();
    sub.remove();
  };
}

export { hasPendingCompassStop };
