import { z } from 'zod';
import { sanitizePromptText } from '../profile/profile.schemas.js';

export const spotsQuerySchema = z.object({
  matchId: z.string().trim().min(1, 'matchId is required'),
  activity: z.string().trim().max(60).optional(),
});

export const createDateInviteSchema = z.object({
  clientProposalId: z.string().uuid().optional(),
  matchId: z.string().trim().min(1, 'matchId is required'),
  spotName: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(120)),
  spotCategory: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(60))
    .optional(),
  distanceKm: z.number().min(0).max(100).optional(),
  scheduledTime: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(2).max(80)),
  scheduledFor: z.string().datetime().optional(),
  timezoneOffsetMinutes: z.number().int().min(-840).max(720).optional(),
  mode: z.enum(['NOW', 'LATER']).optional(),
  activity: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().min(1, 'activity is required').max(60)),
  budgetTier: z.enum(['Free', '$', '$$', '$$$']),
  address: z.string().trim().max(240).optional(),
  hours: z.string().trim().max(120).optional(),
  accessibility: z.string().trim().max(160).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  provider: z.string().trim().min(1).optional(),
  placeId: z.string().trim().min(1).optional(),
})
.refine(
  (v) => !(v.provider === 'google_places') || v.placeId,
  {
    message: 'A Google Place ID is required when proposing a Google Places venue',
    path: ['placeId'],
  }
);

export const respondDateInviteSchema = z
  .object({
    action: z.enum(['ACCEPT', 'DECLINE', 'RESCHEDULE', 'CANCEL']),
    version: z.number().int().positive().optional(),
    scheduledTime: z
      .string()
      .transform((v) => sanitizePromptText(v))
      .pipe(z.string().min(2).max(80))
      .optional(),
    scheduledFor: z.string().datetime().optional(),
    timezoneOffsetMinutes: z.number().int().min(-840).max(720).optional(),
    spotName: z
      .string()
      .transform((v) => sanitizePromptText(v))
      .pipe(z.string().min(2).max(120))
      .optional(),
    spotCategory: z
      .string()
      .transform((v) => sanitizePromptText(v))
      .pipe(z.string().min(2).max(60))
      .optional(),
    distanceKm: z.number().min(0).max(100).optional(),
    activity: z
      .string()
      .transform((v) => sanitizePromptText(v))
      .pipe(z.string().min(1).max(60))
      .optional(),
    budgetTier: z.enum(['Free', '$', '$$', '$$$']).optional(),
    address: z.string().trim().max(240).optional(),
    hours: z.string().trim().max(120).optional(),
    accessibility: z.string().trim().max(160).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    provider: z.string().trim().min(1).optional(),
    placeId: z.string().trim().min(1).optional(),
    rescheduleConfirmed: z.boolean().optional(),
  })
  .refine(
    (v) => v.action !== 'RESCHEDULE' || Boolean(v.scheduledTime || v.spotName || v.budgetTier),
    {
      message: 'At least one updated detail (time, venue, or budget) is required when countering',
      path: ['scheduledTime'],
    }
  )
  .refine(
    (v) => !(v.action === 'RESCHEDULE' && v.spotName) || v.placeId,
    {
      message: 'A verified Google Place ID is required when proposing a new venue in a counterproposal',
      path: ['placeId'],
    }
  )
  .refine(
    (v) => !(v.provider === 'google_places') || v.placeId,
    {
      message: 'A Google Place ID is required when proposing a Google Places venue',
      path: ['placeId'],
    }
  );

export const dateCheckInSchema = z.object({
  status: z.enum(['GOING_GREAT', 'NEED_A_CALL', 'SOS']),
});

export const dateFeedbackSchema = z
  .object({
    meetAgain: z.enum(['YES', 'MAYBE', 'NO']).optional(),
    wouldMeetAgain: z.boolean().optional(),
    respectful: z.boolean().optional(),
    vibeRating: z
      .string()
      .transform((v) => sanitizePromptText(v))
      .pipe(z.string().min(2).max(60))
      .optional(),
    notes: z
      .string()
      .transform((v) => sanitizePromptText(v))
      .pipe(z.string().max(400))
      .optional(),
  })
  .refine(
    (v) => v.meetAgain !== undefined || v.wouldMeetAgain !== undefined,
    { message: 'Please indicate whether you would meet again', path: ['meetAgain'] }
  )
  .refine(
    (v) => v.respectful !== undefined || v.vibeRating !== undefined,
    { message: 'Please answer the respectful feedback question', path: ['respectful'] }
  );

export const arrivalStatusSchema = z.object({
  status: z.enum(['NONE', 'EN_ROUTE', 'ARRIVED', 'CANCELLED']),
  version: z.number().int().positive().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const getDirectionsSchema = z.object({
  originLat: z.coerce.number().min(-90).max(90),
  originLng: z.coerce.number().min(-180).max(180),
  travelMode: z.enum(['DRIVING', 'WALKING', 'TRANSIT', 'BICYCLING']).optional(),
  arrivalTime: z.string().datetime().optional(),
  departureTime: z.string().datetime().optional(),
});
