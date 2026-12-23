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
  appleSignInSchema,
  logoutSchema,
  passwordRequestResetSchema,
  passwordResetSchema,
  passwordResetValidateSchema,
  phoneRequestOtpSchema,
  phoneVerifyOtpSchema,
  reauthRequestOtpSchema,
  reauthenticateSchema,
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
    '/password/forgot',
    otpLimiter,
    validate({ body: passwordRequestResetSchema }),
    asyncHandler(authController.requestPasswordReset)
  );

  router.post(
    '/password/request-reset',
    otpLimiter,
    validate({ body: passwordRequestResetSchema }),
    asyncHandler(authController.requestPasswordReset)
  );

  router.post(
    '/password/reset/validate',
    authLimiter,
    validate({ body: passwordResetValidateSchema }),
    asyncHandler(authController.validatePasswordResetToken)
  );

  router.post(
    '/password/reset',
    authLimiter,
    validate({ body: passwordResetSchema }),
    asyncHandler(authController.resetPassword)
  );

  router.post('/apple', authLimiter, validate({ body: appleSignInSchema }),
    asyncHandler(authController.appleSignIn));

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
    '/phone/request-otp',
    otpLimiter,
    validate({ body: phoneRequestOtpSchema }),
    asyncHandler(authController.requestPhoneOtp)
  );

  router.post(
    '/phone/verify-otp',
    authLimiter,
    validate({ body: phoneVerifyOtpSchema }),
    asyncHandler(authController.verifyPhoneOtp)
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

  router.post(
    '/reauthenticate/request-otp',
    authGuard,
    otpLimiter,
    validate({ body: reauthRequestOtpSchema }),
    asyncHandler(authController.requestReauthOtp)
  );

  router.post(
    '/reauthenticate',
    authGuard,
    authLimiter,
    validate({ body: reauthenticateSchema }),
    asyncHandler(authController.reauthenticate)
  );

  router.get('/me', authGuard, asyncHandler(authController.me));

  router.get('/sessions', authGuard, asyncHandler(authController.getSessions));

  router.delete(
    '/sessions',
    authGuard,
    asyncHandler(authController.revokeOtherSessions)
  );

  router.delete(
    '/sessions/:sessionId',
    authGuard,
    asyncHandler(authController.revokeSession)
  );

  return router;
}
