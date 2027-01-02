import type { Request, Response } from 'express';
import { questsService } from './quests.service.js';

export const questsController = {
  async createQuest(req: Request, res: Response): Promise<void> {
    const data = await questsService.createQuest(req.body);
    res.status(201).json({ success: true, data });
  },

  async getQuest(req: Request, res: Response): Promise<void> {
    const questId = req.params.id as string;
    const data = await questsService.getQuest(questId, req.auth?.userId);
    res.status(200).json({ success: true, data });
  },

  async getActiveQuestByCategory(req: Request, res: Response): Promise<void> {
    const category = ((req.params.category as string | undefined) ??
      (req.query.category as string | undefined) ??
      '')
      .trim();
    const data = await questsService.getActiveQuestByCategory(category);
    res.status(200).json({ success: true, data });
  },

  async completeCheckpoint(req: Request, res: Response): Promise<void> {
    const questId = req.params.id as string;
    const checkpointIndex = Number(req.params.checkpointIndex);
    const data = await questsService.completeCheckpoint(
      questId,
      req.auth!.userId,
      checkpointIndex
    );
    res.status(200).json({ success: true, data });
  },

  async reportUnsafeClue(req: Request, res: Response): Promise<void> {
    const data = await questsService.reportUnsafeClue({
      reporterUserId: req.auth!.userId,
      ...req.body,
    });
    res.status(201).json({ success: true, data });
  },

  async recoverUnsafeClue(req: Request, res: Response): Promise<void> {
    const data = await questsService.recoverUnsafeClue({
      userId: req.auth!.userId,
      ...req.body,
    });
    res.status(200).json({ success: true, data });
  },

  async createHunt(req: Request, res: Response): Promise<void> {
    const data = await questsService.createTreasureHunt(req.auth!.userId, req.body);
    res.status(201).json({ success: true, data });
  },

  async listActiveHunts(req: Request, res: Response): Promise<void> {
    const data = await questsService.listActiveTreasureHunts(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async getHunt(req: Request, res: Response): Promise<void> {
    const data = await questsService.getTreasureHunt(
      req.params.huntId as string,
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async respondHunt(req: Request, res: Response): Promise<void> {
    const data = await questsService.respondTreasureHunt(
      req.params.huntId as string,
      req.auth!.userId,
      req.body.action
    );
    res.status(200).json({ success: true, data });
  },

  async proposeHuntArea(req: Request, res: Response): Promise<void> {
    const data = await questsService.proposeHuntArea(
      req.params.huntId as string,
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async approveHuntArea(req: Request, res: Response): Promise<void> {
    const data = await questsService.approveHuntArea(
      req.params.huntId as string,
      req.auth!.userId,
      req.body.approve,
      req.body.expectedRevision
    );
    res.status(200).json({ success: true, data });
  },

  async createHuntClue(req: Request, res: Response): Promise<void> {
    const data = await questsService.createHuntClue(
      req.params.huntId as string,
      req.auth!.userId,
      req.body
    );
    res.status(201).json({ success: true, data });
  },

  async reviewHuntClue(req: Request, res: Response): Promise<void> {
    const data = await questsService.reviewHuntClue(
      req.params.huntId as string,
      req.params.clueId as string,
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async getClueCredentials(req: Request, res: Response): Promise<void> {
    const data = await questsService.getOrRegenerateClueCredentials(
      req.params.huntId as string,
      req.params.clueId as string,
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async verifyHuntCheckpoint(req: Request, res: Response): Promise<void> {
    const data = await questsService.verifyHuntCheckpoint(
      req.params.huntId as string,
      req.params.clueId as string,
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async consentFinalMeetingReveal(req: Request, res: Response): Promise<void> {
    const data = await questsService.consentFinalMeetingReveal(
      req.params.huntId as string,
      req.auth!.userId,
      req.body.consent
    );
    res.status(200).json({ success: true, data });
  },

  async completeHunt(req: Request, res: Response): Promise<void> {
    const data = await questsService.completeTreasureHunt(
      req.params.huntId as string,
      req.auth!.userId,
      req.body.action
    );
    res.status(200).json({ success: true, data });
  },

  async withdrawHunt(req: Request, res: Response): Promise<void> {
    const data = await questsService.withdrawTreasureHunt(
      req.params.huntId as string,
      req.auth!.userId,
      req.body?.reason
    );
    res.status(200).json({ success: true, data });
  },
};