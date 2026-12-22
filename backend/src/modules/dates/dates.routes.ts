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
  arrivalStatusSchema,
  getDirectionsSchema,
} from './dates.schemas.js';

export function createDatesRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.get(
    '/spots',
    validate({ query: spotsQuerySchema }),
    asyncHandler(datesController.getSpots)
  );

  router.get('/upcoming', asyncHandler(datesController.getUpcomingDates));
  router.get('/history', asyncHandler(datesController.getDateHistory));

  router.get('/:dateId', asyncHandler(datesController.getDateDetails));

  router.post(
    '/invite',
    validate({ body: createDateInviteSchema }),
    asyncHandler(datesController.createInvite)
  );

  router.post('/:dateId/cancel', asyncHandler(datesController.cancelDate));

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

  router.patch(
    '/:dateId/arrival',
    validate({ body: arrivalStatusSchema }),
    asyncHandler(datesController.updateArrivalStatus)
  );

  router.get(
    '/:dateId/directions',
    validate({ query: getDirectionsSchema }),
    asyncHandler(datesController.getDirections)
  );

  return router;
}
