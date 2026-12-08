import { z } from 'zod';

export const startDiscoverySchema = z.object({
  vibe: z
    .enum(['Coffee now', 'Walk', 'Just chat', 'Quick bite'])
    .default('Coffee now'),
  verifiedOnly: z.boolean().default(false),
  womenFirstOnly: z.boolean().default(false),
});

export type StartDiscoveryInput = z.infer<typeof startDiscoverySchema>;
