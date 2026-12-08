import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { createRateLimiters } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { profileController } from './profile.controller.js';
import {
  kycSubmitSchema,
  mediaPromptsSchema,
  mediaUploadSignatureSchema,
  onboardingProfileSchema,
  permissionsCompleteSchema,
  photoVerificationSubmitSchema,
  profileEditSchema,
} from './profile.schemas.js';

export function createProfileRouter(): Router {
  const router = Router();
  const { authLimiter, verificationLimiter } = createRateLimiters();

  router.use(authGuard);

  router.get('/', asyncHandler(profileController.getProfile));

  router.get('/preview', asyncHandler(profileController.getProfilePreview));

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

  router.post(
    '/verification/challenge',
    authLimiter,
    asyncHandler(profileController.createVerificationChallenge)
  );

  router.post(
    '/verification/submit',
    verificationLimiter,
    validate({ body: photoVerificationSubmitSchema }),
    asyncHandler(profileController.submitVerification)
  );

  router.patch(
    '/permissions-complete',
    validate({ body: permissionsCompleteSchema }),
    asyncHandler(profileController.completePermissions)
  );

  router.patch(
    '/edit',
    validate({ body: profileEditSchema }),
    asyncHandler(profileController.editProfile)
  );

  router.post(
    '/kyc/submit',
    validate({ body: kycSubmitSchema }),
    asyncHandler(profileController.submitKyc)
  );

  return router;
}
