import type { Request, Response } from 'express';
import { premiumService } from './premium.service.js';

export const premiumController = {
  async getLikes(req: Request, res: Response): Promise<void> {
    const data = await premiumService.getLikes(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async getStatus(req: Request, res: Response): Promise<void> {
    const data = await premiumService.getStatus(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async subscribe(req: Request, res: Response): Promise<void> {
    const data = await premiumService.subscribe(req.auth!.userId, req.body.plan);
    res.status(200).json({ success: true, data });
  },

  async activateBoost(req: Request, res: Response): Promise<void> {
    const data = await premiumService.activateBoost(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },
};
