import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { discoveryController } from './discovery.controller.js';
import { startDiscoverySchema } from './discovery.schemas.js';

export function createDiscoveryRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.get('/status', asyncHandler(discoveryController.getStatus));
  router.post(
    '/start',
    validate({ body: startDiscoverySchema }),
    asyncHandler(discoveryController.start)
  );
  router.post('/extend', asyncHandler(discoveryController.extend));
  router.post('/stop', asyncHandler(discoveryController.stop));
  router.post('/notify-me', asyncHandler(discoveryController.notifyMe));

  return router;
}
