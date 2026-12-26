import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  createGameSessionSchema,
  joinGameSessionSchema,
  makeMoveSchema,
  answerQuestionSchema,
} from './games.schemas.js';
import { gamesController } from './games.controller.js';

export function createGamesRouter(): Router {
  const router = Router();

  router.use(authGuard);

  // Create a new game session
  router.post(
    '/',
    validate({ body: createGameSessionSchema }),
    asyncHandler(gamesController.createGameSession)
  );

  // Join a game session
  router.post(
    '/:sessionId/join',
    validate({ body: joinGameSessionSchema }),
    asyncHandler(gamesController.joinGameSession)
  );

  // Leave a game session
  router.post(
    '/:sessionId/leave',
    asyncHandler(gamesController.leaveGameSession)
  );

  // Get session status
  router.get(
    '/:sessionId',
    asyncHandler(gamesController.getSessionStatus)
  );

  // Make a move/answer a question
  router.post(
    '/:sessionId/make-move',
    validate({ body: makeMoveSchema }),
    asyncHandler(gamesController.makeMove)
  );

  // Answer a question in the game
  router.post(
    '/:sessionId/answer',
    validate({ body: answerQuestionSchema }),
    asyncHandler(gamesController.answerQuestion)
  );

  // Get participants
  router.get(
    '/:sessionId/participants',
    asyncHandler(gamesController.getSessionParticipants)
  );

  return router;
}