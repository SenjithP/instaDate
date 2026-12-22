export class ProviderTimeoutError extends Error {
  constructor(providerName: string, timeoutMs: number) {
    super(`${providerName} request timed out after ${timeoutMs}ms`);
    this.name = 'ProviderTimeoutError';
  }
}

export async function fetchWithDeadline<T>(
  providerName: string,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  consumeBody: (res: Response) => Promise<T>
): Promise<{ response: Response; body: T }> {
  const controller = new AbortController();
  let timedOut = false;
  const externalSignal = init.signal;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  timer.unref?.();

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    const body = await consumeBody(response);
    return { response, body };
  } catch (err) {
    if (timedOut) {
      throw new ProviderTimeoutError(providerName, timeoutMs);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
