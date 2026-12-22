import { z } from 'zod';

export const triggerSosSchema = z.object({
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  locationUnavailable: z.boolean().optional(),
  meetupId: z.string().trim().min(1).optional(),
  clientOperationId: z.string().trim().min(1).max(120).optional(),
});

export const updateSosLocationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const cancelSosSchema = z.object({
  sosId: z.string().trim().min(1).optional(),
});

export type TriggerSosInput = z.infer<typeof triggerSosSchema>;
export type UpdateSosLocationInput = z.infer<typeof updateSosLocationSchema>;
export type CancelSosInput = z.infer<typeof cancelSosSchema>;
