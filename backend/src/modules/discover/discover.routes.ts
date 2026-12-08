import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { discoverController } from './discover.controller.js';
import {
  discoverFiltersSchema,
  discoverQuerySchema,
  freeNowSchema,
  swipeSchema,
} from './discover.schemas.js';

export function createDiscoverRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.get(
    '/',
    validate({ query: discoverQuerySchema }),
    asyncHandler(discoverController.getFeed)
  );

  router.patch(
    '/filters',
    validate({ body: discoverFiltersSchema }),
    asyncHandler(discoverController.updateFilters)
  );

  router.patch(
    '/free-now',
    validate({ body: freeNowSchema }),
    asyncHandler(discoverController.toggleFreeNow)
  );

  router.post(
    '/swipe',
    validate({ body: swipeSchema }),
    asyncHandler(discoverController.swipe)
  );

  return router;
}
