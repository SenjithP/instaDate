import type { Request, Response } from 'express';
import { matchesService } from './matches.service.js';

export const matchesController = {
  async listMatches(req: Request, res: Response): Promise<void> {
    const data = await matchesService.listMatches(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async unmatch(req: Request, res: Response): Promise<void> {
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim()
        : undefined;
    const data = await matchesService.unmatch(
      String(req.params.matchId),
      req.auth!.userId,
      reason
    );
    res.status(200).json({ success: true, data });
  },

  async getLocationConsent(req: Request, res: Response): Promise<void> {
    const data = await matchesService.getLocationConsent(
      String(req.params.matchId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async updateLocationConsent(req: Request, res: Response): Promise<void> {
    const data = await matchesService.updateLocationConsent(
      String(req.params.matchId),
      req.auth!.userId,
      Boolean(req.body.enabled),
      req.body.durationMinutes
    );
    res.status(200).json({ success: true, data });
  },
};
