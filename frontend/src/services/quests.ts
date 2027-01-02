import { apiRequest } from './apiClient';

export type TreasureHuntRole = 'EXPLORER' | 'TREASURE';
export type TreasureHuntStatus =
  | 'INVITED'
  | 'AREA_AGREEMENT'
  | 'CLUE_EDITING'
  | 'CLUE_REVIEW'
  | 'IN_PROGRESS'
  | 'FINAL_MEETING'
  | 'COMPLETED'
  | 'WITHDRAWN'
  | 'EXPIRED'
  | 'ABANDONED';

export interface QuestClueRecord {
  id: string;
  huntId: string;
  authorId: string;
  order: number;
  type: 'TEXT' | 'PHOTO';
  clueText: string;
  photoUrl?: string | null;
  hint?: string;
  publicLandmark: string;
  moderationStatus: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'PUBLISHED';
  moderationFlags: string[];
  rejectionReason?: string | null;
  isUnlocked: boolean;
  isCompleted: boolean;
  completedBy?: string | null;
  completedAt?: string | null;
  verificationMethod?: 'QR' | 'MANUAL_ACCESSIBLE' | null;
}

export interface TreasureHuntRecord {
  id: string;
  matchId: string;
  initiatorId: string;
  peerId: string;
  roles: Record<string, TreasureHuntRole>;
  myRole?: TreasureHuntRole | null;
  status: TreasureHuntStatus;
  areaProposal: {
    venueName: string;
    boundaryDescription: string;
    scheduledWindow: string;
    proposedBy: string;
    revision?: number;
    updatedAt: string;
    approvals: Record<string, boolean>;
  };
  finalMeetingPoint: {
    venueName: string;
    notes: string;
    consentByUser: Record<string, boolean>;
    revealed: boolean;
    revealedAt?: string | null;
  };
  accessibleMode: boolean;
  expiresAt: string;
  completedAt?: string | null;
  endedReason?: string | null;
  clues: QuestClueRecord[];
}

const SCHEDULE_WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

export function computeScheduledEndAtIso(scheduledWindow: string): string | undefined {
  const trimmed = scheduledWindow.trim();
  if (!trimmed) return undefined;
  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth();
  let day = now.getDate();

  const isoDateMatch = trimmed.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const weekdayMatch = trimmed.match(
    /\b(?:(this|next)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i
  );
  if (isoDateMatch) {
    year = Number(isoDateMatch[1]);
    month = Number(isoDateMatch[2]) - 1;
    day = Number(isoDateMatch[3]);
  } else if (/\btomorrow\b/i.test(trimmed)) {
    const tomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1
    );
    year = tomorrow.getFullYear();
    month = tomorrow.getMonth();
    day = tomorrow.getDate();
  } else if (weekdayMatch) {
    const modifier = weekdayMatch[1]?.toLowerCase();
    const targetDow = SCHEDULE_WEEKDAYS.indexOf(
      weekdayMatch[2]!.toLowerCase() as (typeof SCHEDULE_WEEKDAYS)[number]
    );
    let delta = (targetDow - now.getDay() + 7) % 7;
    if (modifier === 'next' && delta === 0) delta = 7;
    const target = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + delta
    );
    year = target.getFullYear();
    month = target.getMonth();
    day = target.getDate();
  }

  const timePart = trimmed.replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ');
  const rangeMatch = timePart.match(
    /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|–|\bto\b)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i
  );
  if (!rangeMatch) return undefined;
  const endMatch = rangeMatch[2]!
    .trim()
    .match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!endMatch) return undefined;
  let hour = Number(endMatch[1]);
  const min = endMatch[2] ? Number(endMatch[2]) : 0;
  const meridiem = endMatch[3]?.toLowerCase();
  if (meridiem) {
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
  }
  const endDate = new Date(year, month, day, hour, min, 0, 0);
  if (Number.isNaN(endDate.getTime()) || endDate.getTime() <= Date.now()) {
    return undefined;
  }
  return endDate.toISOString();
}

