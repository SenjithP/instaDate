import type { Request, Response } from 'express';
import { billingService } from './billing.service.js';

export const billingController = {
  async createTransaction(req: Request, res: Response): Promise<void> {
    const data = await billingService.createTransaction({
      ...req.body,
      userId: req.auth!.userId,
    });
    res.status(201).json({ success: true, data });
  },
};