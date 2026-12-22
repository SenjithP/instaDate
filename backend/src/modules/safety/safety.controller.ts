import type { Request, Response } from 'express';
import { appealService } from './appeal.service.js';
import type { ModerationAppealStatus } from './moderationAppeal.model.js';
import { evidenceService, type EvidenceCategory } from './evidence.service.js';
import { moderationService } from './moderation.service.js';
import { safetyService } from './safety.service.js';
import type { SafetyReportStatus } from './safetyReport.model.js';

export const safetyController = {
  async listTrustedContacts(req: Request, res: Response): Promise<void> {
    const data = await safetyService.listTrustedContacts(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async addTrustedContact(req: Request, res: Response): Promise<void> {
    const data = await safetyService.addTrustedContact(req.auth!.userId, req.body);
    res.status(201).json({ success: true, data });
  },

  async updateTrustedContact(req: Request, res: Response): Promise<void> {
    const contactId = req.params.contactId as string;
    const data = await safetyService.updateTrustedContact(
      req.auth!.userId,
      contactId,
      req.body
    );
    res.status(200).json({ success: true, data });
  },

  async resendTrustedContactOptIn(req: Request, res: Response): Promise<void> {
    const contactId = req.params.contactId as string;
    const data = await safetyService.resendTrustedContactOptIn(
      req.auth!.userId,
      contactId
    );
    res.status(200).json({ success: true, data });
  },

  async confirmTrustedContact(req: Request, res: Response): Promise<void> {
    const token = req.params.token as string;
    const data = await safetyService.confirmTrustedContact(token);
    if (req.headers.accept?.includes('text/html')) {
      res
        .status(200)
        .type('html')
        .send(
          `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Trusted Contact Confirmed</title></head><body style="font-family:system-ui,sans-serif;background:#f0fdf4;color:#14532d;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;"><div style="max-width:420px;text-align:center;background:#fff;padding:24px;border-radius:16px;border:1px solid #bbf7d0;"><h1>Confirmation Saved</h1><p>You have opted in to receive safety alerts from your contact on InstaDate.</p></div></body></html>`
        );
      return;
    }
    res.status(200).json({ success: true, data });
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

  async listActiveShareDates(req: Request, res: Response): Promise<void> {
    const matchId = req.params.matchId as string;
    const data = await safetyService.listActiveShareDatePlans(req.auth!.userId, matchId);
    res.status(200).json({ success: true, data });
  },

  async renderSharedDateHtml(req: Request, res: Response): Promise<void> {
    const shareId = req.params.shareId as string;
    const { statusCode, html } = await safetyService.renderSharedDateHtml(shareId);
    res.status(statusCode).type('html').send(html);
  },

  async getShareDate(req: Request, res: Response): Promise<void> {
    const shareId = req.params.shareId as string;
    const data = await safetyService.getShareDatePlan(shareId);
    res.status(200).json({ success: true, data });
  },

  async revokeShareDate(req: Request, res: Response): Promise<void> {
    const shareId = req.params.shareId as string;
    const data = await safetyService.revokeShareDatePlan(req.auth!.userId, shareId);
    res.status(200).json({ success: true, data });
  },

  async triggerSos(req: Request, res: Response): Promise<void> {
    const data = await safetyService.triggerSos(req.auth!.userId, req.body);
    res.status(200).json({ success: true, data });
  },

  // Legacy endpoint - kept for backward compatibility
  async reportBlock(req: Request, res: Response): Promise<void> {
    const data = await safetyService.reportAndBlock(req.auth!.userId, req.body);
    res.status(200).json({ success: true, data });
  },

  // New independent report endpoint
  async report(req: Request, res: Response): Promise<void> {
    const data = await safetyService.report(req.auth!.userId, req.body);
    res.status(201).json({ success: true, data });
  },

  // New independent block endpoint
  async block(req: Request, res: Response): Promise<void> {
    const data = await safetyService.block(req.auth!.userId, req.body);
    res.status(201).json({ success: true, data });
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

  async createEvidenceUploadSignature(req: Request, res: Response): Promise<void> {
    const category = (req.body?.category as EvidenceCategory) ?? 'safety-evidence';
    const data = evidenceService.createUploadSignature(req.auth!.userId, category);
    res.status(200).json({ success: true, data });
  },

  async listMyReports(req: Request, res: Response): Promise<void> {
    const data = await safetyService.listMyReports(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async listModerationActions(req: Request, res: Response): Promise<void> {
    const data = await safetyService.listModerationActionsAgainstMe(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async listModerationQueue(req: Request, res: Response): Promise<void> {
    const status = req.query.status as SafetyReportStatus | undefined;
    const data = await moderationService.listQueue(status);
    res.status(200).json({ success: true, data });
  },

  async reviewModerationReport(req: Request, res: Response): Promise<void> {
    const reportId = req.params.reportId as string;
    const reviewerId = (req.header('x-moderator-id') ?? 'moderator').trim();
    const data = await moderationService.reviewReport(reviewerId, reportId, req.body);
    res.status(200).json({ success: true, data });
  },

  async submitAppeal(req: Request, res: Response): Promise<void> {
    const data = await appealService.submitAppeal(req.auth!.userId, req.body);
    res.status(201).json({ success: true, data });
  },

  async listMyAppeals(req: Request, res: Response): Promise<void> {
    const data = await appealService.listMyAppeals(req.auth!.userId);
    res.status(200).json({ success: true, data });
  },

  async listModerationAppeals(req: Request, res: Response): Promise<void> {
    const status = req.query.status as ModerationAppealStatus | undefined;
    const overdueOnly = req.query.overdueOnly === 'true';
    const data = await appealService.listModerationAppeals({
      ...(status ? { status } : {}),
      ...(overdueOnly ? { overdueOnly } : {}),
    });
    res.status(200).json({ success: true, data });
  },

  async getModerationAppeal(req: Request, res: Response): Promise<void> {
    const appealId = req.params.appealId as string;
    const data = await appealService.getModerationAppealById(appealId);
    res.status(200).json({ success: true, data });
  },

  async decideAppeal(req: Request, res: Response): Promise<void> {
    const appealId = req.params.appealId as string;
    const reviewerId = (req.header('x-moderator-id') ?? 'moderator').trim();
    const data = await appealService.decideAppeal(reviewerId, appealId, req.body);
    res.status(200).json({ success: true, data });
  },
};
