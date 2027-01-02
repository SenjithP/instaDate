import type { Request, Response } from 'express';
import { gamesService } from './games.service.js';

export const gamesController = {
  async listCatalog(_req: Request, res: Response): Promise<void> {
    const data = await gamesService.listCatalog();
    res.status(200).json({ success: true, data });
  },

  async getCatalogGame(req: Request, res: Response): Promise<void> {
    const data = await gamesService.getCatalogGame(String(req.params.gameId));
    res.status(200).json({ success: true, data });
  },

  async getActiveRecovery(req: Request, res: Response): Promise<void> {
    const data = await gamesService.getActiveRecovery(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async createInvitation(req: Request, res: Response): Promise<void> {
    const data = await gamesService.createInvitation(req.auth!.userId, req.body);
    res.status(data.created ? 201 : 200).json({
      success: true,
      data: { invitation: data.invitation },
    });
  },

  async getInvitation(req: Request, res: Response): Promise<void> {
    const data = await gamesService.getInvitation(
      String(req.params.invitationId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async respondInvitation(req: Request, res: Response): Promise<void> {
    const data = await gamesService.respondInvitation(
      String(req.params.invitationId),
      req.auth!.userId,
      req.body.action
    );
    res.status(200).json({ success: true, data });
  },

  async createGameSession(req: Request, res: Response): Promise<void> {
    const data = await gamesService.createGameSession(
      req.auth!.userId,
      req.body
    );
    res.status(201).json({ success: true, data });
  },

  async joinGameSession(req: Request, res: Response): Promise<void> {
    const data = await gamesService.joinGameSession(
      String(req.params.sessionId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async leaveGameSession(req: Request, res: Response): Promise<void> {
    const data = await gamesService.leaveGameSession(
      String(req.params.sessionId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async getSessionStatus(req: Request, res: Response): Promise<void> {
    const data = await gamesService.getSessionStatus(
      String(req.params.sessionId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async makeMove(req: Request, res: Response): Promise<void> {
    const data = await gamesService.makeMove(
      String(req.params.sessionId),
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async answerQuestion(req: Request, res: Response): Promise<void> {
    const data = await gamesService.answerQuestion(
      String(req.params.sessionId),
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async getSessionParticipants(req: Request, res: Response): Promise<void> {
    const data = await gamesService.getSessionParticipants(
      String(req.params.sessionId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async setReady(req: Request, res: Response): Promise<void> {
    const data = await gamesService.setReady(
      String(req.params.sessionId),
      req.auth!.userId,
      Boolean(req.body?.ready ?? true),
      typeof req.body?.selectedPower === 'string'
        ? req.body.selectedPower
        : undefined
    );
    res.status(200).json({ success: true, data });
  },

  async pauseGameSession(req: Request, res: Response): Promise<void> {
    const data = await gamesService.pauseGameSession(
      String(req.params.sessionId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async resumeGameSession(req: Request, res: Response): Promise<void> {
    const data = await gamesService.resumeGameSession(
      String(req.params.sessionId),
      req.auth!.userId
    );
    res.status(200).json({ success: true, data });
  },

  async completeGameSession(req: Request, res: Response): Promise<void> {
    const data = await gamesService.completeGameSession(
      String(req.params.sessionId),
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async rematchGameSession(req: Request, res: Response): Promise<void> {
    const data = await gamesService.rematchGameSession(
      String(req.params.sessionId),
      req.auth!.userId,
      Boolean(req.body.accept)
    );
    res.status(200).json({ success: true, data });
  },

  async recordHighlightConsent(req: Request, res: Response): Promise<void> {
    const data = await gamesService.recordHighlightConsent(
      String(req.params.sessionId),
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async sendPostMatchReaction(req: Request, res: Response): Promise<void> {
    const data = await gamesService.sendPostMatchReaction(
      String(req.params.sessionId),
      req.auth!.userId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },
};