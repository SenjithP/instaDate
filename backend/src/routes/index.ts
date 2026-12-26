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

  return router;
}
