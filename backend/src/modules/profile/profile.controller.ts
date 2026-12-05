import type { Request, Response } from 'express';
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
};
