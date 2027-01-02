import { z } from 'zod';

export const questCreateSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  category: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'ACHIEVEMENT']),
  rewardType: z.enum(['XP', 'COIN', 'ITEM', 'ACHIEVEMENT']),
  rewardAmount: z.number().min(0),
  rewardItemId: z.string().optional(),
  expiresAt: z.coerce
    .date()
    .refine(
      (d) => !Number.isNaN(d.getTime()) && d.getTime() > Date.now(),
      { message: 'expiresAt must be a valid future ISO timestamp' }
    )
    .optional(),
  isRepeatable: z.boolean().optional(),
  checkpoints: z.array(z.object({
    title: z.string(),
    description: z.string().optional(),
    completionCriteria: z.string(),
    rewardType: z.enum(['XP', 'COIN', 'ITEM', 'ACHIEVEMENT']),
    rewardAmount: z.number().min(0),
    rewardItemId: z.string().optional(),
    isCompleted: z.boolean().optional(),
    isUnlocked: z.boolean().optional(),
    order: z.number().int(),
  })).optional(),
  isActive: z.boolean().optional(),
});

export const unsafeClueReportSchema = z.object({
  sessionId: z.string().trim().min(1).optional(),
  matchId: z.string().trim().min(1).optional(),
  questId: z.string().trim().min(1).optional(),
  clueText: z.string().trim().min(1).max(1000),
  reason: z.string().trim().max(500).optional(),
});

export const unsafeClueRecoverSchema = z.object({
  sessionId: z.string().trim().min(1).optional(),
  matchId: z.string().trim().min(1).optional(),
  questId: z.string().trim().min(1).optional(),
  action: z.enum([
    'REPLACE',
    'ACCESSIBLE_ALTERNATIVE',
    'WITHDRAW',
    'STOP_GAME',
  ]),
  replacementClue: z.string().trim().max(500).optional(),
});

