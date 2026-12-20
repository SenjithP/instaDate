import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { supportRepository } from './support.repository.js';

const createTicketSchema = z.object({
  category: z.enum(['AGE_RESTRICTION', 'ACCOUNT_ACCESS', 'SAFETY', 'OTHER']),
  contactEmail: z.string().trim().email('Please enter a valid email address'),
  message: z
    .string()
    .trim()
    .min(10, 'Please describe your issue in at least 10 characters')
    .max(2000, 'Message must be 2000 characters or fewer'),
});

export function createSupportRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.post(
    '/tickets',
    validate({ body: createTicketSchema }),
    asyncHandler(async (req: Request, res: Response) => {
      const ticket = await supportRepository.createTicket({
        userId: req.auth!.userId,
        category: req.body.category,
        contactEmail: req.body.contactEmail,
        message: req.body.message,
      });

      res.status(201).json({
        success: true,
        data: {
          ticket: {
            id: ticket.id,
            category: ticket.category,
            contactEmail: ticket.contactEmail,
            status: ticket.status,
            createdAt: ticket.createdAt.toISOString(),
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
            status: t.status,
            createdAt: t.createdAt.toISOString(),
          })),
        },
      });
    })
  );

  return router;
}
