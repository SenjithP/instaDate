import type { Request, Response } from 'express';
import { gamesService } from './games.service.js';

export const gamesController = {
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
    await gamesService.leaveGameSession(
      String(req.params.sessionId),
      req.auth!.userId
    );
    res.status(200).json({ success: true });
  },

  async getSessionStatus(req: Request, res: Response): Promise<void> {
    const data = await gamesService.getSessionStatus(
      String(req.params.sessionId)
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
      String(req.params.sessionId)
    );
    res.status(200).json({ success: true, data });
  },
};