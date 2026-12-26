import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { aiGenerateResponseSchema } from './ai.schemas.js';
import { aiController } from './ai.controller.js';

export function createAiRouter(): Router {
  const router = Router();

  router.use(authGuard);

  router.post(
    '/generate',
    validate({ body: aiGenerateResponseSchema }),
    asyncHandler(aiController.generateResponse)
  );

  router.get('/interactions', asyncHandler(aiController.getUserInteractions));

  router.get(
    '/interactions/:interactionId',
    asyncHandler(aiController.getInteraction)
  );

  return router;
}