const UNSAFE_LOCATION_REGEX =
  /\b(home|apartment|apt|my house|flat|dorm|bedroom|hotel room|private residence|my place|isolated alley|dark basement|gps|coordinates|live location|unit\s*\d+|suite\s*#?\d+|room\s*\d+|garage|backyard|driveway|private)\b/i;
const PLACEHOLDER_LOCATION_REGEX =
  /^(test|asdf|qwerty|xxx+|none|n\/a|na|1234+|aaa+|zzz+|somewhere|anywhere|everywhere|nowhere|unknown|tbd|tba|tbc|later|secret|surprise|place|location|venue|area|spot|here|there|anything|whatever)$/i;
const VAGUE_LOCATION_PHRASE_REGEX =
  /\b(pending|unselected|unspecified|unknown|undecided|unconfirmed|missing|unavailable|placeholder|tbd|tba|tbc|to\s+be\s+(decided|confirmed|announced|determined|selected|chosen|set)|not\s+sure|don'?t\s+know|dunno|will\s+(decide|choose|pick|select|confirm)|decide\s+later|choose\s+later|pick\s+later|later\b|figure\s+out|any\s+place|anywhere\s+is\s+fine|no\s+idea|nothing\s+yet|let\s+you\s+know|on\s+the\s+spot)\b/i;
const NEGATED_PLACE_REGEX =
  /\b(no|not|without|zero)\s+(venue|location|place|spot|area|address|landmark|selected|chosen|decided|set|provided|entered)\b/i;
const DEFERRAL_SENTENCE_REGEX =
  /\b(we|i|you|they)\s+(will|can|shall|'ll|might|may)\b/i;

function isValidPublicPlaceText(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 3 || UNSAFE_LOCATION_REGEX.test(trimmed)) return false;
  if (PLACEHOLDER_LOCATION_REGEX.test(trimmed)) return false;
  if (VAGUE_LOCATION_PHRASE_REGEX.test(trimmed)) return false;
  if (NEGATED_PLACE_REGEX.test(trimmed)) return false;
  if (DEFERRAL_SENTENCE_REGEX.test(trimmed)) return false;
  if (/https?:\/\/|@/i.test(trimmed)) return false;
  const unicodeLetters = trimmed.match(/\p{L}/gu);
  return Boolean(unicodeLetters && unicodeLetters.length >= 3);
}

function parseTimeTokenToMinutes(token: string): number | null {
  const match = token.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const min = match[2] ? Number(match[2]) : 0;
  const meridiem = match[3]?.toLowerCase();
  if (min < 0 || min > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return hour * 60 + min;
}

const PAST_SCHEDULE_REGEX =
  /\b(yesterday|last\s+night|last\s+week|last\s+month|ago|earlier\s+today)\b/i;
export const MAX_HUNT_SCHEDULE_MS = 7 * 24 * 60 * 60_000;

const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

export function resolveScheduledWindowDates(
  value: string,
  now = new Date(),
  timezoneOffsetMinutes?: number
): { startDate: Date; endDate: Date; isToday: boolean } | null {
  const trimmed = value.trim();
  if (trimmed.length < 5 || PAST_SCHEDULE_REGEX.test(trimmed)) return null;

  const useOffset = typeof timezoneOffsetMinutes === 'number';
  const refNow = useOffset
    ? new Date(now.getTime() - timezoneOffsetMinutes * 60_000)
    : now;

  let targetYear = useOffset ? refNow.getUTCFullYear() : refNow.getFullYear();
  let targetMonth = useOffset ? refNow.getUTCMonth() : refNow.getMonth();
  let targetDay = useOffset ? refNow.getUTCDate() : refNow.getDate();
  let isToday = true;

  const isoDateMatch = trimmed.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const weekdayMatch = trimmed.match(
    /\b(?:(this|next)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i
  );

  if (isoDateMatch) {
    const year = Number(isoDateMatch[1]);
    const month = Number(isoDateMatch[2]);
    const day = Number(isoDateMatch[3]);
    const candidate = useOffset
      ? new Date(Date.UTC(year, month - 1, day))
      : new Date(year, month - 1, day);
    const validCal = useOffset
      ? candidate.getUTCFullYear() === year &&
        candidate.getUTCMonth() === month - 1 &&
        candidate.getUTCDate() === day
      : candidate.getFullYear() === year &&
        candidate.getMonth() === month - 1 &&
        candidate.getDate() === day;
    if (Number.isNaN(candidate.getTime()) || !validCal) {
      return null;
    }
    const todayStart = useOffset
      ? Date.UTC(
          refNow.getUTCFullYear(),
          refNow.getUTCMonth(),
          refNow.getUTCDate()
        )
      : new Date(
          refNow.getFullYear(),
          refNow.getMonth(),
          refNow.getDate()
        ).getTime();
    if (candidate.getTime() < todayStart) return null;
    isToday = candidate.getTime() === todayStart;
    targetYear = year;
    targetMonth = month - 1;
    targetDay = day;
  } else if (/\btomorrow\b/i.test(trimmed)) {
    const tomorrow = useOffset
      ? new Date(
          Date.UTC(
            refNow.getUTCFullYear(),
            refNow.getUTCMonth(),
            refNow.getUTCDate() + 1
          )
        )
      : new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate() + 1);
    targetYear = useOffset ? tomorrow.getUTCFullYear() : tomorrow.getFullYear();
    targetMonth = useOffset ? tomorrow.getUTCMonth() : tomorrow.getMonth();
    targetDay = useOffset ? tomorrow.getUTCDate() : tomorrow.getDate();
    isToday = false;
  } else if (weekdayMatch) {
    const modifier = weekdayMatch[1]?.toLowerCase();
    const targetDow = WEEKDAYS.indexOf(
      weekdayMatch[2]!.toLowerCase() as (typeof WEEKDAYS)[number]
    );
    const currentDow = useOffset ? refNow.getUTCDay() : refNow.getDay();
    let delta = (targetDow - currentDow + 7) % 7;
    if (modifier === 'next' && delta === 0) {
      delta = 7;
    }
    const target = useOffset
      ? new Date(
          Date.UTC(
            refNow.getUTCFullYear(),
            refNow.getUTCMonth(),
            refNow.getUTCDate() + delta
          )
        )
      : new Date(
          refNow.getFullYear(),
          refNow.getMonth(),
          refNow.getDate() + delta
        );
    targetYear = useOffset ? target.getUTCFullYear() : target.getFullYear();
    targetMonth = useOffset ? target.getUTCMonth() : target.getMonth();
    targetDay = useOffset ? target.getUTCDate() : target.getDate();
    isToday = delta === 0;
  } else if (/\bnext\b|\bweekend\b/i.test(trimmed)) {
    return null;
  }

  // Strip YYYY-MM-DD before matching time ranges so hyphens in dates don't match as times
  const timePart = trimmed.replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ');
  const rangeMatch = timePart.match(
    /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|–|\bto\b)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i
  );
  if (!rangeMatch) return null;
  const startMin = parseTimeTokenToMinutes(rangeMatch[1]!);
  const endMin = parseTimeTokenToMinutes(rangeMatch[2]!);
  if (startMin === null || endMin === null || endMin <= startMin) return null;

  const startDate = useOffset
    ? new Date(
        Date.UTC(
          targetYear,
          targetMonth,
          targetDay,
          Math.floor(startMin / 60),
          startMin % 60,
          0,
          0
        ) +
          timezoneOffsetMinutes * 60_000
      )
    : new Date(
        targetYear,
        targetMonth,
        targetDay,
        Math.floor(startMin / 60),
        startMin % 60,
        0,
        0
      );
  const endDate = useOffset
    ? new Date(
        Date.UTC(
          targetYear,
          targetMonth,
          targetDay,
          Math.floor(endMin / 60),
          endMin % 60,
          0,
          0
        ) +
          timezoneOffsetMinutes * 60_000
      )
    : new Date(
        targetYear,
        targetMonth,
        targetDay,
        Math.floor(endMin / 60),
        endMin % 60,
        0,
        0
      );
  if (
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime()) ||
    startDate.getTime() <= now.getTime() ||
    endDate.getTime() > now.getTime() + MAX_HUNT_SCHEDULE_MS
  ) {
    return null;
  }

  return { startDate, endDate, isToday };
}

export function isValidScheduledWindow(value: string): boolean {
  return resolveScheduledWindowDates(value) !== null;
}

function validateScheduleFields(
  data: {
    scheduledWindow: string;
    scheduledEndAt?: Date | undefined;
    timezoneOffsetMinutes?: number | undefined;
  },
  ctx: z.RefinementCtx
): void {
  const resolved = resolveScheduledWindowDates(
    data.scheduledWindow,
    new Date(),
    data.timezoneOffsetMinutes
  );
  if (!resolved) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['scheduledWindow'],
      message:
        'Provide a valid future time window (e.g. Today 4:00 PM - 6:00 PM)',
    });
    return;
  }
  if (
    data.scheduledEndAt &&
    Math.abs(data.scheduledEndAt.getTime() - resolved.endDate.getTime()) >
      2 * 60_000
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['scheduledEndAt'],
      message: 'scheduledEndAt must match the agreed scheduledWindow',
    });
  }
}

