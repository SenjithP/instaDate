import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { profileController } from './profile.controller.js';
import { onboardingProfileSchema } from './profile.schemas.js';

export function createProfileRouter(): Router {
  const router = Router();

  router.use(authGuard);

  router.get('/', asyncHandler(profileController.getProfile));

  router.patch(
    '/onboarding',
    validate({ body: onboardingProfileSchema }),
    asyncHandler(profileController.completeOnboarding)
  );

  return router;
}
