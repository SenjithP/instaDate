import type { Request, Response } from 'express';
import { discoveryService } from './discovery.service.js';

export const discoveryController = {
  async start(req: Request, res: Response): Promise<void> {
    const data = await discoveryService.start(req.auth!.userId, req.body);
    res.status(200).json({ success: true, data });
  },

  async extend(req: Request, res: Response): Promise<void> {
    const data = await discoveryService.extend(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async stop(req: Request, res: Response): Promise<void> {
    const data = await discoveryService.stop(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async getStatus(req: Request, res: Response): Promise<void> {
    const data = await discoveryService.getStatus(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async notifyMe(req: Request, res: Response): Promise<void> {
    const enabled =
      typeof req.body?.enabled === 'boolean' ? req.body.enabled : true;
    const data = await discoveryService.notifyMe(req.auth!.userId, enabled);
    res.status(200).json({ success: true, data });
  },
};
