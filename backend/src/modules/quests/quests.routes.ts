import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  questCreateSchema,
} from './quests.schemas.js';
import { questsController } from './quests.controller.js';

export function createQuestsRouter(): Router {
  const router = Router();

  router.use(authGuard);

  router.post(
    '/',
    validate({ body: questCreateSchema }),
    asyncHandler(questsController.createQuest)
  );

  router.get(
    '/',
    asyncHandler(questsController.getActiveQuestByCategory)
  );

  router.get(
    '/:id',
    asyncHandler(questsController.getQuest)
  );

  router.post(
    '/:id/checkpoint/:checkpointIndex',
    asyncHandler(questsController.completeCheckpoint)
  );

  return router;
}