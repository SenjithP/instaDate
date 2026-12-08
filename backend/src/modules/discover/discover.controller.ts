import type { Request, Response } from 'express';
import { discoverService } from './discover.service.js';
import type { DiscoverQueryInput } from './discover.schemas.js';

export const discoverController = {
  async getFeed(req: Request, res: Response): Promise<void> {
    const result = await discoverService.getFeed(
      req.auth!.userId,
      req.query as unknown as DiscoverQueryInput
    );
    res.status(200).json({ success: true, data: result });
  },

  async updateFilters(req: Request, res: Response): Promise<void> {
    const filters = await discoverService.updateFilters(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data: { filters } });
  },

  async toggleFreeNow(req: Request, res: Response): Promise<void> {
    const status = await discoverService.toggleFreeNow(
      req.auth!.userId,
      req.body.enabled
    );
    res.status(200).json({ success: true, data: status });
  },

  async swipe(req: Request, res: Response): Promise<void> {
    const outcome = await discoverService.swipe(req.auth!.userId, req.body);
    res.status(200).json({ success: true, data: outcome });
  },
};
