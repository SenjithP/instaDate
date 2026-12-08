import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { safetyController } from './safety.controller.js';
import {
  addTrustedContactSchema,
  reportBlockSchema,
  shareDateSchema,
  sosSchema,
} from './safety.schemas.js';

export function createSafetyRouter(): Router {
  const router = Router();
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
  router.delete(
    '/trusted-contacts/:contactId',
    asyncHandler(safetyController.deleteTrustedContact)
  );

  router.post(
    '/share-date',
    validate({ body: shareDateSchema }),
    asyncHandler(safetyController.shareDate)
  );

  router.post(
    '/sos',
    validate({ body: sosSchema }),
    asyncHandler(safetyController.triggerSos)
  );

  router.post(
    '/report-block',
    validate({ body: reportBlockSchema }),
    asyncHandler(safetyController.reportBlock)
  );
  router.get('/blocked', asyncHandler(safetyController.listBlocked));
  router.delete(
    '/blocked/:targetUserId',
    asyncHandler(safetyController.unblock)
  );

  return router;
}
