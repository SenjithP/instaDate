import { timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import { getEmailProvider } from '../auth/providers/email.provider.js';
import { supportRepository } from './support.repository.js';

function requireSupportModeratorSecret(req: Request, _res: Response, next: NextFunction): void {
  const configured = process.env.MODERATOR_API_SECRET ?? env.MODERATOR_API_SECRET;
  if (!configured || configured.trim().length < 8) {
    next(
      new ServiceUnavailableError(
        'Support moderator endpoint is not configured',
        'MODERATOR_UNCONFIGURED'
      )
    );
    return;
  }
  const provided = req.header('x-moderator-secret') ?? '';
  const a = Buffer.from(configured.trim(), 'utf8');
  const b = Buffer.from(provided.trim(), 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    next(new ForbiddenError('Invalid moderator credentials', 'FORBIDDEN'));
    return;
  }
  next();
}

const updateStatusSchema = z.object({
  status: z.enum(['IN_REVIEW', 'IN_PROGRESS', 'RESOLVED']),
  resolutionNote: z.string().trim().max(1000).optional(),
});

const createTicketSchema = z.object({
  category: z.enum(['AGE_RESTRICTION', 'ACCOUNT_ACCESS', 'SAFETY', 'OTHER']),
  contactEmail: z.string().trim().email('Please enter a valid email address'),
  message: z
    .string()
    .trim()
    .min(10, 'Please describe your issue in at least 10 characters')
    .max(2000, 'Message must be 2000 characters or fewer'),
  clientSubmissionId: z.string().trim().min(4).max(128).optional(),
});

export function createSupportRouter(): Router {
  const router = Router();

  router.patch(
    '/tickets/:ticketId/status',
    requireSupportModeratorSecret,
    validate({ body: updateStatusSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const updated = await supportRepository.updateTicketStatus(
        String(req.params.ticketId),
        req.body.status,
        req.body.resolutionNote
      );
      if (!updated) {
        throw new NotFoundError('Support ticket not found', 'TICKET_NOT_FOUND');
      }
      let emailNotified = false;
      try {
        await getEmailProvider().sendSupportTicketUpdateEmail({
          to: updated.contactEmail,
          ticketId: updated.id,
          status: updated.status,
          category: updated.category,
          ...(updated.resolutionNote ? { note: updated.resolutionNote } : {}),
        });
        emailNotified = true;
      } catch {
        // Non-blocking if email delivery is unavailable
      }
      res.status(200).json({
        success: true,
        data: {
          emailNotified,
          ticket: {
            id: updated.id,
            category: updated.category,
            contactEmail: updated.contactEmail,
            message: updated.message,
            status: updated.status,
            ...(updated.resolutionNote ? { resolutionNote: updated.resolutionNote } : {}),
            ...(updated.statusUpdatedAt
              ? { statusUpdatedAt: updated.statusUpdatedAt.toISOString() }
              : {}),
            createdAt: updated.createdAt.toISOString(),
            updatedAt: updated.updatedAt.toISOString(),
          },
        },
      });
    })
  );

  router.use(authGuard);

  router.post(
    '/tickets',
    validate({ body: createTicketSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const { ticket, deduplicated } = await supportRepository.createTicketIdempotent({
        userId: req.auth!.userId,
        category: req.body.category,
        contactEmail: req.body.contactEmail,
        message: req.body.message,
        ...(req.body.clientSubmissionId
          ? { clientSubmissionId: req.body.clientSubmissionId }
          : {}),
      });

      res.status(deduplicated ? 200 : 201).json({
        success: true,
        data: {
          deduplicated,
          ticket: {
            id: ticket.id,
            category: ticket.category,
            contactEmail: ticket.contactEmail,
            message: ticket.message,
            status: ticket.status,
            createdAt: ticket.createdAt.toISOString(),
            updatedAt: ticket.updatedAt.toISOString(),
          },
        },
      });
    })
  );

  router.get(
    '/tickets',
    asyncHandler(async (req: Request, res: Response) => {
      const tickets = await supportRepository.listByUserId(req.auth!.userId);
      res.status(200).json({
        success: true,
        data: {
          tickets: tickets.map((t) => ({
            id: t.id,
            category: t.category,
            contactEmail: t.contactEmail,
            message: t.message,
            status: t.status,
            createdAt: t.createdAt.toISOString(),
            updatedAt: t.updatedAt.toISOString(),
          })),
        },
      });
    })
  );

  router.get(
    '/tickets/:ticketId',
    asyncHandler(async (req: Request, res: Response) => {
      const ticket = await supportRepository.findByIdForUser(
        String(req.params.ticketId),
        req.auth!.userId
      );
      if (!ticket) {
        throw new NotFoundError('Support ticket not found', 'TICKET_NOT_FOUND');
      }
      res.status(200).json({
        success: true,
        data: {
          ticket: {
            id: ticket.id,
            category: ticket.category,
            contactEmail: ticket.contactEmail,
            message: ticket.message,
            status: ticket.status,
            createdAt: ticket.createdAt.toISOString(),
            updatedAt: ticket.updatedAt.toISOString(),
          },
        },
      });
    })
  );

  return router;
}
