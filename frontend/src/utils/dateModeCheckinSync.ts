export type ParticipantCheckinStatus = 'PENDING' | 'ALL_GOOD' | 'NEED_HELP' | 'UNANSWERED';

export interface SyncMeetupSnapshot {
  id: string;
  status: string;
  venueName?: string | null;
  startedAt?: string | null;
  activatedAt?: string | null;
  nextCheckinAt?: string | null;
  users?: string[];
  checkinCycleNumber?: number;
  myCheckIn?: {
    status: ParticipantCheckinStatus;
    cycleNumber?: number;
    dueAt?: string;
    nextDueAt?: string;
    reminderSentAt?: string | null;
  } | null;
  participantCheckIns?: Record<
    string,
    {
      status: ParticipantCheckinStatus;
      cycleNumber?: number;
      dueAt?: string;
      nextDueAt?: string;
      reminderSentAt?: string | null;
    }
  >;
}

export interface CheckinDueSocketPayload {
  meetupId?: string;
  matchId?: string;
  cycleNumber?: number;
}

export interface CheckinReminderSocketPayload {
  meetupId?: string;
  matchId?: string;
  cycleNumber?: number;
  sosRecommended?: boolean;
  message?: string;
}

export interface CheckinSyncState {
  meetupId: string | null;
  meetupStatus: string | null;
  venueName: string | null;
  startedAt: string | null;
  nextCheckinAt: string | null;
  partnerUserId: string | null;
  activeCycleNumber: number | null;
  participantStatus: ParticipantCheckinStatus | null;
  checkinMessage: string | null;
  reminderBanner: string | null;
  pendingRetryStatus: 'ALL_GOOD' | null;
  lastCheckinError: string | null;
  activeSosId: string | null;
  sosInFlight: boolean;
}

export interface CheckinSyncDeps {
  getMeetup: (meetupId: string) => Promise<SyncMeetupSnapshot>;
  checkinMeetup: (
    meetupId: string,
    status: 'ALL_GOOD' | 'NEED_HELP',
    cycleNumber?: number
  ) => Promise<{ meetup?: SyncMeetupSnapshot; sosRecommended?: boolean }>;
  onSosRequested: () => Promise<{ sosEventId?: string | null } | void>;
  onStateChange?: (state: CheckinSyncState) => void;
}

function isStaleCycleError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  if (record.code === 'STALE_CHECKIN_CYCLE' || record.code === 'CHECKIN_CYCLE_REQUIRED') {
    return true;
  }
  const msg = typeof record.message === 'string' ? record.message : '';
  return (
    msg.includes('STALE_CHECKIN_CYCLE') ||
    msg.includes('CHECKIN_CYCLE_REQUIRED') ||
    msg.toLowerCase().includes('cycle is no longer active')
  );
}

/**
 * Coordinates authoritative check-in cycle synchronization and uninterrupted
 * NEED_HELP access for Date Mode without ever fabricating or replaying ALL_GOOD.
 */
export class DateModeCheckinSyncController {
  private meetupId: string | null = null;
  private currentUserId: string | null = null;
  private meetupStatus: string | null = null;
  private venueName: string | null = null;
  private startedAt: string | null = null;
  private nextCheckinAt: string | null = null;
  private partnerUserId: string | null = null;
  private activeCycleNumber: number | null = null;
  private participantStatus: ParticipantCheckinStatus | null = null;
  private checkinMessage: string | null = null;
  private reminderBanner: string | null = null;
  private pendingRetryStatus: 'ALL_GOOD' | null = null;
  private lastCheckinError: string | null = null;
  private activeSosId: string | null = null;
  private sosInFlight = false;
  private requestSeq = 0;
  private disposed = false;
  private readonly deps: CheckinSyncDeps;

  constructor(deps: CheckinSyncDeps) {
    this.deps = deps;
  }

  getState(): CheckinSyncState {
    return {
      meetupId: this.meetupId,
      meetupStatus: this.meetupStatus,
      venueName: this.venueName,
      startedAt: this.startedAt,
      nextCheckinAt: this.nextCheckinAt,
      partnerUserId: this.partnerUserId,
      activeCycleNumber: this.activeCycleNumber,
      participantStatus: this.participantStatus,
      checkinMessage: this.checkinMessage,
      reminderBanner: this.reminderBanner,
      pendingRetryStatus: this.pendingRetryStatus,
      lastCheckinError: this.lastCheckinError,
      activeSosId: this.activeSosId,
      sosInFlight: this.sosInFlight,
    };
  }

