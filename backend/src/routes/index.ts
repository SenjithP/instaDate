import { Router } from 'express';
import { createRateLimiters } from '../middlewares/rateLimiter.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';

export function createApiV1Router(): Router {
  const router = Router();
  const { generalLimiter } = createRateLimiters();

  router.use(generalLimiter);
  router.use('/auth', createAuthRouter());

  return router;
}
