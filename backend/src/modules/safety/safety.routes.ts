import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { safetyController } from './safety.controller.js';
import {
  addTrustedContactSchema,
  updateTrustedContactSchema,
  reportBlockSchema,
  reportSchema,
  blockSchema,
  shareDateSchema,
  sosSchema,
} from './safety.schemas.js';

export function createSafetyRouter(): Router {
  const router = Router();
  router.get(
    '/trusted-contacts/confirm/:token',
    asyncHandler(safetyController.confirmTrustedContact)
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