  private emitState(): void {
    this.deps.onStateChange?.(this.getState());
  }

  setSession(meetupId: string | null, currentUserId: string | null): void {
    if (this.meetupId === meetupId && this.currentUserId === currentUserId) {
      return;
    }
    this.requestSeq += 1;
    this.meetupId = meetupId;
    this.currentUserId = currentUserId;
    this.meetupStatus = null;
    this.venueName = null;
    this.startedAt = null;
    this.nextCheckinAt = null;
    this.partnerUserId = null;
    this.activeCycleNumber = null;
    this.participantStatus = null;
    this.checkinMessage = null;
    this.reminderBanner = null;
    this.pendingRetryStatus = null;
    this.lastCheckinError = null;
    this.activeSosId = null;
    this.sosInFlight = false;
    this.emitState();
  }

  setActiveSosId(sosId: string | null): void {
    this.activeSosId = sosId;
    this.emitState();
  }

  applyAuthoritativeMeetup(meetup: SyncMeetupSnapshot): boolean {
    if (this.disposed || !this.meetupId || meetup.id !== this.meetupId) {
      return false;
    }
    this.meetupStatus = meetup.status ?? this.meetupStatus;
    if (meetup.venueName !== undefined) {
      this.venueName = meetup.venueName ?? null;
    }
    const serverStart = meetup.startedAt ?? meetup.activatedAt ?? null;
    if (serverStart) {
      this.startedAt = serverStart;
    }
    if (meetup.nextCheckinAt !== undefined) {
      this.nextCheckinAt = meetup.nextCheckinAt ?? null;
    }
    if (Array.isArray(meetup.users) && this.currentUserId) {
      this.partnerUserId = meetup.users.find((u) => u !== this.currentUserId) ?? this.partnerUserId;
    }
    if (typeof meetup.checkinCycleNumber !== 'number' || !Number.isFinite(meetup.checkinCycleNumber)) {
      this.emitState();
      return false;
    }

    const nextCycle = meetup.checkinCycleNumber;
    const prevCycle = this.activeCycleNumber;
    if (prevCycle !== null && nextCycle < prevCycle) {
      // Never regress to an older cycle snapshot
      return false;
    }

    if (prevCycle !== null && nextCycle > prevCycle) {
      this.checkinMessage = null;
      this.reminderBanner = null;
      this.pendingRetryStatus = null;
      this.lastCheckinError = null;
    }

    this.activeCycleNumber = nextCycle;
    const userEntry =
      meetup.myCheckIn ??
      (this.currentUserId
        ? meetup.participantCheckIns?.[this.currentUserId]
        : undefined);
    const nextStatus = userEntry?.status ?? 'PENDING';
    if (nextStatus === 'PENDING' && userEntry?.reminderSentAt && !this.reminderBanner) {
      this.reminderBanner =
        'Missed safety check-in. Confirm you are safe or use SOS if you need help.';
    }
    if (nextStatus === 'PENDING' && this.checkinMessage?.startsWith('Checked in!')) {
      this.checkinMessage = null;
    } else if (nextStatus === 'ALL_GOOD' && !this.checkinMessage) {
      this.checkinMessage = 'Checked in! Next reminder in 20 minutes.';
      this.reminderBanner = null;
      this.pendingRetryStatus = null;
      this.lastCheckinError = null;
    } else if (nextStatus === 'NEED_HELP') {
      this.checkinMessage = 'Emergency assistance requested.';
    }
    this.participantStatus = nextStatus;
    this.emitState();
    return true;
  }

  async refreshAuthoritativeState(): Promise<number | null> {
    if (this.disposed || !this.meetupId) return null;
    const targetMeetupId = this.meetupId;
    const seq = ++this.requestSeq;
    try {
      const meetup = await this.deps.getMeetup(targetMeetupId);
      if (this.disposed || seq !== this.requestSeq || this.meetupId !== targetMeetupId) {
        return this.activeCycleNumber;
      }
      this.applyAuthoritativeMeetup(meetup);
      return this.activeCycleNumber;
    } catch {
      return this.activeCycleNumber;
    }
  }

