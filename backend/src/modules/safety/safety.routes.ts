import { timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { env, isConfiguredSecret } from '../../config/env.js';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ForbiddenError, ServiceUnavailableError } from '../../utils/errors.js';
import { safetyController } from './safety.controller.js';
import {
  addTrustedContactSchema,
  updateTrustedContactSchema,
  reportBlockSchema,
  reportSchema,
  blockSchema,
  shareDateSchema,
  sosSchema,
  evidenceSignatureSchema,
  moderationReviewSchema,
  submitAppealSchema,
  decideAppealSchema,
} from './safety.schemas.js';

function requireModeratorSecret(req: Request, _res: Response, next: NextFunction): void {
  const configured = process.env.MODERATOR_API_SECRET ?? env.MODERATOR_API_SECRET;
  if (!isConfiguredSecret(configured)) {
    next(
      new ServiceUnavailableError(
        'Moderator review endpoint is not configured',
        'MODERATOR_UNCONFIGURED'
      )
    );
    return;
  }
  const provided = req.header('x-moderator-secret') ?? '';
  const a = Buffer.from(configured!.trim(), 'utf8');
  const b = Buffer.from(provided.trim(), 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    next(new ForbiddenError('Invalid moderator credentials', 'FORBIDDEN'));
    return;
  }
  next();
}

export function createSafetyRouter(): Router {
  const router = Router();
  router.get(
    '/trusted-contacts/confirm/:token',
    asyncHandler(safetyController.confirmTrustedContact)
  );

  // Moderator-only endpoints (authenticated via x-moderator-secret)
  router.get(
    '/moderation/reports',
    requireModeratorSecret,
    asyncHandler(safetyController.listModerationQueue)
  );
  router.patch(
    '/moderation/reports/:reportId',
    requireModeratorSecret,
    validate({ body: moderationReviewSchema }),
    asyncHandler(safetyController.reviewModerationReport)
  );
  router.get(
    '/moderation/appeals',
    requireModeratorSecret,
    asyncHandler(safetyController.listModerationAppeals)
  );
  router.get(
    '/moderation/appeals/:appealId',
    requireModeratorSecret,
    asyncHandler(safetyController.getModerationAppeal)
  );
  router.patch(
    '/moderation/appeals/:appealId',
    requireModeratorSecret,
    validate({ body: decideAppealSchema }),
    asyncHandler(safetyController.decideAppeal)
  );

  router.use(authGuard);

  router.get(
    '/trusted-contacts',
    asyncHandler(safetyController.listTrustedContacts)
  );
  router.post(
    '/trusted-contacts',
    validate({ body: addTrustedContactSchema }),
    asyncHandler(safetyController.addTrustedContact)
  );
  router.patch(
    '/trusted-contacts/:contactId',
    validate({ body: updateTrustedContactSchema }),
    asyncHandler(safetyController.updateTrustedContact)
  );
  router.post(
    '/trusted-contacts/:contactId/resend-opt-in',
    asyncHandler(safetyController.resendTrustedContactOptIn)
  );
  router.delete(
    '/trusted-contacts/:contactId',
    asyncHandler(safetyController.deleteTrustedContact)
  );

  router.post(
    '/share-date',
    validate({ body: shareDateSchema }),
    asyncHandler(safetyController.shareDate)
  );
  router.get(
    '/share-date/active/:matchId',
    asyncHandler(safetyController.listActiveShareDates)
  );
  router.get(
    '/share-date/:shareId',
    asyncHandler(safetyController.getShareDate)
  );
  router.delete(
    '/share-date/:shareId',
    asyncHandler(safetyController.revokeShareDate)
  );

  router.post(
    '/sos',
    validate({ body: sosSchema }),
    asyncHandler(safetyController.triggerSos)
  );

  // Legacy endpoint - kept for backward compatibility
  router.post(
    '/report-block',
    validate({ body: reportBlockSchema }),
    asyncHandler(safetyController.reportBlock)
  );

  // New independent endpoints
  router.post(
    '/report',
    validate({ body: reportSchema }),
    asyncHandler(safetyController.report)
  );
  router.get('/reports', asyncHandler(safetyController.listMyReports));
  router.post(
    '/evidence/upload-signature',
    validate({ body: evidenceSignatureSchema }),
    asyncHandler(safetyController.createEvidenceUploadSignature)
  );
  router.get('/moderation-actions', asyncHandler(safetyController.listModerationActions));
  router.post(
    '/appeals',
    validate({ body: submitAppealSchema }),
    asyncHandler(safetyController.submitAppeal)
  );
  router.get('/appeals', asyncHandler(safetyController.listMyAppeals));

  router.post(
    '/block',
    validate({ body: blockSchema }),
    asyncHandler(safetyController.block)
  );

  router.get('/blocked', asyncHandler(safetyController.listBlocked));
  router.delete(
    '/blocked/:targetUserId',
    asyncHandler(safetyController.unblock)
  );

  return router;
}
