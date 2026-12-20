import { z } from 'zod';

export const suggestMeetupSchema = z.object({
  matchId: z.string().trim().min(1, 'matchId is required'),
});

export const confirmMeetupSchema = z.object({
  matchId: z.string().trim().min(1, 'matchId is required'),
  venueId: z.string().trim().min(1, 'venueId is required'),
  venueName: z.string().trim().min(1, 'venueName is required'),
  venueAddress: z.string().trim().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  version: z.number().int().positive().optional(),
});

export const checkinMeetupSchema = z.object({
  status: z.enum(['ALL_GOOD', 'NEED_HELP']),
  cycleNumber: z.number().int().positive().optional(),
});

export const endMeetupSchema = z.object({
  reachedHomeSafely: z.boolean(),
  notifyEmergencyContact: z.boolean().optional(),
  feltSafe: z.boolean().optional(),
  wouldMeetAgain: z.boolean().optional(),
});

export type SuggestMeetupInput = z.infer<typeof suggestMeetupSchema>;
export type ConfirmMeetupInput = z.infer<typeof confirmMeetupSchema>;
export type CheckinMeetupInput = z.infer<typeof checkinMeetupSchema>;
export type EndMeetupInput = z.infer<typeof endMeetupSchema>;