export const questsApi = {
  createHunt(payload: {
    matchId: string;
    role: TreasureHuntRole;
    venueName: string;
    boundaryDescription: string;
    scheduledWindow: string;
    scheduledEndAt?: string;
    timezoneOffsetMinutes?: number;
    expiresInMinutes?: number;
  }) {
    return apiRequest<{ hunt: TreasureHuntRecord }>('/api/v1/quests/hunts', {
      method: 'POST',
      body: payload,
      authenticated: true,
    });
  },

  listActiveHunts() {
    return apiRequest<{ hunts: TreasureHuntRecord[] }>(
      '/api/v1/quests/hunts/active',
      {
        method: 'GET',
        authenticated: true,
      }
    );
  },

  getHunt(huntId: string) {
    return apiRequest<{ hunt: TreasureHuntRecord }>(
      `/api/v1/quests/hunts/${encodeURIComponent(huntId)}`,
      {
        method: 'GET',
        authenticated: true,
      }
    );
  },

  respondHunt(huntId: string, action: 'ACCEPT' | 'DECLINE') {
    return apiRequest<{ hunt: TreasureHuntRecord }>(
      `/api/v1/quests/hunts/${encodeURIComponent(huntId)}/respond`,
      {
        method: 'POST',
        body: { action },
        authenticated: true,
      }
    );
  },

  proposeArea(
    huntId: string,
    payload: {
      venueName: string;
      boundaryDescription: string;
      scheduledWindow: string;
      scheduledEndAt?: string;
      timezoneOffsetMinutes?: number;
      expectedRevision: number;
    }
  ) {
    return apiRequest<{ hunt: TreasureHuntRecord }>(
      `/api/v1/quests/hunts/${encodeURIComponent(huntId)}/area`,
      {
        method: 'POST',
        body: payload,
        authenticated: true,
      }
    );
  },

  approveArea(huntId: string, approve: boolean, expectedRevision: number) {
    return apiRequest<{ hunt: TreasureHuntRecord }>(
      `/api/v1/quests/hunts/${encodeURIComponent(huntId)}/area/approve`,
      {
        method: 'POST',
        body: { approve, expectedRevision },
        authenticated: true,
      }
    );
  },

  createClue(
    huntId: string,
    payload: {
      order?: number;
      type: 'TEXT' | 'PHOTO';
      clueText: string;
      photoUrl?: string;
      hint?: string;
      publicLandmark: string;
    }
  ) {
    return apiRequest<{
      clue: QuestClueRecord;
      qrToken: string;
      accessibleCode: string;
      safety: { safe: boolean; flags: string[] };
      hunt: TreasureHuntRecord;
    }>(`/api/v1/quests/hunts/${encodeURIComponent(huntId)}/clues`, {
      method: 'POST',
      body: payload,
      authenticated: true,
    });
  },

  reviewClue(
    huntId: string,
    clueId: string,
    payload: {
      action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'PUBLISH' | 'EDIT_RESUBMIT';
      clueText?: string;
      hint?: string;
      publicLandmark?: string;
      photoUrl?: string;
      clearPhoto?: boolean;
      reason?: string;
    }
  ) {
    return apiRequest<{ clue: QuestClueRecord | null; hunt: TreasureHuntRecord }>(
      `/api/v1/quests/hunts/${encodeURIComponent(huntId)}/clues/${encodeURIComponent(clueId)}/review`,
      {
        method: 'POST',
        body: payload,
        authenticated: true,
      }
    );
  },

  getClueCredentials(huntId: string, clueId: string) {
    return apiRequest<{
      clueId: string;
      qrToken: string;
      accessibleCode: string;
    }>(
      `/api/v1/quests/hunts/${encodeURIComponent(huntId)}/clues/${encodeURIComponent(clueId)}/credentials`,
      {
        method: 'POST',
        body: {},
        authenticated: true,
      }
    );
  },

  verifyCheckpoint(
    huntId: string,
    clueId: string,
    payload: {
      method: 'QR' | 'MANUAL_ACCESSIBLE';
      qrToken?: string;
      manualConfirmationCode?: string;
    }
  ) {
    return apiRequest<{
      verified: boolean;
      duplicate: boolean;
      method?: 'QR' | 'MANUAL_ACCESSIBLE';
      hunt: TreasureHuntRecord;
    }>(
      `/api/v1/quests/hunts/${encodeURIComponent(huntId)}/checkpoints/${encodeURIComponent(clueId)}/verify`,
      {
        method: 'POST',
        body: payload,
        authenticated: true,
      }
    );
  },

  consentFinalMeeting(huntId: string, consent: boolean) {
    return apiRequest<{ revealed: boolean; hunt: TreasureHuntRecord }>(
      `/api/v1/quests/hunts/${encodeURIComponent(huntId)}/final-meeting/consent`,
      {
        method: 'POST',
        body: { consent },
        authenticated: true,
      }
    );
  },

  completeHunt(
    huntId: string,
    action: 'COMPLETE' | 'MEET_NORMALLY' | 'END_SAFELY' = 'COMPLETE'
  ) {
    return apiRequest<{ hunt: TreasureHuntRecord }>(
      `/api/v1/quests/hunts/${encodeURIComponent(huntId)}/complete`,
      {
        method: 'POST',
        body: { action },
        authenticated: true,
      }
    );
  },

  withdrawHunt(huntId: string, reason?: string) {
    return apiRequest<{ hunt: TreasureHuntRecord }>(
      `/api/v1/quests/hunts/${encodeURIComponent(huntId)}/withdraw`,
      {
        method: 'POST',
        body: { ...(reason ? { reason } : {}) },
        authenticated: true,
      }
    );
  },
};
