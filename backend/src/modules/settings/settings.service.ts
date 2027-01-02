import { cache } from '../../config/cache.js';
import { logger } from '../../config/logger.js';
import { UserModel } from '../users/user.model.js';
import { DEFAULT_QUIET_HOURS } from '../../services/quietHours.service.js';
import { verifyAndConsumeReauthToken } from '../../services/reauthentication.service.js';
import { getStorageService } from '../../services/storage.service.js';
import { ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { aiRepository } from '../ai/ai.repository.js';
import { authRepository } from '../auth/auth.repository.js';
import { getFreeNowCacheKey } from '../discover/discover.service.js';
import { discoveryRepository } from '../discovery/discovery.repository.js';
import { getDiscoveryCacheKey } from '../discovery/discovery.service.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { getProfileCacheKey } from '../profile/profile.service.js';
import { questsRepository } from '../quests/quests.repository.js';
import {
  encodeMediaCleanupEntry,
  userRepository,
  type UserSettings,
} from '../users/user.repository.js';
import type { UpdateSettingsInput } from './settings.schemas.js';

export const settingsService = {
  async getSettings(userId: string) {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const settings: UserSettings = existing.settings ?? {
      notifications: {
        matches: false,
        invites: false,
        messages: false,
        promotions: false,
        mutedMatchIds: [],
        quietHours: DEFAULT_QUIET_HOURS,
      },
      privacy: {
        hideAge: false,
        hideDistance: false,
        incognito: false,
        invisibleMode: false,
        visibility: 'public',
        showLastActive: false,
      },
      accessibility: {
        reducedMotion: false,
        textSize: 'medium',
        highContrast: false,
        hapticsEnabled: true,
      },
      verifiedOnly: false,
      womenFirstOnly: false,
    };

    return {
      settings: {
        ...settings,
        notifications: {
          ...settings.notifications,
          promotions: settings.notifications.promotions ?? false,
          quietHours: settings.notifications.quietHours ?? DEFAULT_QUIET_HOURS,
        },
        privacy: {
          ...settings.privacy,
          invisibleMode:
            settings.privacy.invisibleMode ?? settings.privacy.incognito ?? false,
          visibility: settings.privacy.visibility ?? 'public',
          showLastActive: settings.privacy.showLastActive ?? false,
        },
        accessibility: {
          reducedMotion: settings.accessibility?.reducedMotion ?? false,
          textSize: settings.accessibility?.textSize ?? 'medium',
          highContrast: settings.accessibility?.highContrast ?? false,
          hapticsEnabled: settings.accessibility?.hapticsEnabled ?? true,
        },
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
      notifications: { matches: false, invites: false, messages: false, mutedMatchIds: [] },
      privacy: { hideAge: false, hideDistance: false, incognito: false, visibility: 'public', showLastActive: false },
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

    const nextInvisible =
      input.privacy?.invisibleMode ??
      input.privacy?.incognito ??
      currentSettings.privacy.invisibleMode ??
      currentSettings.privacy.incognito;

    const nextSettings: UserSettings = {
      notifications: {
        matches:
          input.notifications?.matches ?? currentSettings.notifications.matches,
        invites:
          input.notifications?.invites ?? currentSettings.notifications.invites,
        messages:
          input.notifications?.messages ?? currentSettings.notifications.messages,
        promotions:
          input.notifications?.promotions ??
          currentSettings.notifications.promotions ??
          false,
        mutedMatchIds: nextMutedMatchIds,
        quietHours:
          input.notifications?.quietHours ??
          currentSettings.notifications.quietHours ??
          DEFAULT_QUIET_HOURS,
      },
      privacy: {
        hideAge: input.privacy?.hideAge ?? currentSettings.privacy.hideAge,
        hideDistance:
          input.privacy?.hideDistance ?? currentSettings.privacy.hideDistance,
        incognito: nextInvisible,
        invisibleMode: nextInvisible,
        visibility:
          input.privacy?.visibility ?? currentSettings.privacy.visibility ?? 'public',
        showLastActive:
          input.privacy?.showLastActive ?? currentSettings.privacy.showLastActive ?? false,
      },
      accessibility: {
        reducedMotion:
          input.accessibility?.reducedMotion ??
          currentSettings.accessibility?.reducedMotion ??
          false,
        textSize:
          input.accessibility?.textSize ??
          currentSettings.accessibility?.textSize ??
          'medium',
        highContrast:
          input.accessibility?.highContrast ??
          currentSettings.accessibility?.highContrast ??
          false,
        hapticsEnabled:
          input.accessibility?.hapticsEnabled ??
          currentSettings.accessibility?.hapticsEnabled ??
          true,
      },
      verifiedOnly:
        input.verifiedOnly ?? currentSettings.verifiedOnly ?? false,
      womenFirstOnly:
        input.womenFirstOnly ?? currentSettings.womenFirstOnly ?? false,
    };

    const atomicSet: Record<string, unknown> = {};
    if (input.notifications?.matches !== undefined) {
      atomicSet['settings.notifications.matches'] = input.notifications.matches;
    }
    if (input.notifications?.invites !== undefined) {
      atomicSet['settings.notifications.invites'] = input.notifications.invites;
    }
    if (input.notifications?.messages !== undefined) {
      atomicSet['settings.notifications.messages'] = input.notifications.messages;
    }
    if (input.notifications?.promotions !== undefined) {
      atomicSet['settings.notifications.promotions'] = input.notifications.promotions;
    }
    if (input.notifications?.mutedMatchIds !== undefined) {
      atomicSet['settings.notifications.mutedMatchIds'] = nextMutedMatchIds;
    }
    if (input.notifications?.quietHours !== undefined) {
      atomicSet['settings.notifications.quietHours'] = input.notifications.quietHours;
    }
    if (input.privacy?.hideAge !== undefined) {
      atomicSet['settings.privacy.hideAge'] = input.privacy.hideAge;
    }
    if (input.privacy?.hideDistance !== undefined) {
      atomicSet['settings.privacy.hideDistance'] = input.privacy.hideDistance;
    }
    if (input.privacy?.invisibleMode !== undefined || input.privacy?.incognito !== undefined) {
      atomicSet['settings.privacy.incognito'] = nextInvisible;
      atomicSet['settings.privacy.invisibleMode'] = nextInvisible;
    }
    if (input.privacy?.visibility !== undefined) {
      atomicSet['settings.privacy.visibility'] = input.privacy.visibility;
    }
    if (input.privacy?.showLastActive !== undefined) {
      atomicSet['settings.privacy.showLastActive'] = input.privacy.showLastActive;
    }
    if (input.accessibility?.reducedMotion !== undefined) {
      atomicSet['settings.accessibility.reducedMotion'] = input.accessibility.reducedMotion;
    }
    if (input.accessibility?.textSize !== undefined) {
      atomicSet['settings.accessibility.textSize'] = input.accessibility.textSize;
    }
    if (input.accessibility?.highContrast !== undefined) {
      atomicSet['settings.accessibility.highContrast'] = input.accessibility.highContrast;
    }
    if (input.accessibility?.hapticsEnabled !== undefined) {
      atomicSet['settings.accessibility.hapticsEnabled'] = input.accessibility.hapticsEnabled;
    }
    if (input.verifiedOnly !== undefined) {
      atomicSet['settings.verifiedOnly'] = input.verifiedOnly;
    }
    if (input.womenFirstOnly !== undefined) {
      atomicSet['settings.womenFirstOnly'] = input.womenFirstOnly;
    }
    if (input.isPaused !== undefined) {
      atomicSet.isPaused = input.isPaused;
    }

    if (input.isPaused === true) {
      await Promise.all([
        discoveryRepository.stopActiveSessions(userId),
        cache.del(getDiscoveryCacheKey(userId)),
      ]);
    }

    const updated = await userRepository.updateSettingsAtomic(
      userId,
      atomicSet,
      nextSettings,
      input.isPaused
    );

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    await cache.del(getProfileCacheKey(userId));

    return {
      settings: updated.settings ?? nextSettings,
      isPaused: updated.isPaused,
    };
  },

  async deleteAccount(
    userId: string,
    reauthToken?: string,
    exitReason?: string,
    sessionId?: string
  ) {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    await verifyAndConsumeReauthToken(
      userId,
      reauthToken,
      'DELETE_ACCOUNT',
      sessionId
    );

    const mediaToClean = existing.media ?? [];
    const initialPendingCleanup = mediaToClean.map((m) =>
      encodeMediaCleanupEntry(m.publicId, m.type)
    );
    const purgeAfterAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const initialCleanupTasks = [
      'REVOKE_SESSIONS',
      'STOP_DISCOVERY',
      'CLEAR_CACHE',
      'CLEANUP_R2_DATA',
    ] as const;

    // Commit durable soft-deletion & ALL pending cleanup tasks atomically BEFORE executing cleanup.
    const deletedOk = await userRepository.softDeleteById(userId, {
      ...(exitReason ? { exitReason } : {}),
      purgeAfterAt,
      pendingMediaCleanup: initialPendingCleanup,
      pendingCleanupTasks: [...initialCleanupTasks],
    });
    if (!deletedOk) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    // Account is durably soft-deleted; remove each task only after confirmed success.
    const cleanupResults = await Promise.allSettled([
      authRepository.revokeAllUserSessions(userId),
      discoveryRepository.stopActiveSessions(userId),
      Promise.all([
        cache.delStrict(getProfileCacheKey(userId)),
        cache.delStrict(getFreeNowCacheKey(userId)),
        cache.delStrict(getDiscoveryCacheKey(userId)),
      ]),
      Promise.all([
        aiRepository.deleteUserAiData(userId),
        questsRepository.deleteUserQuestProgress(userId),
      ]),
    ]);
    const remainingTasks = initialCleanupTasks.filter(
      (_key, idx) => cleanupResults[idx]?.status !== 'fulfilled'
    );
    await UserModel.updateOne(
      { _id: userId },
      { $set: { 'accountDeletion.pendingCleanupTasks': [...remainingTasks] } }
    ).catch(() => undefined);

    const storage = getStorageService();
    const pendingMediaCleanup: string[] = [...initialPendingCleanup];

    if (mediaToClean.length > 0) {
      try {
        const remaining: string[] = [];
        const cleanupResults = await Promise.allSettled(
          mediaToClean.map((m) => storage.deleteAsset(m.publicId, m.type))
        );
        cleanupResults.forEach((res, idx) => {
          const asset = mediaToClean[idx]!;
          if (
            res.status !== 'fulfilled' ||
            (res.value.status !== 'deleted' && res.value.status !== 'not_found')
          ) {
            remaining.push(encodeMediaCleanupEntry(asset.publicId, asset.type));
          }
        });
        pendingMediaCleanup.splice(0, pendingMediaCleanup.length, ...remaining);
        if (pendingMediaCleanup.length !== initialPendingCleanup.length) {
          await userRepository
            .updatePendingMediaCleanup(userId, pendingMediaCleanup)
            .catch(() => undefined);
        }
      } catch {
        // Remaining media stays queued in pendingMediaCleanup for background worker retry
      }
    }

    return {
      deleted: true,
      gracePeriodDays: 30,
      purgeAfterAt: purgeAfterAt.toISOString(),
      pendingMediaCleanupCount: pendingMediaCleanup.length,
    };
  },
};
