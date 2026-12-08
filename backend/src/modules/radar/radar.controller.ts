import type { Request, Response } from 'express';
import { z } from 'zod';
import { radarService } from './radar.service.js';

export const locationUpdateSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const radarController = {
  async updateLocation(req: Request, res: Response): Promise<void> {
    const data = await radarService.updateLocation(req.auth!.userId, req.body);
    res.status(200).json({ success: true, data });
  },

  async getNearby(req: Request, res: Response): Promise<void> {
    const data = await radarService.getNearbyUsers(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },
};
