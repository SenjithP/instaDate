import type { Request, Response } from 'express';
import { meetupsService } from './meetups.service.js';

export const meetupsController = {
  async suggest(req: Request, res: Response): Promise<void> {
    const data = await meetupsService.suggest(
      req.auth!.userId,
      req.body.matchId
    );
    res.status(200).json({ success: true, data });
  },

  async confirm(req: Request, res: Response): Promise<void> {
    const data = await meetupsService.confirm(req.auth!.userId, req.body);
    res.status(200).json({ success: true, data });
  },

  async checkin(req: Request, res: Response): Promise<void> {
    const data = await meetupsService.checkin(
      String(req.params.meetupId),
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async end(req: Request, res: Response): Promise<void> {
    const data = await meetupsService.end(
      String(req.params.meetupId),
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },
};
