export type JobExecutionStatus =
  | 'idle'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'timed_out';

export interface JobHealthRecord {
  name: string;
  status: JobExecutionStatus;
  isRunning: boolean;
  lastStartedAt: string | null;
  lastCompletedAt: string | null;
  lastSuccessAt: string | null;
  lastDurationMs: number | null;
  consecutiveFailures: number;
  totalRuns: number;
  totalFailures: number;
  totalTimeouts: number;
  lastError: string | null;
  expectedIntervalMs: number;
  overdueAfterMs: number;
}

export interface JobHealthSnapshot extends JobHealthRecord {
  isOverdue: boolean;
  overdueByMs: number;
}

interface InternalJobState {
  name: string;
  status: JobExecutionStatus;
  isRunning: boolean;
  registeredAtMs: number;
  lastStartedMs: number | null;
  lastCompletedMs: number | null;
  lastSuccessMs: number | null;
  lastDurationMs: number | null;
  consecutiveFailures: number;
  totalRuns: number;
  totalFailures: number;
  totalTimeouts: number;
  lastError: string | null;
  expectedIntervalMs: number;
  overdueAfterMs: number;
}

const DEFAULT_INTERVAL_MS = 60_000;

class JobHealthRegistry {
  private jobs = new Map<string, InternalJobState>();

  private getOrCreate(
    name: string,
    expectedIntervalMs?: number,
    overdueAfterMs?: number
  ): InternalJobState {
    const resolvedInterval = expectedIntervalMs ?? DEFAULT_INTERVAL_MS;
    const resolvedOverdue = overdueAfterMs ?? resolvedInterval * 2;
    let state = this.jobs.get(name);
    if (!state) {
      state = {
        name,
        status: 'idle',
        isRunning: false,
        registeredAtMs: Date.now(),
        lastStartedMs: null,
        lastCompletedMs: null,
        lastSuccessMs: null,
        lastDurationMs: null,
        consecutiveFailures: 0,
        totalRuns: 0,
        totalFailures: 0,
        totalTimeouts: 0,
        lastError: null,
        expectedIntervalMs: resolvedInterval,
        overdueAfterMs: resolvedOverdue,
      };
      this.jobs.set(name, state);
    } else if (expectedIntervalMs !== undefined) {
      state.expectedIntervalMs = resolvedInterval;
      state.overdueAfterMs = resolvedOverdue;
    }
    return state;
  }

  register(
    name: string,
    expectedIntervalMs = DEFAULT_INTERVAL_MS,
    overdueAfterMs = expectedIntervalMs * 2
  ): void {
    this.getOrCreate(name, expectedIntervalMs, overdueAfterMs);
  }

  recordStart(
    name: string,
    startedAtMs = Date.now(),
    expectedIntervalMs = DEFAULT_INTERVAL_MS
  ): void {
    const state = this.getOrCreate(name, expectedIntervalMs);
    state.status = 'running';
    state.isRunning = true;
    state.lastStartedMs = startedAtMs;
    state.totalRuns += 1;
  }

  recordSuccess(name: string, durationMs: number, completedAtMs = Date.now()): void {
    const state = this.getOrCreate(name);
    state.status = 'succeeded';
    state.isRunning = false;
    state.lastCompletedMs = completedAtMs;
    state.lastSuccessMs = completedAtMs;
    state.lastDurationMs = durationMs;
    state.consecutiveFailures = 0;
    state.lastError = null;
  }

  recordFailure(
    name: string,
    error: unknown,
    durationMs: number,
    timedOut = false,
    completedAtMs = Date.now()
  ): void {
    const state = this.getOrCreate(name);
    state.status = timedOut ? 'timed_out' : 'failed';
    state.isRunning = false;
    state.lastCompletedMs = completedAtMs;
    state.lastDurationMs = durationMs;
    state.consecutiveFailures += 1;
    state.totalFailures += 1;
    if (timedOut) {
      state.totalTimeouts += 1;
    }
    state.lastError = error instanceof Error ? error.message : String(error);
  }

  getSnapshot(name: string, nowMs = Date.now()): JobHealthSnapshot | null {
    const state = this.jobs.get(name);
    if (!state) return null;
    const referenceMs = state.lastSuccessMs ?? state.lastStartedMs ?? state.registeredAtMs;
    const elapsedSinceRef = nowMs - referenceMs;
    const isOverdue = elapsedSinceRef > state.overdueAfterMs;
    return {
      name: state.name,
      status: state.status,
      isRunning: state.isRunning,
      lastStartedAt:
        state.lastStartedMs !== null ? new Date(state.lastStartedMs).toISOString() : null,
      lastCompletedAt:
        state.lastCompletedMs !== null ? new Date(state.lastCompletedMs).toISOString() : null,
      lastSuccessAt:
        state.lastSuccessMs !== null ? new Date(state.lastSuccessMs).toISOString() : null,
      lastDurationMs: state.lastDurationMs,
      consecutiveFailures: state.consecutiveFailures,
      totalRuns: state.totalRuns,
      totalFailures: state.totalFailures,
      totalTimeouts: state.totalTimeouts,
      lastError: state.lastError,
      expectedIntervalMs: state.expectedIntervalMs,
      overdueAfterMs: state.overdueAfterMs,
      isOverdue,
      overdueByMs: isOverdue ? elapsedSinceRef - state.overdueAfterMs : 0,
    };
  }

  getAllSnapshots(nowMs = Date.now()): JobHealthSnapshot[] {
    return Array.from(this.jobs.keys())
      .map((name) => this.getSnapshot(name, nowMs))
      .filter((s): s is JobHealthSnapshot => s !== null);
  }

  getSummary(nowMs = Date.now()): {
    healthy: boolean;
    overdueJobs: string[];
    failingJobs: string[];
    jobs: JobHealthSnapshot[];
  } {
    const jobs = this.getAllSnapshots(nowMs);
    const overdueJobs = jobs.filter((j) => j.isOverdue).map((j) => j.name);
    const failingJobs = jobs
      .filter((j) => j.consecutiveFailures >= 3)
      .map((j) => j.name);
    return {
      healthy: overdueJobs.length === 0 && failingJobs.length === 0,
      overdueJobs,
      failingJobs,
      jobs,
    };
  }

  resetForTests(): void {
    this.jobs.clear();
  }
}

export const jobHealthRegistry = new JobHealthRegistry();
