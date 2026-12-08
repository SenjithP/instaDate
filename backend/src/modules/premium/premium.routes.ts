import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { premiumController } from './premium.controller.js';
import { subscribePremiumSchema } from './premium.schemas.js';

export function createLikesRouter(): Router {
  const router = Router();
  router.use(authGuard);
  router.get('/', asyncHandler(premiumController.getLikes));
  return router;
}

export function createPremiumRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.get('/status', asyncHandler(premiumController.getStatus));

  router.post(
    '/subscribe',
    validate({ body: subscribePremiumSchema }),
    asyncHandler(premiumController.subscribe)
  );

  router.post('/boost', asyncHandler(premiumController.activateBoost));

  return router;
}
