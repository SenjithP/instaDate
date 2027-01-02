import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  approveAreaSchema,
  completeHuntSchema,
  createClueSchema,
  createHuntSchema,
  proposeAreaSchema,
  questCreateSchema,
  respondHuntSchema,
  reviewClueSchema,
  unsafeClueRecoverSchema,
  unsafeClueReportSchema,
  verifyCheckpointSchema,
  finalMeetingConsentSchema,
} from './quests.schemas.js';
import { questsController } from './quests.controller.js';

export function createQuestsRouter(): Router {
  const router = Router();

  router.use(authGuard);

  router.post(
    '/unsafe-clue/report',
    validate({ body: unsafeClueReportSchema }),
    asyncHandler(questsController.reportUnsafeClue)
  );

  router.post(
    '/unsafe-clue/recover',
    validate({ body: unsafeClueRecoverSchema }),
    asyncHandler(questsController.recoverUnsafeClue)
  );

  // Treasure Hunt (2.021 - 2.028)
  router.post(
    '/hunts',
    validate({ body: createHuntSchema }),
    asyncHandler(questsController.createHunt)
  );

  router.get('/hunts/active', asyncHandler(questsController.listActiveHunts));

  router.get('/hunts/:huntId', asyncHandler(questsController.getHunt));

  router.post(
    '/hunts/:huntId/respond',
    validate({ body: respondHuntSchema }),
    asyncHandler(questsController.respondHunt)
  );

  router.post(
    '/hunts/:huntId/area',
    validate({ body: proposeAreaSchema }),
    asyncHandler(questsController.proposeHuntArea)
  );

  router.post(
    '/hunts/:huntId/area/approve',
    validate({ body: approveAreaSchema }),
    asyncHandler(questsController.approveHuntArea)
  );

  router.post(
    '/hunts/:huntId/clues',
    validate({ body: createClueSchema }),
    asyncHandler(questsController.createHuntClue)
  );

  router.post(
    '/hunts/:huntId/clues/:clueId/review',
    validate({ body: reviewClueSchema }),
    asyncHandler(questsController.reviewHuntClue)
  );

  router.post(
    '/hunts/:huntId/clues/:clueId/credentials',
    asyncHandler(questsController.getClueCredentials)
  );

  router.post(
    '/hunts/:huntId/checkpoints/:clueId/verify',
    validate({ body: verifyCheckpointSchema }),
    asyncHandler(questsController.verifyHuntCheckpoint)
  );

  router.post(
    '/hunts/:huntId/final-meeting/consent',
    validate({ body: finalMeetingConsentSchema }),
    asyncHandler(questsController.consentFinalMeetingReveal)
  );

  router.post(
    '/hunts/:huntId/complete',
    validate({ body: completeHuntSchema }),
    asyncHandler(questsController.completeHunt)
  );

  router.post(
    '/hunts/:huntId/withdraw',
    asyncHandler(questsController.withdrawHunt)
  );

  router.post(
    '/',
    validate({ body: questCreateSchema }),
    asyncHandler(questsController.createQuest)
  );

  router.get(
    '/category/:category',
    asyncHandler(questsController.getActiveQuestByCategory)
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