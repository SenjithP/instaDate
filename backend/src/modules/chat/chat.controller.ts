import type { Request, Response } from 'express';
import { chatService } from './chat.service.js';

export const chatController = {
  async listChats(req: Request, res: Response): Promise<void> {
    const data = await chatService.listChats(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async getMessages(req: Request, res: Response): Promise<void> {
    const matchId = req.params.matchId as string;
    const { cursor, limit } = req.query as unknown as {
      cursor?: string;
      limit: number;
    };
    const data = await chatService.getMessages(req.auth!.userId, matchId, {
      ...(cursor ? { cursor } : {}),
      limit,
    });
    res.status(200).json({ success: true, data });
  },

  async sendMessage(req: Request, res: Response): Promise<void> {
    const matchId = req.params.matchId as string;
    const message = await chatService.sendMessage(
      req.auth!.userId,
      matchId,
      req.body.text,
      req.body.clientMessageId
    );
    res.status(201).json({ success: true, data: { message } });
  },
};
