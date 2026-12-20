import { z } from 'zod';
import { AVAILABILITY_WINDOWS } from '../users/intentAvailability.js';

export const startDiscoverySchema = z.object({
  vibe: z
    .enum(['Coffee now', 'Walk', 'Just chat', 'Quick bite'])
    .default('Coffee now'),
  availabilityWindow: z.enum(AVAILABILITY_WINDOWS).default('NOW'),
  verifiedOnly: z.boolean().default(false),
  womenFirstOnly: z.boolean().default(false),
});

export type StartDiscoveryInput = z.infer<typeof startDiscoverySchema>;
