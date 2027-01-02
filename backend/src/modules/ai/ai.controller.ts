import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { AiService } from './ai.service.js';

const aiService = new AiService();

export const aiController = {
  async generateResponse(req: Request, res: Response): Promise<void> {
    const { featureType, prompt } = req.body;
    const data = await aiService.generateResponse(
      req.auth!.userId,
      featureType,
      prompt,
      env.AI_PROVIDER
    );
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

  async getConsentStatus(req: Request, res: Response): Promise<void> {
    const data = await aiService.getConsentStatus(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async updateConsent(req: Request, res: Response): Promise<void> {
    const { optedIn, syncPreferences } = req.body as {
      optedIn: boolean;
      syncPreferences?: string[];
    };
    const data = optedIn
      ? await aiService.optInConsent(req.auth!.userId, syncPreferences)
      : await aiService.withdrawConsent(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async optInConsent(req: Request, res: Response): Promise<void> {
    const data = await aiService.optInConsent(
      req.auth!.userId,
      req.body?.syncPreferences
    );
    res.status(200).json({ success: true, data });
  },

  async withdrawConsent(req: Request, res: Response): Promise<void> {
    const data = await aiService.withdrawConsent(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async deleteUserAiData(req: Request, res: Response): Promise<void> {
    await aiService.deleteUserAiData(req.auth!.userId);
    res.status(200).json({ success: true });
  },
};