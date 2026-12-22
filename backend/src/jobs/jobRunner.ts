import { randomUUID } from 'node:crypto';
import { logger, summarizeErrorForLog } from '../config/logger.js';
import { jobHealthRegistry } from './jobHealth.js';

export interface IndependentJobDefinition<T = unknown> {
  name: string;
  timeoutMs?: number;
  maxAttempts?: number;
  expectedIntervalMs?: number;
  work: (ctx: { signal: AbortSignal; requestId: string; now: Date }) => Promise<T>;
}

export class JobTimeoutError extends Error {
  constructor(jobName: string, timeoutMs: number) {
    super(`Background job "${jobName}" timed out after ${timeoutMs}ms`);
    this.name = 'JobTimeoutError';
  }
}

async function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    throw new Error('Job aborted');
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    timer.unref?.();
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Job aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function runWithDeadline<T>(
  jobName: string,
  timeoutMs: number,
  controller: AbortController,
  fn: () => Promise<T>
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new JobTimeoutError(jobName, timeoutMs));
        }, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export class IndependentJobRunner {
  private readonly inFlightJobs = new Map<string, string>();

  isJobRunning(name: string): boolean {
    return this.inFlightJobs.has(name);
  }

  async runJob<T>(
    job: IndependentJobDefinition<T>,
    now = new Date(),
    requestId = randomUUID()
  ): Promise<{ status: 'fulfilled'; value: T } | { status: 'skipped' } | { status: 'rejected'; reason: unknown }> {
    if (this.inFlightJobs.has(job.name)) {
      logger.warn({ requestId, job: job.name }, 'Skipping background job; previous run still in flight');
      return { status: 'skipped' };
    }

    const runId = randomUUID();
    const timeoutMs = job.timeoutMs ?? 45_000;
    const maxAttempts = Math.max(1, job.maxAttempts ?? 3);
    const startedMs = Date.now();
    const controller = new AbortController();

    this.inFlightJobs.set(job.name, runId);
    jobHealthRegistry.recordStart(job.name, startedMs, job.expectedIntervalMs ?? 60_000);

    try {
      const workPromise = (async () => {
        for (let attempt = 1; ; attempt++) {
          if (controller.signal.aborted) {
            throw new JobTimeoutError(job.name, timeoutMs);
          }
          try {
            const value = await job.work({
              signal: controller.signal,
              requestId,
              now,
            });
            logger.debug(
              { requestId, job: job.name, attempt, elapsedMs: Date.now() - startedMs },
              'Sweep completed'
            );
            return value;
          } catch (error) {
            if (controller.signal.aborted) {
              throw error;
            }
            const context = {
              requestId,
              job: job.name,
              attempt,
              ...summarizeErrorForLog(error),
            };
            if (attempt >= maxAttempts) {
              logger.error(context, 'Sweep failed; next scheduled run will retry');
              throw error;
            }
            logger.warn(context, 'Retrying background sweep');
            await sleepWithAbort(100 * 2 ** (attempt - 1), controller.signal);
          }
        }
      })();

      // Retain the execution lock until the underlying work actually settles (even after timeout)
      const releaseLock = () => {
        if (this.inFlightJobs.get(job.name) === runId) {
          this.inFlightJobs.delete(job.name);
        }
      };
      void workPromise.then(releaseLock, releaseLock);

      const result = await runWithDeadline(job.name, timeoutMs, controller, () => workPromise);

      jobHealthRegistry.recordSuccess(job.name, Date.now() - startedMs);
      return { status: 'fulfilled', value: result };
    } catch (error) {
      const timedOut = error instanceof JobTimeoutError;
      jobHealthRegistry.recordFailure(
        job.name,
        error,
        Date.now() - startedMs,
        timedOut
      );
      logger.error(
        {
          requestId,
          job: job.name,
          timedOut,
          elapsedMs: Date.now() - startedMs,
          ...summarizeErrorForLog(error),
        },
        timedOut ? 'Background job exceeded deadline' : 'Background job execution failed'
      );
      return { status: 'rejected', reason: error };
    }
  }

  async runBatch(
    jobs: readonly IndependentJobDefinition[],
    now = new Date(),
    requestId = randomUUID()
  ): Promise<Record<string, unknown>> {
    const entries = await Promise.all(
      jobs.map(async (job) => {
        const outcome = await this.runJob(job, now, requestId);
        return [job.name, outcome] as const;
      })
    );
    return Object.fromEntries(entries);
  }

  resetForTests(): void {
    this.inFlightJobs.clear();
  }
}

export const defaultJobRunner = new IndependentJobRunner();
