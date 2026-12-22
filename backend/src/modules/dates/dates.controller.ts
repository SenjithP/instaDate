import type { Request, Response } from 'express';
import { datesService } from './dates.service.js';

export const datesController = {
  async getSpots(req: Request, res: Response): Promise<void> {
    const matchId = req.query.matchId as string;
    const activity =
      typeof req.query.activity === 'string' ? req.query.activity : undefined;
    const data = await datesService.getSuggestedSpots(
      req.auth!.userId,
      matchId,
      activity
    );
    res.status(200).json({ success: true, data });
  },

  async getUpcomingDates(req: Request, res: Response): Promise<void> {
    const data = await datesService.getUpcomingDates(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async getDateHistory(req: Request, res: Response): Promise<void> {
    const data = await datesService.getDateHistory(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async getDateDetails(req: Request, res: Response): Promise<void> {
    const dateId = req.params.dateId as string;
    const data = await datesService.getDateDetails(req.auth!.userId, dateId);
    res.status(200).json({ success: true, data });
  },

  async cancelDate(req: Request, res: Response): Promise<void> {
    const dateId = req.params.dateId as string;
    const data = await datesService.cancelDate(req.auth!.userId, dateId);
    res.status(200).json({ success: true, data });
  },

  async createInvite(req: Request, res: Response): Promise<void> {
    const dateInvite = await datesService.createInvite(
      req.auth!.userId,
      req.body
    );
    res.status(201).json({ success: true, data: { dateInvite } });
  },

  async respond(req: Request, res: Response): Promise<void> {
    const dateId = req.params.dateId as string;
    const data = await datesService.respondToInvite(
      req.auth!.userId,
      dateId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async checkIn(req: Request, res: Response): Promise<void> {
    const dateId = req.params.dateId as string;
    const data = await datesService.checkIn(
      req.auth!.userId,
      dateId,
      req.body.status
    );
    res.status(200).json({ success: true, data });
  },

  async submitFeedback(req: Request, res: Response): Promise<void> {
    const dateId = req.params.dateId as string;
    const data = await datesService.submitFeedback(
      req.auth!.userId,
      dateId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async updateArrivalStatus(req: Request, res: Response): Promise<void> {
    const dateId = req.params.dateId as string;
    const { status } = req.body as { status: 'NONE' | 'EN_ROUTE' | 'ARRIVED' | 'CANCELLED' };
    const data = await datesService.updateArrivalStatus(
      req.auth!.userId,
      dateId,
      { status }
    );
    res.status(200).json({ success: true, data });
  },

  async getDirections(req: Request, res: Response): Promise<void> {
    const dateId = req.params.dateId as string;
    const originLat = Number(req.query.originLat);
    const originLng = Number(req.query.originLng);
    const travelMode = req.query.travelMode as
      | 'DRIVING'
      | 'WALKING'
      | 'TRANSIT'
      | 'BICYCLING'
      | undefined;
    const arrivalTime = req.query.arrivalTime as string | undefined;
    const data = await datesService.getDirections(req.auth!.userId, dateId, {
      originLat,
      originLng,
      ...(travelMode ? { travelMode } : {}),
      ...(arrivalTime ? { arrivalTime } : {}),
    });
    res.status(200).json({ success: true, data });
  },
};
