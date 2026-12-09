import { cache } from '../../config/cache.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { emergencyContactRepository } from '../emergencyContact/emergencyContact.repository.js';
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
    const [user, emergencyContact] = await Promise.all([
      userRepository.findById(userId),
      emergencyContactRepository.findByUserId(userId),
    ]);

    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const missing: string[] = [];
    if (!user.isPhotoVerified) missing.push('photoVerification');
    if (!emergencyContact) missing.push('emergencyContact');

    if (missing.length > 0) {
      throw new ForbiddenError(
        'Complete photo verification and emergency contact setup before starting discovery.',
        'PREREQUISITES_INCOMPLETE',
        { missing }
      );
    }

    const expiresAt = new Date(
      Date.now() + DISCOVERY_SESSION_TTL_SECONDS * 1000
    );
    const session = await discoveryRepository.startSession({
      userId,
      vibe: input.vibe as DiscoveryVibe,
      verifiedOnly:
        input.verifiedOnly ?? user.settings?.verifiedOnly ?? false,
      womenFirstOnly:
        input.womenFirstOnly ?? user.settings?.womenFirstOnly ?? false,
      expiresAt,
    });

    await cache.set(
      getDiscoveryCacheKey(userId),
      { sessionId: session.id, expiresAt: expiresAt.toISOString() },
      DISCOVERY_SESSION_TTL_SECONDS
    );

    return {
      session: {
        id: session.id,
        vibe: session.vibe,
        verifiedOnly: session.verifiedOnly,
        womenFirstOnly: session.womenFirstOnly,
        expiresAt: session.expiresAt.toISOString(),
      },
    };
  },

  async extend(userId: string) {
    const newExpiresAt = new Date(
      Date.now() + DISCOVERY_SESSION_TTL_SECONDS * 1000
    );
    const updated = await discoveryRepository.extendActiveSession(
      userId,
      newExpiresAt
    );
    if (!updated) {
      throw new BadRequestError(
        'No active discovery session to extend',
        'DISCOVERY_NOT_ACTIVE'
      );
    }

    await cache.set(
      getDiscoveryCacheKey(userId),
      { sessionId: updated.id, expiresAt: newExpiresAt.toISOString() },
      DISCOVERY_SESSION_TTL_SECONDS
    );

    return {
      session: {
        id: updated.id,
        vibe: updated.vibe,
        expiresAt: updated.expiresAt.toISOString(),
      },
    };
  },

  async getStatus(userId: string) {
    const active = await discoveryRepository.findActiveByUserId(userId);
    return {
      session: active
        ? {
            id: active.id,
            vibe: active.vibe,
            verifiedOnly: active.verifiedOnly,
            womenFirstOnly: active.womenFirstOnly,
            expiresAt: active.expiresAt.toISOString(),
          }
        : null,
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
