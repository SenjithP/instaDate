import type { Request, Response } from 'express';
import { safetyService } from './safety.service.js';

export const safetyController = {
  async listTrustedContacts(req: Request, res: Response): Promise<void> {
    const data = await safetyService.listTrustedContacts(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async addTrustedContact(req: Request, res: Response): Promise<void> {
    const data = await safetyService.addTrustedContact(req.auth!.userId, req.body);
    res.status(201).json({ success: true, data });
  },

  async deleteTrustedContact(req: Request, res: Response): Promise<void> {
    const contactId = req.params.contactId as string;
    const data = await safetyService.deleteTrustedContact(
      req.auth!.userId,
      contactId
    );
    res.status(200).json({ success: true, data });
  },

  async shareDate(req: Request, res: Response): Promise<void> {
    const data = await safetyService.shareDatePlan(req.auth!.userId, req.body);
    res.status(201).json({ success: true, data });
  },

  async triggerSos(req: Request, res: Response): Promise<void> {
    const data = await safetyService.triggerSos(req.auth!.userId, req.body);
    res.status(200).json({ success: true, data });
  },

  async reportBlock(req: Request, res: Response): Promise<void> {
    const data = await safetyService.reportAndBlock(req.auth!.userId, req.body);
    res.status(200).json({ success: true, data });
  },

  async listBlocked(req: Request, res: Response): Promise<void> {
    const data = await safetyService.listBlocked(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async unblock(req: Request, res: Response): Promise<void> {
    const targetUserId = req.params.targetUserId as string;
    const data = await safetyService.unblock(req.auth!.userId, targetUserId);
    res.status(200).json({ success: true, data });
  },
};
