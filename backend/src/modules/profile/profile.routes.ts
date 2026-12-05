import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { createRateLimiters } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { profileController } from './profile.controller.js';
import {
  mediaPromptsSchema,
  mediaUploadSignatureSchema,
  onboardingProfileSchema,
} from './profile.schemas.js';

export function createProfileRouter(): Router {
  const router = Router();
  const { authLimiter } = createRateLimiters();

  router.use(authGuard);

  router.get('/', asyncHandler(profileController.getProfile));

  router.patch(
    '/onboarding',
    validate({ body: onboardingProfileSchema }),
    asyncHandler(profileController.completeOnboarding)
  );

  router.post(
    '/media/upload-signature',
    authLimiter,
    validate({ body: mediaUploadSignatureSchema }),
    asyncHandler(profileController.createMediaUploadSignature)
  );

  router.patch(
    '/media-prompts',
    validate({ body: mediaPromptsSchema }),
    asyncHandler(profileController.saveMediaAndPrompts)
  );

  return router;
}
