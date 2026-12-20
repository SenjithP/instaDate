import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { GoneError } from '../../utils/errors.js';
import { premiumController } from './premium.controller.js';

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

  router.post('/subscribe', (_req, _res, next) => {
    next(
      new GoneError(
        'Paid subscriptions are out of scope for Release 1',
        'OUT_OF_SCOPE_R1'
      )
    );
  });

  router.post('/boost', (_req, _res, next) => {
    next(
      new GoneError(
        'Paid boosts are out of scope for Release 1',
        'OUT_OF_SCOPE_R1'
      )
    );
  });

  return router;
}
