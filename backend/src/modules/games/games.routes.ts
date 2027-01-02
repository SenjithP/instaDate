import { Router } from 'express';
import { authGuard } from '../../middlewares/authGuard.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  answerQuestionSchema,
  completeGameSessionSchema,
  createGameSessionSchema,
  createInvitationSchema,
  highlightConsentSchema,
  joinGameSessionSchema,
  makeMoveSchema,
  postMatchReactionSchema,
  readyGameSessionSchema,
  rematchGameSessionSchema,
  respondInvitationSchema,
} from './games.schemas.js';
import { gamesController } from './games.controller.js';

export function createGamesRouter(): Router {
  const router = Router();

  router.use(authGuard);

  // Catalog & active session/invitation recovery
  router.get('/catalog', asyncHandler(gamesController.listCatalog));
  router.get('/catalog/:gameId', asyncHandler(gamesController.getCatalogGame));
  router.get('/active', asyncHandler(gamesController.getActiveRecovery));

  // Game invitations
  router.post(
    '/invitations',
    validate({ body: createInvitationSchema }),
    asyncHandler(gamesController.createInvitation)
  );
  router.get(
    '/invitations/:invitationId',
    asyncHandler(gamesController.getInvitation)
  );
  router.post(
    '/invitations/:invitationId/respond',
    validate({ body: respondInvitationSchema }),
    asyncHandler(gamesController.respondInvitation)
  );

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

  // Confirm readiness in lobby
  router.post(
    '/:sessionId/ready',
    validate({ body: readyGameSessionSchema }),
    asyncHandler(gamesController.setReady)
  );

  // Manual pause & resume
  router.post(
    '/:sessionId/pause',
    asyncHandler(gamesController.pauseGameSession)
  );
  router.post(
    '/:sessionId/resume',
    asyncHandler(gamesController.resumeGameSession)
  );

  // Complete a game session
  router.post(
    '/:sessionId/complete',
    validate({ body: completeGameSessionSchema }),
    asyncHandler(gamesController.completeGameSession)
  );

  // Request or respond to rematch
  router.post(
    '/:sessionId/rematch',
    validate({ body: rematchGameSessionSchema }),
    asyncHandler(gamesController.rematchGameSession)
  );

  // Record shared highlight consent
  router.post(
    '/:sessionId/highlight-consent',
    validate({ body: highlightConsentSchema }),
    asyncHandler(gamesController.recordHighlightConsent)
  );

  // Send a post-match reaction on a completed or abandoned session
  router.post(
    '/:sessionId/reaction',
    validate({ body: postMatchReactionSchema }),
    asyncHandler(gamesController.sendPostMatchReaction)
  );

  return router;
}