export const createHuntSchema = z
  .object({
    matchId: z.string().trim().min(1),
    role: z.enum(['EXPLORER', 'TREASURE']),
    venueName: z
      .string()
      .trim()
      .min(3)
      .max(120)
      .refine(isValidPublicPlaceText, {
        message: 'Venue must be a valid safe public place',
      }),
    boundaryDescription: z
      .string()
      .trim()
      .min(5)
      .max(300)
      .refine(isValidPublicPlaceText, {
        message: 'Boundaries must describe a valid safe public area',
      }),
    scheduledWindow: z.string().trim().min(5).max(120),
    scheduledEndAt: z.coerce
      .date()
      .refine(
        (d) =>
          !Number.isNaN(d.getTime()) &&
          d.getTime() > Date.now() &&
          d.getTime() <= Date.now() + MAX_HUNT_SCHEDULE_MS,
        {
          message: 'scheduledEndAt must be within the next 7 days',
        }
      )
      .optional(),
    timezoneOffsetMinutes: z.number().int().min(-840).max(840).optional(),
    expiresInMinutes: z.number().int().min(15).max(1440).optional(),
  })
  .superRefine(validateScheduleFields);

export const respondHuntSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE']),
});

export const proposeAreaSchema = z
  .object({
    venueName: z
      .string()
      .trim()
      .min(3)
      .max(120)
      .refine(isValidPublicPlaceText, {
        message: 'Venue must be a valid safe public place',
      }),
    boundaryDescription: z
      .string()
      .trim()
      .min(5)
      .max(300)
      .refine(isValidPublicPlaceText, {
        message: 'Boundaries must describe a valid safe public area',
      }),
    scheduledWindow: z.string().trim().min(5).max(120),
    scheduledEndAt: z.coerce
      .date()
      .refine(
        (d) =>
          !Number.isNaN(d.getTime()) &&
          d.getTime() > Date.now() &&
          d.getTime() <= Date.now() + MAX_HUNT_SCHEDULE_MS,
        {
          message: 'scheduledEndAt must be within the next 7 days',
        }
      )
      .optional(),
    timezoneOffsetMinutes: z.number().int().min(-840).max(840).optional(),
    expectedRevision: z.number().int().min(1),
  })
  .superRefine(validateScheduleFields);

