import { timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { env, isConfiguredSecret } from '../../config/env.js';
import { authGuard } from '../../middlewares/authGuard.js';
import { createRateLimiters } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ForbiddenError, ServiceUnavailableError } from '../../utils/errors.js';
import { profileController } from './profile.controller.js';
import {
  appealEvidenceUploadSignatureSchema,
  appealReviewSchema,
  communityRulesSchema,
  intentionsUpdateSchema,
  kycSessionSchema,
  kycSubmitSchema,
  mediaCleanupSchema,
  mediaPromptsSchema,
  mediaUploadSignatureSchema,
  onboardingProfileSchema,
  permissionsCompleteSchema,
  photoVerificationSubmitSchema,
  profileEditSchema,
  relationshipPreferencesSchema,
  verificationAppealSchema,
} from './profile.schemas.js';

export function createProfileRouter(): Router {
  const router = Router();
  const { authLimiter, verificationLimiter } = createRateLimiters();

  // Moderator routes (authenticated by Moderator secret rather than user JWT)
  const requireModeratorSecret = (
    req: Request,
    _res: Response,
    next: NextFunction
  ) => {
    const configured =
      process.env.MODERATOR_API_SECRET ?? env.MODERATOR_API_SECRET;
    if (!isConfiguredSecret(configured)) {
      return next(
        new ServiceUnavailableError(
          'Moderator review endpoint is not configured',
          'MODERATOR_UNCONFIGURED'
        )
      );
    }
    const provided = req.header('x-moderator-secret') ?? '';
    const a = Buffer.from(configured!.trim(), 'utf8');
    const b = Buffer.from(provided.trim(), 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return next(
        new ForbiddenError('Invalid moderator credentials', 'FORBIDDEN')
      );
    }
    next();
  };

  router.post(
    '/verification/appeals/:recordId/review',
    requireModeratorSecret,
    validate({ body: appealReviewSchema }),
    asyncHandler(profileController.reviewVerificationAppeal)
  );

  router.get(
    '/verification/pending',
    requireModeratorSecret,
    asyncHandler(profileController.listPendingVerifications)
  );

  router.post(
    '/verification/:recordId/review',
    requireModeratorSecret,
    validate({ body: appealReviewSchema }),
    asyncHandler(profileController.reviewPendingVerification)
  );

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

  router.post(
    '/media/cleanup',
    authLimiter,
    validate({ body: mediaCleanupSchema }),
    asyncHandler(profileController.cleanupAbandonedMedia)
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

  router.post(
    '/kyc/session',
    authLimiter,
    validate({ body: kycSessionSchema }),
    asyncHandler(profileController.createKycSession)
  );

  router.get(
    '/verification/status',
    asyncHandler(profileController.getVerificationStatus)
  );

  router.post(
    '/verification/appeal/evidence-signature',
    authLimiter,
    validate({ body: appealEvidenceUploadSignatureSchema }),
    asyncHandler(profileController.createAppealEvidenceSignature)
  );

  router.post(
    '/verification/appeal',
    authLimiter,
    validate({ body: verificationAppealSchema }),
    asyncHandler(profileController.submitVerificationAppeal)
  );

  router.post(
    '/verification/complete',
    asyncHandler(profileController.completeVerifiedOnboarding)
  );

  router.post(
    '/community-rules',
    validate({ body: communityRulesSchema }),
    asyncHandler(profileController.acceptCommunityRules)
  );

  router.patch(
    '/intentions',
    validate({ body: intentionsUpdateSchema }),
    asyncHandler(profileController.updateIntentions)
  );

  router.patch(
    '/relationship-preferences',
    validate({ body: relationshipPreferencesSchema }),
    asyncHandler(profileController.updateRelationshipPreferences)
  );

  return router;
}
