import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sosController } from './sos.controller.js';
import {
  cancelSosSchema,
  triggerSosSchema,
  updateSosLocationSchema,
} from './sos.schemas.js';

export function createSosRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.get('/active', asyncHandler(sosController.getActive));
  router.post(
    '/trigger',
    validate({ body: triggerSosSchema }),
    asyncHandler(sosController.trigger)
  );
  router.post(
    '/:id/location',
    validate({ body: updateSosLocationSchema }),
    asyncHandler(sosController.updateLocation)
  );
  router.post('/:id/retry', asyncHandler(sosController.retry));
  router.post(
    '/cancel',
    validate({ body: cancelSosSchema }),
    asyncHandler(sosController.cancel)
  );

  return router;
}