export const approveAreaSchema = z.object({
  approve: z.boolean(),
  expectedRevision: z.number().int().min(1),
});

export const createClueSchema = z
  .object({
    order: z.number().int().min(0).max(10).optional(),
    type: z.enum(['TEXT', 'PHOTO']).default('TEXT'),
    clueText: z.string().trim().min(3).max(500),
    photoUrl: z.string().trim().url().optional(),
    hint: z.string().trim().max(240).optional(),
    publicLandmark: z
      .string()
      .trim()
      .min(2)
      .max(160)
      .refine(isValidPublicPlaceText, {
        message: 'Landmark must be a valid safe public place',
      }),
  })
  .refine((data) => data.type !== 'PHOTO' || Boolean(data.photoUrl), {
    message: 'Photo clues require an uploaded photoUrl',
    path: ['photoUrl'],
  })
  .refine((data) => data.type !== 'TEXT' || !data.photoUrl, {
    message: 'TEXT clues cannot include a photoUrl; use type PHOTO',
    path: ['photoUrl'],
  });

export const reviewClueSchema = z.object({
  action: z.enum(['SUBMIT', 'APPROVE', 'REJECT', 'PUBLISH', 'EDIT_RESUBMIT']),
  clueText: z.string().trim().min(3).max(500).optional(),
  hint: z.string().trim().max(240).optional(),
  publicLandmark: z
    .string()
    .trim()
    .min(2)
    .max(160)
    .refine(isValidPublicPlaceText, {
      message: 'Landmark must be a valid safe public place',
    })
    .optional(),
  photoUrl: z.string().trim().url().optional(),
  clearPhoto: z.boolean().optional(),
  reason: z.string().trim().max(240).optional(),
});

export const verifyCheckpointSchema = z.object({
  method: z.enum(['QR', 'MANUAL_ACCESSIBLE']),
  qrToken: z.string().trim().min(8).optional(),
  manualConfirmationCode: z.string().trim().min(3).max(100).optional(),
});

export const finalMeetingConsentSchema = z.object({
  consent: z.boolean(),
});

export const completeHuntSchema = z.object({
  action: z.enum(['COMPLETE', 'MEET_NORMALLY', 'END_SAFELY']).default('COMPLETE'),
});

export type QuestCreateInput = z.infer<typeof questCreateSchema>;
export type UnsafeClueReportInput = z.infer<typeof unsafeClueReportSchema>;
export type UnsafeClueRecoverInput = z.infer<typeof unsafeClueRecoverSchema>;
export type CreateHuntInput = z.infer<typeof createHuntSchema>;
