import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { chatController } from './chat.controller.js';
import { messagesQuerySchema, sendMessageSchema } from './chat.schemas.js';

export function createChatRouter(): Router {
  const router = Router();
  router.use(authGuard);

  router.get('/', asyncHandler(chatController.listChats));

  router.get(
    '/:matchId/messages',
    validate({ query: messagesQuerySchema }),
    asyncHandler(chatController.getMessages)
  );

  router.post(
    '/:matchId/messages',
    validate({ body: sendMessageSchema }),
    asyncHandler(chatController.sendMessage)
  );

  return router;
}