  handleSocketCheckinDue(payload: CheckinDueSocketPayload): Promise<number | null> | null {
    if (this.disposed || !this.meetupId || payload.meetupId !== this.meetupId) {
      return null;
    }
    if (
      typeof payload.cycleNumber === 'number' &&
      Number.isFinite(payload.cycleNumber) &&
      (this.activeCycleNumber === null || payload.cycleNumber > this.activeCycleNumber)
    ) {
      this.checkinMessage = null;
      this.activeCycleNumber = payload.cycleNumber;
      this.participantStatus = 'PENDING';
      this.emitState();
    }
    return this.refreshAuthoritativeState();
  }

  handleSocketCheckinReminder(payload: CheckinReminderSocketPayload): void {
    if (this.disposed || !this.meetupId || payload.meetupId !== this.meetupId) {
      return;
    }
    this.reminderBanner =
      payload.message ?? 'Missed safety check-in. Confirm you are safe or use SOS if you need help.';
    this.emitState();
  }

  handleSocketReconnect(): Promise<number | null> {
    return this.refreshAuthoritativeState();
  }

  handleAppForeground(): Promise<number | null> {
    return this.refreshAuthoritativeState();
  }

  async submitAllGood(): Promise<
    | { ok: true; cycleNumber: number }
    | { ok: false; reason: 'NO_MEETUP' | 'STATE_UNAVAILABLE' | 'STALE_CYCLE' | 'ERROR'; error?: unknown }
  > {
    if (!this.meetupId) return { ok: false, reason: 'NO_MEETUP' };

    let cycleToSend = this.activeCycleNumber;
    if (cycleToSend === null) {
      cycleToSend = await this.refreshAuthoritativeState();
    }
    if (cycleToSend === null) {
      return { ok: false, reason: 'STATE_UNAVAILABLE' };
    }

    try {
      const res = await this.deps.checkinMeetup(this.meetupId, 'ALL_GOOD', cycleToSend);
      if (res.meetup) {
        this.applyAuthoritativeMeetup(res.meetup);
      }
      this.pendingRetryStatus = null;
      this.lastCheckinError = null;
      this.reminderBanner = null;
      this.checkinMessage = 'Checked in! Next reminder in 20 minutes.';
      this.emitState();
      return { ok: true, cycleNumber: this.activeCycleNumber ?? cycleToSend };
    } catch (err) {
      if (isStaleCycleError(err)) {
        await this.refreshAuthoritativeState();
        this.pendingRetryStatus = null;
        this.lastCheckinError = null;
        this.checkinMessage =
          'A new safety check-in cycle is active. Please confirm again if you are all good.';
        this.emitState();
        return { ok: false, reason: 'STALE_CYCLE', error: err };
      }
      this.pendingRetryStatus = 'ALL_GOOD';
      this.lastCheckinError =
        err instanceof Error ? err.message : 'Unable to send check-in. Retry when connected.';
      this.emitState();
      return { ok: false, reason: 'ERROR', error: err };
    }
  }

  async submitNeedHelp(): Promise<{
    checkinRecorded: boolean;
    sosTriggered: boolean;
    duplicatePrevented: boolean;
  }> {
    if (!this.meetupId) {
      return { checkinRecorded: false, sosTriggered: false, duplicatePrevented: false };
    }

    if (this.activeSosId || this.sosInFlight) {
      void this.deps.checkinMeetup(this.meetupId, 'NEED_HELP').catch(() => undefined);
      return { checkinRecorded: false, sosTriggered: false, duplicatePrevented: true };
    }

    let checkinRecorded = false;
    const checkinPromise = this.deps
      .checkinMeetup(this.meetupId, 'NEED_HELP')
      .then((res) => {
        checkinRecorded = true;
        if (res.meetup) {
          this.applyAuthoritativeMeetup(res.meetup);
        }
      })
      .catch(() => {
        // Do not block emergency assistance when ordinary check-in or refresh fails
      });

    this.sosInFlight = true;
    this.emitState();
    try {
      const sosRes = await this.deps.onSosRequested();
      if (sosRes && typeof sosRes.sosEventId === 'string') {
        this.activeSosId = sosRes.sosEventId;
      }
      await checkinPromise;
      return { checkinRecorded, sosTriggered: true, duplicatePrevented: false };
    } finally {
      this.sosInFlight = false;
      this.emitState();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.requestSeq += 1;
    this.meetupId = null;
    this.currentUserId = null;
    this.activeCycleNumber = null;
    this.participantStatus = null;
    this.checkinMessage = null;
  }
}
