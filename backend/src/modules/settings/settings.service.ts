import { cache } from '../../config/cache.js';
import { logger } from '../../config/logger.js';
import { getStorageService } from '../../services/storage.service.js';
import { ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { authRepository } from '../auth/auth.repository.js';
import { getFreeNowCacheKey } from '../discover/discover.service.js';
import { discoveryRepository } from '../discovery/discovery.repository.js';
import { getDiscoveryCacheKey } from '../discovery/discovery.service.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { getProfileCacheKey } from '../profile/profile.service.js';
import { userRepository, type UserSettings } from '../users/user.repository.js';
import type { UpdateSettingsInput } from './settings.schemas.js';

export const settingsService = {
  async getSettings(userId: string) {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const settings: UserSettings = existing.settings ?? {
      notifications: { matches: true, invites: true, messages: true, mutedMatchIds: [] },
      privacy: { hideAge: false, hideDistance: false, incognito: false },
      verifiedOnly: false,
      womenFirstOnly: false,
    };

    return {
      settings: {
        ...settings,
        verifiedOnly: settings.verifiedOnly ?? false,
        womenFirstOnly: settings.womenFirstOnly ?? false,
      },
      isPaused: existing.isPaused,
      isPhotoVerified: existing.isPhotoVerified,
    };
  },

  async updateSettings(userId: string, input: UpdateSettingsInput) {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const currentSettings: UserSettings = existing.settings ?? {
      notifications: { matches: true, invites: true, messages: true, mutedMatchIds: [] },
      privacy: { hideAge: false, hideDistance: false, incognito: false },
    };

    let nextMutedMatchIds = currentSettings.notifications.mutedMatchIds ?? [];
    if (input.notifications?.mutedMatchIds !== undefined) {
      const deduped = Array.from(new Set(input.notifications.mutedMatchIds));
      const currentMutedSet = new Set(nextMutedMatchIds);
      for (const matchId of deduped) {
        const match = await matchesRepository.findById(matchId);
        if (!match || !match.users.includes(userId)) {
          throw new ForbiddenError('Not authorized to mute this match', 'FORBIDDEN');
        }
        if (
          !currentMutedSet.has(matchId) &&
          (match.status === 'EXPIRED' || match.status === 'UNMATCHED')
        ) {
          throw new ForbiddenError('Cannot mute an inactive match', 'FORBIDDEN');
        }
      }
      nextMutedMatchIds = deduped;
    }

    const nextSettings: UserSettings = {
      notifications: {
        matches:
          input.notifications?.matches ?? currentSettings.notifications.matches,
        invites:
          input.notifications?.invites ?? currentSettings.notifications.invites,
        messages:
          input.notifications?.messages ?? currentSettings.notifications.messages,
        mutedMatchIds: nextMutedMatchIds,
      },
      privacy: {
        hideAge: input.privacy?.hideAge ?? currentSettings.privacy.hideAge,
        hideDistance:
          input.privacy?.hideDistance ?? currentSettings.privacy.hideDistance,
        incognito: input.privacy?.incognito ?? currentSettings.privacy.incognito,
      },
      verifiedOnly:
        input.verifiedOnly ?? currentSettings.verifiedOnly ?? false,
      womenFirstOnly:
        input.womenFirstOnly ?? currentSettings.womenFirstOnly ?? false,
    };

    const updated = await userRepository.updateById(userId, {
      settings: nextSettings,
      ...(input.isPaused !== undefined ? { isPaused: input.isPaused } : {}),
    });

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    if (input.isPaused === true) {
      await Promise.all([
        discoveryRepository.stopActiveSessions(userId),
        cache.del(getDiscoveryCacheKey(userId)),
      ]);
    }

    await cache.del(getProfileCacheKey(userId));

    return {
      settings: updated.settings ?? nextSettings,
      isPaused: updated.isPaused,
    };
  },

  async deleteAccount(userId: string, exitReason?: string) {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    if (exitReason) {
      logger.info({ userId, exitReason }, 'User account deletion exit reason');
    }

    const mediaToClean = existing.media ?? [];
    await userRepository.softDeleteById(userId);
    await authRepository.revokeAllUserSessions(userId);

    await Promise.all([
      cache.del(getProfileCacheKey(userId)),
      cache.del(getFreeNowCacheKey(userId)),
    ]);

    if (mediaToClean.length > 0) {
      const storage = getStorageService();
      void Promise.allSettled(
        mediaToClean.map((m) => storage.deleteAsset(m.publicId, m.type))
      ).catch((err) => {
        logger.warn({ err, userId }, 'Account deletion media cleanup failed');
      });
    }

    return { deleted: true };
  },
};
