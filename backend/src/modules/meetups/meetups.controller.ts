import type { Request, Response } from 'express';
import { meetupsService } from './meetups.service.js';

export const meetupsController = {
  async suggest(_req: Request, res: Response): Promise<void> {
    res.status(410).json({
      success: false,
      error: {
        code: 'WORKFLOW_CONSOLIDATED',
        message:
          'Meetup venue suggestion has been consolidated into GET /api/v1/dates/spots.',
      },
    });
  },

  async confirm(_req: Request, res: Response): Promise<void> {
    res.status(410).json({
      success: false,
      error: {
        code: 'WORKFLOW_CONSOLIDATED',
        message:
          'Meetup confirmation has been consolidated into /api/v1/dates/invite and /api/v1/dates/:dateId/respond.',
      },
    });
  },

  async getActiveDateMode(req: Request, res: Response): Promise<void> {
    const data = await meetupsService.getActiveDateModeForUser(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async startDateModeForDate(req: Request, res: Response): Promise<void> {
    const data = await meetupsService.startDateModeForDate(
      String(req.params.dateId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async getByMatchId(req: Request, res: Response): Promise<void> {
    const data = await meetupsService.getByMatchId(
      String(req.params.matchId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async getById(req: Request, res: Response): Promise<void> {
    const data = await meetupsService.getMeetup(
      String(req.params.meetupId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async startDateMode(req: Request, res: Response): Promise<void> {
    const data = await meetupsService.startDateMode(
      String(req.params.meetupId),
      req.auth!.userId
    );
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
