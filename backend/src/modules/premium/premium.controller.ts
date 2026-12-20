import type { Request, Response } from 'express';
import { GoneError } from '../../utils/errors.js';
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

  async subscribe(_req: Request, _res: Response): Promise<void> {
    throw new GoneError('Paid subscriptions are out of scope for Release 1', 'OUT_OF_SCOPE_R1');
  },

  async activateBoost(_req: Request, _res: Response): Promise<void> {
    throw new GoneError('Paid boosts are out of scope for Release 1', 'OUT_OF_SCOPE_R1');
  },
};
