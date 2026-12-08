import type { Request, Response } from 'express';
import { interestsService } from './interests.service.js';

export const interestsController = {
  async sendInterest(req: Request, res: Response): Promise<void> {
    const data = await interestsService.sendInterest(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async respondToInterest(req: Request, res: Response): Promise<void> {
    const data = await interestsService.respondToInterest(
      String(req.params.id),
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },
};
