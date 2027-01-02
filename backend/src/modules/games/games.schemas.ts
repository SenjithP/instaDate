import { z } from 'zod';

export const GAME_CATALOG_IDS = [
  'G63',
  'G64',
  'G65',
  'G66',
  'G67',
  'G68',
  'G69',
  'G70',
  'G71',
  'G72',
  'G22',
  'G28',
  'G43',
] as const;

export type GameCatalogId = (typeof GAME_CATALOG_IDS)[number];

export const ASYNC_GAME_IDS = new Set<GameCatalogId>([
  'G67',
  'G69',
  'G22',
  'G28',
  'G43',
]);

export const createGameSessionSchema = z
  .object({
    gameId: z.enum(GAME_CATALOG_IDS),
    matchId: z.string().trim().min(1, 'matchId is required'),
    invitationId: z.string().trim().min(1, 'invitationId is required').optional(),
    maxRounds: z.number().int().min(1).max(15).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.gameId === 'G66' &&
      data.maxRounds !== undefined &&
      (data.maxRounds < 2 || data.maxRounds > 6 || data.maxRounds % 2 !== 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxRounds'],
        message: 'Speed Draw (G66) requires an even turn count (2, 4, or 6)',
      });
    }
  });

export const createInvitationSchema = z.object({
  gameId: z.enum(GAME_CATALOG_IDS),
  matchId: z.string().trim().min(1, 'matchId is required'),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export const respondInvitationSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE', 'CANCEL']),
});

export const joinGameSessionSchema = z.object({});

export const fourPowerSchema = z.enum(['REMOVE_PIECE', 'BLOCK_COLUMN']);

export const readyGameSessionSchema = z.object({
  ready: z.boolean().default(true),
  selectedPower: fourPowerSchema.optional(),
});

export const completeGameSessionSchema = z.object({
  reason: z.enum(['COMPLETED', 'TIME_UP']).default('COMPLETED').optional(),
});

export const rematchGameSessionSchema = z.object({
  accept: z.boolean(),
});

export const highlightConsentSchema = z.object({
  consent: z.boolean(),
  highlightText: z.string().trim().min(1).max(300).optional(),
});

export const postMatchReactionSchema = z.object({
  reactionId: z.string().trim().min(1).max(32),
  label: z.string().trim().min(1).max(40),
});

export const makeMoveSchema = z.object({
  actionId: z.string().uuid(),
  expectedSeq: z.number().int().min(0),
  moveType: z.string().trim().min(1).optional(),
  moveData: z.record(z.string(), z.unknown()).optional(),
});

export const hockeyPaddleMoveDataSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
  })
  .strict();

export const towerDropMoveDataSchema = z
  .object({
    blockId: z.string().trim().min(1, 'blockId is required').max(64),
    turnVersion: z.number().int().min(0),
  })
  .strict();

export const duelTapMoveDataSchema = z
  .object({
    roundId: z.string().trim().min(1, 'roundId is required').max(64),
  })
  .strict();

export const duelCueAckMoveDataSchema = z
  .object({
    roundId: z.string().trim().min(1, 'roundId is required').max(64),
  })
  .strict();

export const duelInterruptedMoveDataSchema = z
  .object({
    roundId: z.string().trim().min(1, 'roundId is required').max(64),
  })
  .strict();

export const drawStrokeSchema = z.object({
  id: z.string().trim().min(1).max(64),
  color: z.string().trim().min(1).max(24),
  width: z.number().finite().min(1).max(24),
  points: z
    .array(
      z.object({
        x: z.number().finite().min(0).max(1),
        y: z.number().finite().min(0).max(1),
      })
    )
    .min(1)
    .max(500),
});

export const drawStrokeBatchMoveDataSchema = z
  .object({
    turnId: z.string().trim().min(1, 'turnId is required').max(64),
    strokes: z.array(drawStrokeSchema).min(1).max(50),
  })
  .strict();

export const drawGuessMoveDataSchema = z
  .object({
    turnId: z.string().trim().min(1, 'turnId is required').max(64),
    text: z.string().trim().min(1).max(60),
  })
  .strict();

export const drawSwitchRolesMoveDataSchema = z
  .object({
    turnId: z.string().trim().min(1, 'turnId is required').max(64),
  })
  .strict();

export const drawReportMoveDataSchema = z
  .object({
    turnId: z.string().trim().min(1, 'turnId is required').max(64),
    reason: z.string().trim().min(1).max(200).default('INAPPROPRIATE_DRAWING'),
  })
  .strict();

export const canvasPointSchema = z
  .object({
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
  })
  .strict();

export const canvasStrokeSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    color: z.string().trim().min(1).max(24).optional(),
    width: z.number().finite().min(1).max(24).optional(),
    points: z.array(canvasPointSchema).min(1).max(200),
  })
  .strict();

export const canvasSubmitTopMoveDataSchema = z
  .object({
    strokes: z.array(canvasStrokeSchema).min(1).max(250),
    neckMarks: z.array(canvasPointSchema).length(2),
  })
  .strict();

export const canvasSubmitBottomMoveDataSchema = z
  .object({
    strokes: z.array(canvasStrokeSchema).min(1).max(250),
  })
  .strict();

export const canvasSaveDecisionMoveDataSchema = z
  .object({
    saveToChat: z.boolean(),
  })
  .strict();

export const canvasReportMoveDataSchema = z
  .object({
    reason: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export const fourDropMoveDataSchema = z
  .object({
    column: z.number().int().min(0).max(6),
  })
  .strict();

export const fourRemoveMoveDataSchema = z
  .object({
    column: z.number().int().min(0).max(6),
    row: z.number().int().min(0).max(5),
  })
  .strict();

export const fourBlockMoveDataSchema = z
  .object({
    column: z.number().int().min(0).max(6),
  })
  .strict();

export const treasureCoordSchema = z
  .object({
    row: z.number().int().min(0).max(3),
    col: z.number().int().min(0).max(3),
  })
  .strict();

export const treasureLockGridMoveDataSchema = z
  .object({
    cups: z.array(treasureCoordSchema).length(3),
  })
  .strict();

export const treasureSearchMoveDataSchema = treasureCoordSchema;

export const diceBidMoveDataSchema = z
  .object({
    count: z.number().int().min(1).max(6),
    face: z.number().int().min(1).max(6),
  })
  .strict();

export const answerQuestionSchema = z.object({
  actionId: z.string().uuid(),
  expectedSeq: z.number().int().min(0),
  questionId: z.string().trim().min(1).optional(),
  answer: z.string().trim().min(1),
});

export type CreateGameSessionInput = z.infer<typeof createGameSessionSchema>;
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type RespondInvitationInput = z.infer<typeof respondInvitationSchema>;
export type JoinGameSessionInput = z.infer<typeof joinGameSessionSchema>;
export type ReadyGameSessionInput = z.infer<typeof readyGameSessionSchema>;
export type CompleteGameSessionInput = z.infer<typeof completeGameSessionSchema>;
export type RematchGameSessionInput = z.infer<typeof rematchGameSessionSchema>;
export type HighlightConsentInput = z.infer<typeof highlightConsentSchema>;
export type MakeMoveInput = z.infer<typeof makeMoveSchema>;
export type AnswerQuestionInput = z.infer<typeof answerQuestionSchema>;