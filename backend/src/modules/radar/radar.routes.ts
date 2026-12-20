import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  locationUpdateSchema,
  nearbyQuerySchema,
  radarController,
} from './radar.controller.js';

export function createLocationRouter(): Router {
  const router = Router();
  router.use(authGuard);
  router.post(
    '/update',
    validate({ body: locationUpdateSchema }),
    asyncHandler(radarController.updateLocation)
  );
  return router;
}

export function createNearbyRouter(): Router {
  const router = Router();
  router.use(authGuard);
  router.get(
    '/',
    validate({ query: nearbyQuerySchema }),
    asyncHandler(radarController.getNearby)
  );
  return router;
}
