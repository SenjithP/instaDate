import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  aiConsentUpdateSchema,
  aiGenerateResponseSchema,
} from './ai.schemas.js';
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

  router.get('/consent', asyncHandler(aiController.getConsentStatus));
  router.post(
    '/consent',
    validate({ body: aiConsentUpdateSchema }),
    asyncHandler(aiController.updateConsent)
  );
  router.post('/consent/opt-in', asyncHandler(aiController.optInConsent));
  router.post('/consent/withdraw', asyncHandler(aiController.withdrawConsent));
  router.delete('/memory', asyncHandler(aiController.deleteUserAiData));
  router.delete('/data', asyncHandler(aiController.deleteUserAiData));

  return router;
}