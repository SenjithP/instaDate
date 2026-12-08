import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { settingsController } from './settings.controller.js';
import {
  deleteAccountSchema,
  updateSettingsSchema,
} from './settings.schemas.js';

export function createSettingsRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.get('/', asyncHandler(settingsController.getSettings));

  router.patch(
    '/',
    validate({ body: updateSettingsSchema }),
    asyncHandler(settingsController.updateSettings)
  );

  router.delete(
    '/account',
    validate({ body: deleteAccountSchema.optional() }),
    asyncHandler(settingsController.deleteAccount)
  );

  return router;
}
