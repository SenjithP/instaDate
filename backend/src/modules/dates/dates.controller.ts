import type { Request, Response } from 'express';
import { datesService } from './dates.service.js';

export const datesController = {
  async getSpots(req: Request, res: Response): Promise<void> {
    const matchId = req.query.matchId as string;
    const data = await datesService.getSuggestedSpots(req.auth!.userId, matchId);
    res.status(200).json({ success: true, data });
  },

  async createInvite(req: Request, res: Response): Promise<void> {
    const dateInvite = await datesService.createInvite(
      req.auth!.userId,
      req.body
    );
    res.status(201).json({ success: true, data: { dateInvite } });
  },

  async respond(req: Request, res: Response): Promise<void> {
    const dateId = req.params.dateId as string;
    const data = await datesService.respondToInvite(
      req.auth!.userId,
      dateId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async checkIn(req: Request, res: Response): Promise<void> {
    const dateId = req.params.dateId as string;
    const data = await datesService.checkIn(
      req.auth!.userId,
      dateId,
      req.body.status
    );
    res.status(200).json({ success: true, data });
  },

  async submitFeedback(req: Request, res: Response): Promise<void> {
    const dateId = req.params.dateId as string;
    const data = await datesService.submitFeedback(
      req.auth!.userId,
      dateId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },
};
