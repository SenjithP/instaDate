import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { createRateLimiters } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { interestsController } from './interests.controller.js';
import {
  respondInterestSchema,
  sendInterestSchema,
} from './interests.schemas.js';

export function createInterestsRouter(): Router {
  const router = Router();
  const { verificationLimiter } = createRateLimiters();

  router.use(authGuard);
  router.get(
    '/pending',
    asyncHandler(interestsController.listPendingSent)
  );
  router.get(
    '/:id',
    asyncHandler(interestsController.getInterestStatus)
  );
  router.post(
    '/',
    verificationLimiter,
    validate({ body: sendInterestSchema }),
    asyncHandler(interestsController.sendInterest)
  );
  router.post(
    '/:id/respond',
    validate({ body: respondInterestSchema }),
    asyncHandler(interestsController.respondToInterest)
  );
  router.post(
    '/:id/withdraw',
    asyncHandler(interestsController.withdrawInterest)
  );
  router.delete(
    '/:id',
    asyncHandler(interestsController.withdrawInterest)
  );

  return router;
}
