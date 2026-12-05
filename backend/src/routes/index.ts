import { Router } from 'express';
import { createRateLimiters } from '../middlewares/rateLimiter.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { createProfileRouter } from '../modules/profile/profile.routes.js';

export function createApiV1Router(): Router {
  const router = Router();
  const { generalLimiter } = createRateLimiters();

  router.use(generalLimiter);
  router.use('/auth', createAuthRouter());
  router.use('/profile', createProfileRouter());

  return router;
}
