import { z } from 'zod';

export const questCreateSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  category: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'ACHIEVEMENT']),
  rewardType: z.enum(['XP', 'COIN', 'ITEM', 'ACHIEVEMENT']),
  rewardAmount: z.number().min(0),
  rewardItemId: z.string().optional(),
  expiresAt: z.date().optional(),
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

export type QuestCreateInput = z.infer<typeof questCreateSchema>;