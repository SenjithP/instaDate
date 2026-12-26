import type { Request, Response } from 'express';
import { AiService } from './ai.service.js';

const aiService = new AiService();

export const aiController = {
  async generateResponse(req: Request, res: Response): Promise<void> {
    const { featureType, prompt, provider } = req.body;
    const data = await aiService.generateResponse(req.auth!.userId, featureType, prompt, provider || 'anthropic');
    res.status(201).json({ success: true, data });
  },

  async getUserInteractions(req: Request, res: Response): Promise<void> {
    const data = await aiService.getUserInteractions(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async getInteraction(req: Request, res: Response): Promise<void> {
    const data = await aiService.getInteraction(req.auth!.userId, String(req.params.interactionId));
    res.status(200).json({ success: true, data });
  },
};