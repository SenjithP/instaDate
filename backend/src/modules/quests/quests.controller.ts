import type { Request, Response } from 'express';
import { questsService } from './quests.service.js';

export const questsController = {
  async createQuest(req: Request, res: Response): Promise<void> {
    const data = await questsService.createQuest(req.body);
    res.status(201).json({ success: true, data });
  },

  async getQuest(req: Request, res: Response): Promise<void> {
    const questId = req.params.id as string;
    const data = await questsService.getQuest(questId);
    res.status(200).json({ success: true, data });
  },

  async getActiveQuestByCategory(req: Request, res: Response): Promise<void> {
    const category = req.params.category as string;
    const data = await questsService.getActiveQuestByCategory(category);
    res.status(200).json({ success: true, data });
  },

  async completeCheckpoint(req: Request, res: Response): Promise<void> {
    const questId = req.params.id as string;
    const checkpointIndex = Number(req.params.checkpointIndex);
    const data = await questsService.completeCheckpoint(questId, checkpointIndex);
    res.status(200).json({ success: true, data });
  },
};