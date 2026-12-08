import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { meetupsController } from './meetups.controller.js';
import {
  checkinMeetupSchema,
  confirmMeetupSchema,
  endMeetupSchema,
  suggestMeetupSchema,
} from './meetups.schemas.js';

export function createMeetupsRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.post(
    '/suggest',
    validate({ body: suggestMeetupSchema }),
    asyncHandler(meetupsController.suggest)
  );
  router.post(
    '/confirm',
    validate({ body: confirmMeetupSchema }),
    asyncHandler(meetupsController.confirm)
  );
  router.post(
    '/:meetupId/checkin',
    validate({ body: checkinMeetupSchema }),
    asyncHandler(meetupsController.checkin)
  );
  router.post(
    '/:meetupId/end',
    validate({ body: endMeetupSchema }),
    asyncHandler(meetupsController.end)
  );

  return router;
}
