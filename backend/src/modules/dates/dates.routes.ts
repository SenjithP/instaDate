import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { datesController } from './dates.controller.js';
import {
  createDateInviteSchema,
  dateCheckInSchema,
  dateFeedbackSchema,
  respondDateInviteSchema,
  spotsQuerySchema,
} from './dates.schemas.js';

export function createDatesRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.get(
    '/spots',
    validate({ query: spotsQuerySchema }),
    asyncHandler(datesController.getSpots)
  );

  router.post(
    '/invite',
    validate({ body: createDateInviteSchema }),
    asyncHandler(datesController.createInvite)
  );

  router.patch(
    '/:dateId/respond',
    validate({ body: respondDateInviteSchema }),
    asyncHandler(datesController.respond)
  );

  router.post(
    '/:dateId/checkin',
    validate({ body: dateCheckInSchema }),
    asyncHandler(datesController.checkIn)
  );

  router.post(
    '/:dateId/feedback',
    validate({ body: dateFeedbackSchema }),
    asyncHandler(datesController.submitFeedback)
  );

  return router;
}
