import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  billingCreateTransactionSchema,
} from './billing.schemas.js';
import { billingController } from './billing.controller.js';

export function createBillingRouter(): Router {
  const router = Router();

  router.use(authGuard);

  router.post(
    '/transactions',
    validate({ body: billingCreateTransactionSchema }),
    asyncHandler(billingController.createTransaction)
  );

  return router;
}