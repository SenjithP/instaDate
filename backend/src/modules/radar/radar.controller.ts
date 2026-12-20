import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  ALL_R1_INTENTIONS,
  type R1IntentionOption,
} from '../users/intentAvailability.js';
import { radarService } from './radar.service.js';

const validIntentionSet = new Set<string>(ALL_R1_INTENTIONS);

export const locationUpdateSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(100_000),
  capturedAt: z.string().datetime(),
});

export const nearbyQuerySchema = z
  .object({
    maxDistanceKm: z.coerce.number().min(1).max(3).optional(),
    minAge: z.coerce.number().int().min(18).max(99).optional(),
    maxAge: z.coerce.number().int().min(18).max(99).optional(),
    freeNowOnly: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    intentions: z
      .union([z.string(), z.array(z.string())])
      .transform((v) =>
        (Array.isArray(v) ? v : v.split(','))
          .map((s) => s.trim())
          .filter((s): s is R1IntentionOption => validIntentionSet.has(s))
      )
      .optional(),
  })
  .refine(
    (v) =>
      v.minAge === undefined ||
      v.maxAge === undefined ||
      v.minAge <= v.maxAge,
    {
      message: 'minAge must be less than or equal to maxAge',
      path: ['minAge'],
    }
  );

export const radarController = {
  async updateLocation(req: Request, res: Response): Promise<void> {
    const data = await radarService.updateLocation(req.auth!.userId, req.body);
    res.status(200).json({ success: true, data });
  },

  async getNearby(req: Request, res: Response): Promise<void> {
    const query = req.query as unknown as z.infer<typeof nearbyQuerySchema>;
    const data = await radarService.getNearbyUsers(req.auth!.userId, {
      ...(query.intentions && query.intentions.length > 0
        ? { intentions: query.intentions }
        : {}),
      ...(query.maxDistanceKm !== undefined
        ? { maxDistanceKm: query.maxDistanceKm }
        : {}),
      ...(query.minAge !== undefined ? { minAge: query.minAge } : {}),
      ...(query.maxAge !== undefined ? { maxAge: query.maxAge } : {}),
      ...(query.freeNowOnly !== undefined
        ? { freeNowOnly: query.freeNowOnly }
        : {}),
    });
    res.status(200).json({ success: true, data });
  },
};
