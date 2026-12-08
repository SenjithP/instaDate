import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { emergencyContactController } from './emergencyContact.controller.js';
import { upsertEmergencyContactSchema } from './emergencyContact.schemas.js';

export function createEmergencyContactRouter(): Router {
  const router = Router();

  // Public opt-in confirmation link clicked by the emergency contact
  router.get(
    '/confirm/:token',
    asyncHandler(emergencyContactController.confirmConsent)
  );

  router.use(authGuard);

  router.get('/', asyncHandler(emergencyContactController.getContact));
  router.post(
    '/',
    validate({ body: upsertEmergencyContactSchema }),
    asyncHandler(emergencyContactController.saveContact)
  );
  router.put(
    '/',
    validate({ body: upsertEmergencyContactSchema }),
    asyncHandler(emergencyContactController.saveContact)
  );

  return router;
}
