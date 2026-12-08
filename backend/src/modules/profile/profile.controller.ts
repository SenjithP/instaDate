import type { Request, Response } from 'express';
import { kycVerificationService } from '../kyc/kyc.service.js';
import { profileService } from './profile.service.js';

export const profileController = {
  async getProfile(req: Request, res: Response): Promise<void> {
    const user = await profileService.getProfile(req.auth!.userId);
    res.status(200).json({ success: true, data: { user } });
  },

  async completeOnboarding(req: Request, res: Response): Promise<void> {
    const user = await profileService.completeOnboarding(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data: { user } });
  },

  async createMediaUploadSignature(req: Request, res: Response): Promise<void> {
    const signaturePayload = await profileService.createMediaUploadSignature(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data: signaturePayload });
  },

  async saveMediaAndPrompts(req: Request, res: Response): Promise<void> {
    const user = await profileService.saveMediaAndPrompts(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data: { user } });
  },

  async createVerificationChallenge(req: Request, res: Response): Promise<void> {
    const challenge = await profileService.createVerificationChallenge(
      req.auth!.userId
    );
    res.status(200).json({ success: true, data: challenge });
  },

  async submitVerification(req: Request, res: Response): Promise<void> {
    const result = await profileService.submitVerification(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data: result });
  },

  async getProfilePreview(req: Request, res: Response): Promise<void> {
    const preview = await profileService.getProfilePreview(req.auth!.userId);
    res.status(200).json({ success: true, data: preview });
  },

  async completePermissions(req: Request, res: Response): Promise<void> {
    const result = await profileService.completePermissionsAndOnboarding(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data: result });
  },

  async editProfile(req: Request, res: Response): Promise<void> {
    const user = await profileService.editProfile(req.auth!.userId, req.body);
    res.status(200).json({ success: true, data: { user } });
  },

  async submitKyc(req: Request, res: Response): Promise<void> {
    const record = await kycVerificationService.submitKyc(
      req.auth!.userId,
      req.body.docType
    );
    res.status(200).json({
      success: true,
      data: {
        docType: record.docType,
        result: record.result,
        reviewedAt: record.reviewedAt.toISOString(),
      },
    });
  },
};
