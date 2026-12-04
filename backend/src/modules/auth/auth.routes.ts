import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { createRateLimiters } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authController } from './auth.controller.js';
import {
  emailLoginSchema,
  emailRegisterSchema,
  emailRequestOtpSchema,
  emailVerifyOtpSchema,
  googleSignInSchema,
  logoutSchema,
  refreshTokenSchema,
  whatsappRequestOtpSchema,
  whatsappVerifyOtpSchema,
} from './auth.schemas.js';

export function createAuthRouter(): Router {
  const router = Router();
  const { authLimiter, otpLimiter } = createRateLimiters();

  router.post(
    '/email/register',
    authLimiter,
    validate({ body: emailRegisterSchema }),
    asyncHandler(authController.registerEmail)
  );

  router.post(
    '/email/login',
    authLimiter,
    validate({ body: emailLoginSchema }),
    asyncHandler(authController.loginEmail)
  );

  router.post(
    '/email/request-otp',
    otpLimiter,
    validate({ body: emailRequestOtpSchema }),
    asyncHandler(authController.requestEmailOtp)
  );

  router.post(
    '/email/verify-otp',
    authLimiter,
    validate({ body: emailVerifyOtpSchema }),
    asyncHandler(authController.verifyEmailOtp)
  );

  router.post(
    '/google',
    authLimiter,
    validate({ body: googleSignInSchema }),
    asyncHandler(authController.googleSignIn)
  );

  router.post(
    '/whatsapp/request-otp',
    otpLimiter,
    validate({ body: whatsappRequestOtpSchema }),
    asyncHandler(authController.requestWhatsAppOtp)
  );

  router.post(
    '/whatsapp/verify-otp',
    authLimiter,
    validate({ body: whatsappVerifyOtpSchema }),
    asyncHandler(authController.verifyWhatsAppOtp)
  );

  router.post(
    '/refresh',
    authLimiter,
    validate({ body: refreshTokenSchema }),
    asyncHandler(authController.refresh)
  );

  router.post(
    '/logout',
    authGuard,
    validate({ body: logoutSchema }),
    asyncHandler(authController.logout)
  );

  router.get('/me', authGuard, asyncHandler(authController.me));

  return router;
}
