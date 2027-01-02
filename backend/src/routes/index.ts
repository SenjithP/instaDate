import { Router } from 'express';
import { createRateLimiters } from '../middlewares/rateLimiter.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { createAppVersionRouter } from '../modules/appVersion/appVersion.routes.js';
import { createChatRouter } from '../modules/chat/chat.routes.js';
import { createDatesRouter } from '../modules/dates/dates.routes.js';
import { createDiscoverRouter } from '../modules/discover/discover.routes.js';
import { createDiscoveryRouter } from '../modules/discovery/discovery.routes.js';
import { createEmergencyContactRouter } from '../modules/emergencyContact/emergencyContact.routes.js';
import { createExportsRouter } from '../modules/exports/export.routes.js';
import { createInterestsRouter } from '../modules/interests/interests.routes.js';
import { createMatchesRouter } from '../modules/matches/matches.routes.js';
import { createMeetupsRouter } from '../modules/meetups/meetups.routes.js';
import {
  createLikesRouter,
  createPremiumRouter,
} from '../modules/premium/premium.routes.js';
import { createProfileRouter } from '../modules/profile/profile.routes.js';
import {
  createLocationRouter,
  createNearbyRouter,
} from '../modules/radar/radar.routes.js';
import { createSafetyRouter } from '../modules/safety/safety.routes.js';
import { createSettingsRouter } from '../modules/settings/settings.routes.js';
import { createSosRouter } from '../modules/sos/sos.routes.js';
import { createSupportRouter } from '../modules/support/support.routes.js';
import { createGamesRouter } from '../modules/games/games.routes.js';
import { createAiRouter } from '../modules/ai/ai.routes.js';
import { createBillingRouter } from '../modules/billing/billing.routes.js';
import { createQuestsRouter } from '../modules/quests/quests.routes.js';

export function createApiV1Router(): Router {
  const router = Router();
  const { generalLimiter } = createRateLimiters();

  router.use(generalLimiter);
  router.use('/auth', createAuthRouter());
  router.use('/profile', createProfileRouter());
  router.use('/emergency-contact', createEmergencyContactRouter());
  router.use('/discovery', createDiscoveryRouter());
  router.use('/location', createLocationRouter());
  router.use('/nearby', createNearbyRouter());
  router.use('/interest', createInterestsRouter());
  router.use('/meetup', createMeetupsRouter());
  router.use('/sos', createSosRouter());
  router.use('/discover', createDiscoverRouter());
  router.use('/matches', createMatchesRouter());
  router.use('/dates', createDatesRouter());
  router.use('/chats', createChatRouter());
  router.use('/likes', createLikesRouter());
  router.use('/premium', createPremiumRouter());
  router.use('/safety', createSafetyRouter());
  router.use('/settings', createSettingsRouter());
  router.use('/exports', createExportsRouter());
  router.use('/support', createSupportRouter());
  router.use('/app-version', createAppVersionRouter());
  router.use('/games', createGamesRouter());
  router.use('/ai', createAiRouter());
  router.use('/billing', createBillingRouter());
  router.use('/quests', createQuestsRouter());

  // Isolated test-only harness for E2E game-engine completion verification; never mounted outside NODE_ENV=test
  if (
    process.env.NODE_ENV === 'test' &&
    process.env.E2E_TEST_HARNESS === 'true'
  ) {
    router.post('/__test/games/:sessionId/finalize', async (req, res, next) => {
      try {
        const { gamesService } = await import(
          '../modules/games/games.service.js'
        );
        const result = await gamesService.finalizeGameByEngine(
          req.params.sessionId,
          req.body ?? {}
        );
        res.json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    });

    router.post('/__test/users/:userId/prepare-eligible', async (req, res, next) => {
      try {
        const { userRepository } = await import(
          '../modules/users/user.repository.js'
        );
        const updated = await userRepository.updateById(req.params.userId, {
          displayName: req.body?.displayName ?? 'E2E Test User',
          dateOfBirth: new Date('1998-05-15T00:00:00.000Z'),
          gender: req.body?.gender ?? 'WOMAN',
          interestedIn: req.body?.interestedIn ?? 'EVERYONE',
          communityRulesAcceptedAt: new Date(),
          isPhotoVerified: true,
          isAgeVerified: true,
        });
        res.json({ success: true, data: { user: updated } });
      } catch (err) {
        next(err);
      }
    });
  }

  return router;
}
