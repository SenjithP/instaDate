import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';
import { ServiceUnavailableError } from './errors.js';

interface RequestDeadlineContext {
  signal: AbortSignal;
  deadlineAtMs: number;
  isTimedOut: () => boolean;
}

const deadlineStorage = new AsyncLocalStorage<RequestDeadlineContext>();

export function getRequestAbortSignal(): AbortSignal | undefined {
  return deadlineStorage.getStore()?.signal;
}

export function isRequestTimedOut(): boolean {
  return deadlineStorage.getStore()?.isTimedOut() ?? false;
}

export function throwIfRequestAborted(): void {
  const store = deadlineStorage.getStore();
  if (!store) return;
  if (store.isTimedOut()) {
    throw new ServiceUnavailableError('Request timed out', 'REQUEST_TIMEOUT');
  }
  if (store.signal.aborted) {
    throw new ServiceUnavailableError('Request cancelled', 'REQUEST_CANCELLED');
  }
}

export function createRequestDeadlineMiddleware(timeoutMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      if (!res.headersSent) {
        next(new ServiceUnavailableError('Request timed out', 'REQUEST_TIMEOUT'));
      }
    }, timeoutMs);
    timer.unref?.();

    const cleanup = () => {
      clearTimeout(timer);
      if (!res.writableEnded && !controller.signal.aborted) {
        controller.abort();
      }
    };

    res.on('finish', () => clearTimeout(timer));
    res.on('close', cleanup);

    deadlineStorage.run(
      {
        signal: controller.signal,
        deadlineAtMs: Date.now() + timeoutMs,
        isTimedOut: () => timedOut,
      },
      next
    );
  };
}
