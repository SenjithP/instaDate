import { z } from 'zod';

export const discoverQuerySchema = z.object({
  maxDistanceKm: z.coerce.number().min(1).max(100).optional(),
  minAge: z.coerce.number().int().min(18).max(99).optional(),
  maxAge: z.coerce.number().int().min(18).max(99).optional(),
  freeNowOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type DiscoverQueryInput = z.infer<typeof discoverQuerySchema>;

export const discoverFiltersSchema = z
  .object({
    maxDistanceKm: z.number().min(1).max(100),
    minAge: z.number().int().min(18).max(99),
    maxAge: z.number().int().min(18).max(99),
    freeNowOnly: z.boolean(),
  })
  .refine((v) => v.minAge <= v.maxAge, {
    message: 'minAge must be less than or equal to maxAge',
    path: ['minAge'],
  });

export type DiscoverFiltersInput = z.infer<typeof discoverFiltersSchema>;

export const freeNowSchema = z.object({
  enabled: z.boolean(),
});

export type FreeNowInput = z.infer<typeof freeNowSchema>;

export const swipeSchema = z.object({
  targetUserId: z.string().trim().min(1, 'targetUserId is required'),
  action: z.enum(['LIKE', 'PASS']),
});

export type SwipeInput = z.infer<typeof swipeSchema>;
