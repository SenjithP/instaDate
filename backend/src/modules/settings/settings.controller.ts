import type { Request, Response } from 'express';
import { settingsService } from './settings.service.js';

export const settingsController = {
  async getSettings(req: Request, res: Response): Promise<void> {
    const data = await settingsService.getSettings(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async updateSettings(req: Request, res: Response): Promise<void> {
    const data = await settingsService.updateSettings(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async deleteAccount(req: Request, res: Response): Promise<void> {
    const exitReason =
      typeof req.body?.exitReason === 'string'
        ? req.body.exitReason
        : undefined;
    const data = await settingsService.deleteAccount(
      req.auth!.userId,
      exitReason
    );
    res.status(200).json({ success: true, data });
  },
};
