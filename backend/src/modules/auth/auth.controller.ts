import type { Request, Response } from 'express';
import {
  issueReauthToken,
  requestReauthOtp,
} from '../../services/reauthentication.service.js';
import { userService } from '../users/user.service.js';
import { authService, type RequestMeta } from './auth.service.js';

function getRequestMeta(req: Request): RequestMeta {
  const userAgent = req.get('user-agent');
  const ipAddress = req.ip;
  return {
    ...(userAgent ? { userAgent } : {}),
    ...(ipAddress ? { ipAddress } : {}),
  };
}

export const authController = {
  async registerEmail(req: Request, res: Response): Promise<void> {
    const result = await authService.registerWithEmail(req.body, getRequestMeta(req));
    res.status(201).json({ success: true, data: result });
  },

  async loginEmail(req: Request, res: Response): Promise<void> {
    const result = await authService.loginWithEmail(req.body, getRequestMeta(req));
    res.status(200).json({ success: true, data: result });
  },

  async requestEmailOtp(req: Request, res: Response): Promise<void> {
    const result = await authService.requestEmailOtp(req.body);
    res.status(200).json({ success: true, data: result });
  },

  async verifyEmailOtp(req: Request, res: Response): Promise<void> {
    const result = await authService.verifyEmailOtp(req.body, getRequestMeta(req));
    res.status(200).json({ success: true, data: result });
  },

  async appleSignIn(req: Request, res: Response): Promise<void> {
    const result = await authService.signInWithApple(req.body, getRequestMeta(req));
    res.status(200).json({ success: true, data: result });
  },

  async googleSignIn(req: Request, res: Response): Promise<void> {
    const result = await authService.signInWithGoogle(req.body, getRequestMeta(req));
    res.status(200).json({ success: true, data: result });
  },

  async requestWhatsAppOtp(req: Request, res: Response): Promise<void> {
    const result = await authService.requestWhatsAppOtp(req.body);
    res.status(200).json({ success: true, data: result });
  },

  async verifyWhatsAppOtp(req: Request, res: Response): Promise<void> {
    const result = await authService.verifyWhatsAppOtp(req.body, getRequestMeta(req));
    res.status(200).json({ success: true, data: result });
  },

  async requestPhoneOtp(req: Request, res: Response): Promise<void> {
    const result = await authService.requestPhoneOtp(req.body);
    res.status(200).json({ success: true, data: result });
  },

  async verifyPhoneOtp(req: Request, res: Response): Promise<void> {
    const result = await authService.verifyPhoneOtp(req.body, getRequestMeta(req));
    res.status(200).json({ success: true, data: result });
  },

  async refresh(req: Request, res: Response): Promise<void> {
    const result = await authService.refreshSession(
      req.body.refreshToken,
      getRequestMeta(req)
    );
    res.status(200).json({ success: true, data: result });
  },

  async logout(req: Request, res: Response): Promise<void> {
    await authService.logout(
      req.auth!.userId,
      req.body?.refreshToken,
      req.auth?.sessionId
    );
    res.status(200).json({ success: true, data: { loggedOut: true } });
  },

  async requestReauthOtp(req: Request, res: Response): Promise<void> {
    const result = await requestReauthOtp(req.auth!.userId, req.body.action);
    res.status(200).json({ success: true, data: result });
  },

  async reauthenticate(req: Request, res: Response): Promise<void> {
    const result = await issueReauthToken(
      req.auth!.userId,
      req.body.action,
      {
        password: req.body.password,
        otpCode: req.body.otpCode,
        googleIdToken: req.body.googleIdToken,
      },
      req.auth?.sessionId
    );
    res.status(200).json({ success: true, data: result });
  },

  async requestPasswordReset(req: Request, res: Response): Promise<void> {
    const result = await authService.requestPasswordReset(req.body);
    res.status(200).json({ success: true, data: result });
  },

  async validatePasswordResetToken(req: Request, res: Response): Promise<void> {
    const result = await authService.validatePasswordResetToken(req.body.token);
    res.status(200).json({ success: true, data: result });
  },

  async resetPassword(req: Request, res: Response): Promise<void> {
    const result = await authService.resetPassword(req.body, getRequestMeta(req));
    res.status(200).json({ success: true, data: result });
  },

  async me(req: Request, res: Response): Promise<void> {
    const profile = await userService.getProfileById(req.auth!.userId, { fresh: true });
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).json({ success: true, data: { user: profile } });
  },

  async getSessions(req: Request, res: Response): Promise<void> {
    const sessions = await authService.getUserSessions(
      req.auth!.userId,
      req.auth!.sessionId
    );
    res.status(200).json({ success: true, data: { sessions } });
  },

  async revokeOtherSessions(req: Request, res: Response): Promise<void> {
    const count = await authService.revokeOtherSessions(
      req.auth!.userId,
      req.auth!.sessionId
    );
    res.status(200).json({ success: true, data: { revokedCount: count } });
  },

  async revokeSession(req: Request, res: Response): Promise<void> {
    const { sessionId } = req.params;
    await authService.revokeSession(
      req.auth!.userId,
      sessionId as string,
      req.auth!.sessionId
    );
    res.status(200).json({ success: true, data: { revoked: true } });
  },
};
