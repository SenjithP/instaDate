import { z } from 'zod';

export const createGameSessionSchema = z.object({
  matchId: z.string().uuid(),
  status: z.enum(['WAITING', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ABANDONED']).optional(),
  currentRound: z.number().int().min(1).optional(),
  maxRounds: z.number().int().min(1).optional(),
  stateData: z.any().optional(),
});

export const joinGameSessionSchema = z.object({
  userId: z.string(),
});

export const makeMoveSchema = z.object({
  moveType: z.string(),
  moveData: z.any().optional(),
});

export const answerQuestionSchema = z.object({
  questionId: z.string(),
  answer: z.string(),
  isCorrect: z.boolean(),
});

export type CreateGameSessionInput = z.infer<typeof createGameSessionSchema>;
export type JoinGameSessionInput = z.infer<typeof joinGameSessionSchema>;
export type MakeMoveInput = z.infer<typeof makeMoveSchema>;
export type AnswerQuestionInput = z.infer<typeof answerQuestionSchema>;