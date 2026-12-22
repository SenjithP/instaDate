import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sanitizePromptText } from '../profile/profile.schemas.js';
import { matchesController } from './matches.controller.js';

const unmatchSchema = z.object({
  reason: z
    .string()
    .transform((v) => sanitizePromptText(v))
    .pipe(z.string().max(300))
    .optional(),
});

const locationConsentSchema = z.object({
  enabled: z.boolean(),
  durationMinutes: z
    .number()
    .int()
    .positive()
    .max(env.COMPASS_SHARE_DURATION_MINUTES)
    .optional(),
});

export function createMatchesRouter(): Router {
  const router = Router();
  router.use(authGuard);
  router.get('/', asyncHandler(matchesController.listMatches));
  router.post(
    '/:matchId/unmatch',
    validate({ body: unmatchSchema }),
    asyncHandler(matchesController.unmatch)
  );
  router.get(
    '/:matchId/location-consent',
    asyncHandler(matchesController.getLocationConsent)
  );
  router.post(
    '/:matchId/location-consent',
    validate({ body: locationConsentSchema }),
    asyncHandler(matchesController.updateLocationConsent)
  );
  return router;
}
