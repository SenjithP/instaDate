import { cache } from '../../config/cache.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { assertUserDiscoveryEligible } from '../users/eligibility.js';
import { resolveAuthoritativeCoords } from '../radar/locationValidation.js';
import { radarRepository } from '../radar/radar.repository.js';
import { userRepository } from '../users/user.repository.js';
import {
  discoveryRepository,
  type DiscoveryVibe,
} from './discovery.repository.js';
import type { StartDiscoveryInput } from './discovery.schemas.js';

const DISCOVERY_SESSION_TTL_SECONDS = 90 * 60; // 90 minutes

export function getDiscoveryCacheKey(userId: string): string {
  return `discovery:session:${userId}`;
}

export const discoveryService = {
  async start(userId: string, input: StartDiscoveryInput) {
    const user = await assertUserDiscoveryEligible(
      await userRepository.findById(userId)
    );
    if (user.permissions?.location === false) {
      throw new ForbiddenError(
        'Location permission is required to start discovery.',
        'LOCATION_REQUIRED'
      );
    }

    const hasIntentions =
      Array.isArray(user.intentions) && user.intentions.length >= 1;
    const hasRelationshipPreferences =
      Boolean(user.relationshipStructure) &&
      Array.isArray(user.reciprocalPreferences) &&
      user.reciprocalPreferences.length >= 1;
    if (!hasIntentions || !hasRelationshipPreferences) {
      throw new ForbiddenError(
        'Please select your intentions and relationship preferences before going Live.',
        'INTENT_PREFERENCES_REQUIRED'
      );
    }

    const liveLoc = await radarRepository.findByUserId(userId);
    const validCoords = resolveAuthoritativeCoords(user, liveLoc, {
      nowMs: Date.now(),
    });
    if (!validCoords) {
      throw new ForbiddenError(
        'A valid, fresh GPS location within 150 metres accuracy is required to start discovery.',
        'LOCATION_REQUIRED'
      );
    }

    const expiresAt = new Date(
      Date.now() + DISCOVERY_SESSION_TTL_SECONDS * 1000
    );
    const availabilityWindow = input.availabilityWindow ?? 'NOW';
    // Persist availabilityWindow BEFORE creating the active Live session so
    // any persistence failure keeps the user offline.
    const updatedUser = await userRepository.updateById(userId, {
      availabilityWindow,
    });
    if (!updatedUser) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    await cache.del(`user:profile:${userId}`);

    const session = await discoveryRepository.startSession({
      userId,
      vibe: input.vibe as DiscoveryVibe,
      availabilityWindow,
      verifiedOnly:
        input.verifiedOnly ?? user.settings?.verifiedOnly ?? false,
      womenFirstOnly:
        input.womenFirstOnly ?? user.settings?.womenFirstOnly ?? false,
      expiresAt,
    });

    try {
      await cache.set(
        getDiscoveryCacheKey(userId),
        { sessionId: session.id, expiresAt: expiresAt.toISOString() },
        DISCOVERY_SESSION_TTL_SECONDS
      );
    } catch (err) {
      await discoveryRepository.stopActiveSessions(userId).catch(() => {});
      throw err;
    }

    return {
      session: {
        id: session.id,
        vibe: session.vibe,
        availabilityWindow: session.availabilityWindow,
        verifiedOnly: session.verifiedOnly,
        womenFirstOnly: session.womenFirstOnly,
        expiresAt: session.expiresAt.toISOString(),
      },
    };
  },

  async getStatus(userId: string) {
    const active = await discoveryRepository.findActiveByUserId(userId);
    if (!active) {
      return { session: null };
    }

    const [user, liveLoc] = await Promise.all([
      userRepository.findById(userId),
      radarRepository.findByUserId(userId),
    ]);
    const validCoords = user
      ? resolveAuthoritativeCoords(user, liveLoc, { nowMs: Date.now() })
      : null;
    if (!validCoords) {
      await discoveryRepository.stopActiveSessions(userId);
      await cache.del(getDiscoveryCacheKey(userId));
      return { session: null, locationInvalidated: true };
    }

    return {
      session: {
        id: active.id,
        vibe: active.vibe,
        availabilityWindow: active.availabilityWindow,
        verifiedOnly: active.verifiedOnly,
        womenFirstOnly: active.womenFirstOnly,
        expiresAt: active.expiresAt.toISOString(),
      },
    };
  },

  async stop(userId: string) {
    await discoveryRepository.stopActiveSessions(userId);
    await cache.del(getDiscoveryCacheKey(userId));
    return { stopped: true };
  },

  async notifyMe(userId: string, enabled = true) {
    if (!enabled) {
      await discoveryRepository.unsubscribeAreaNotify(userId);
      return {
        notifyWhenNearby: false,
        subscribed: false,
      };
    }
    const loc = await radarRepository.findByUserId(userId);
    const geohashPrefix = loc ? loc.geohash.slice(0, 5) : 'global';
    const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000);
    await discoveryRepository.subscribeAreaNotify({
      userId,
      geohashPrefix,
      expiresAt,
    });
    return {
      notifyWhenNearby: true,
      subscribed: true,
      geohashPrefix,
      expiresAt: expiresAt.toISOString(),
    };
  },
};
