import type { Request, Response } from 'express';
import { sosService } from './sos.service.js';

export const sosController = {
  async trigger(req: Request, res: Response): Promise<void> {
    const data = await sosService.trigger(req.auth!.userId, req.body);
    res.status(201).json({ success: true, data });
  },

  async retry(req: Request, res: Response): Promise<void> {
    const data = await sosService.retry(req.auth!.userId, String(req.params.id));
    res.status(200).json({ success: true, data });
  },

  async updateLocation(req: Request, res: Response): Promise<void> {
    const data = await sosService.updateLocation(
      String(req.params.id),
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async getActive(req: Request, res: Response): Promise<void> {
    const source =
      req.query.source === 'SAFETY_CENTER' || req.query.source === 'DATE_MODE'
        ? req.query.source
        : undefined;
    const data = await sosService.getActiveForUser(req.auth!.userId, source);
    res.status(200).json({ success: true, data });
  },

  async cancel(req: Request, res: Response): Promise<void> {
    const data = await sosService.cancel(req.auth!.userId, req.body ?? {});
    res.status(200).json({ success: true, data });
  },

  async renderLiveTracking(req: Request, res: Response): Promise<void> {
    const { statusCode, html } = await sosService.renderLiveTrackingHtml(
      String(req.params.token)
    );
    res.status(statusCode).type('html').send(html);
  },
};
