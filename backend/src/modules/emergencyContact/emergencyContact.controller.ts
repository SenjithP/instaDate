import type { Request, Response } from 'express';
import { emergencyContactService } from './emergencyContact.service.js';

export const emergencyContactController = {
  async getContact(req: Request, res: Response): Promise<void> {
    const data = await emergencyContactService.getContact(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async saveContact(req: Request, res: Response): Promise<void> {
    const data = await emergencyContactService.saveContact(
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async confirmConsent(req: Request, res: Response): Promise<void> {
    const token = req.params.token as string;
    const data = await emergencyContactService.confirmConsent(token);
    res.status(200).json({ success: true, data });
  },
};
