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

  async cleanupAbandonedMedia(req: Request, res: Response): Promise<void> {
    const result = await profileService.cleanupAbandonedMedia(
      req.auth!.userId,
      req.body.publicIds
    );
    res.status(200).json({ success: true, data: result });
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

  async acceptCommunityRules(req: Request, res: Response): Promise<void> {
    const data = await profileService.acceptCommunityRules(
      req.auth!.userId,
      req.body.accepted
    );
    res.status(200).json({ success: true, data });
  },

  async createKycSession(req: Request, res: Response): Promise<void> {
    const session = await kycVerificationService.startAgeVerificationSession({
      userId: req.auth!.userId,
      docType: req.body.docType,
      method: req.body.method,
      imageBase64: req.body.imageBase64,
      consentAccepted: req.body.consentAccepted,
    });
    res.status(200).json({ success: true, data: session });
  },

  async listPendingVerifications(_req: Request, res: Response): Promise<void> {
    const items = await kycVerificationService.listPendingAgeVerifications();
    res.status(200).json({ success: true, data: { items } });
  },

  async reviewPendingVerification(req: Request, res: Response): Promise<void> {
    const result = await kycVerificationService.reviewPendingAgeVerification(
      String(req.params.recordId),
      req.body
    );
    res.status(200).json({ success: true, data: result });
  },

  async getVerificationStatus(req: Request, res: Response): Promise<void> {
    const status = await profileService.getVerificationStatus(req.auth!.userId);
    res.status(200).json({ success: true, data: status });
  },

  async createAppealEvidenceSignature(req: Request, res: Response): Promise<void> {
    const signature = await profileService.createAppealEvidenceUploadSignature(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data: signature });
  },

  async submitVerificationAppeal(req: Request, res: Response): Promise<void> {
    const result = await profileService.submitVerificationAppeal(
      req.auth!.userId,
      req.body
    );
    res.status(201).json({ success: true, data: result });
  },

  async reviewVerificationAppeal(req: Request, res: Response): Promise<void> {
    const result = await profileService.reviewVerificationAppeal(
      String(req.params.recordId),
      req.body
    );
    res.status(200).json({ success: true, data: result });
  },

  async completeVerifiedOnboarding(req: Request, res: Response): Promise<void> {
    const result = await profileService.completeVerifiedOnboarding(
      req.auth!.userId
    );
    res.status(200).json({ success: true, data: result });
  },

  async updateIntentions(req: Request, res: Response): Promise<void> {
    const user = await profileService.updateIntentions(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data: { user } });
  },

  async updateRelationshipPreferences(
    req: Request,
    res: Response
  ): Promise<void> {
    const user = await profileService.updateRelationshipPreferences(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data: { user } });
  },
};
