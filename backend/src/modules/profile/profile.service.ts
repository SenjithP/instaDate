import { cache } from '../../config/cache.js';
import { logger } from '../../config/logger.js';
import {
  getStorageService,
  type SignedUploadResult,
} from '../../services/storage.service.js';
import { ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { userRepository } from '../users/user.repository.js';
import { userService, type PublicUserProfile } from '../users/user.service.js';
import type {
  MediaPromptsInput,
  MediaUploadSignatureInput,
  OnboardingProfileInput,
} from './profile.schemas.js';

const PROFILE_CACHE_TTL_SECONDS = 120;

export function getProfileCacheKey(userId: string): string {
  return `user:profile:${userId}`;
}

function getOnboardingMediaFolder(userId: string): string {
  return `users/${userId}/onboarding`;
}

export const profileService = {
  async getProfile(userId: string): Promise<PublicUserProfile> {
    return userService.getProfileById(userId);
  },

  async completeOnboarding(
    userId: string,
    input: OnboardingProfileInput
  ): Promise<PublicUserProfile> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }

    const nextStep =
      existing.onboardingStep === 'MEDIA_PROMPTS_COMPLETED'
        ? 'MEDIA_PROMPTS_COMPLETED'
        : 'PROFILE_BASIC_COMPLETED';

    const updated = await userRepository.updateById(userId, {
      displayName: input.name,
      dateOfBirth: input.dateOfBirth,
      gender: input.gender,
      showGenderOnProfile: input.showGenderOnProfile,
      interestedIn: input.interestedIn,
      isProfileComplete: true,
      onboardingStep: nextStep,
      profileCompletedAt: existing.profileCompletedAt ?? new Date(),
    });

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const publicProfile = userService.toPublicProfile(updated);

    // Write-through update so /auth/me and /profile immediately reflect onboarding completion
    await cache.set(
      getProfileCacheKey(userId),
      publicProfile,
      PROFILE_CACHE_TTL_SECONDS
    );

    return publicProfile;
  },

  async createMediaUploadSignature(
    userId: string,
    input: MediaUploadSignatureInput
  ): Promise<SignedUploadResult> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }

    const folder = getOnboardingMediaFolder(userId);
    return getStorageService().createSignedUpload({
      folder,
      resourceType: input.mediaType,
    });
  },

  async saveMediaAndPrompts(
    userId: string,
    input: MediaPromptsInput
  ): Promise<PublicUserProfile> {
    const existing = await userRepository.findById(userId);
    if (!existing) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    if (!existing.isActive) {
      throw new ForbiddenError('Account is disabled', 'ACCOUNT_DISABLED');
    }

    const requiredPrefix = `${getOnboardingMediaFolder(userId)}/`;
    for (const item of input.media) {
      if (
        !item.publicId.startsWith(requiredPrefix) ||
        item.publicId.includes('..')
      ) {
        throw new ForbiddenError(
          'Media asset does not belong to the authenticated user',
          'INVALID_MEDIA_OWNERSHIP'
        );
      }
    }

    const sortedMedia = [...input.media].sort(
      (a, b) => a.slotIndex - b.slotIndex
    );
    const nextPublicIds = new Set(sortedMedia.map((m) => m.publicId));
    const orphanedAssets = (existing.media ?? []).filter(
      (prev) => !nextPublicIds.has(prev.publicId)
    );

    const updated = await userRepository.updateById(userId, {
      media: sortedMedia,
      prompts: {
        about_me: {
          relationshipGoal: input.prompts.about_me.relationshipGoal,
          drinking: input.prompts.about_me.drinking,
          smoking: input.prompts.about_me.smoking,
          workout: input.prompts.about_me.workout,
          pets: input.prompts.about_me.pets,
          ...(input.prompts.about_me.diet
            ? { diet: input.prompts.about_me.diet }
            : {}),
          ...(input.prompts.about_me.personalityType
            ? { personalityType: input.prompts.about_me.personalityType }
            : {}),
          occupation: input.prompts.about_me.occupation,
          livesIn: input.prompts.about_me.livesIn,
          languages: input.prompts.about_me.languages,
        },
        date_vibes: {
          idealFirstDate: input.prompts.date_vibes.idealFirstDate,
          bestTimeOfDay: input.prompts.date_vibes.bestTimeOfDay,
          budgetVibe: input.prompts.date_vibes.budgetVibe,
          travelDistance: input.prompts.date_vibes.travelDistance,
          whoPays: input.prompts.date_vibes.whoPays,
          meetingPlace: input.prompts.date_vibes.meetingPlace,
          readyWithin: input.prompts.date_vibes.readyWithin,
          perfectFirstDate: input.prompts.date_vibes.perfectFirstDate,
          goToDateSpot: input.prompts.date_vibes.goToDateSpot,
          winMeOver: input.prompts.date_vibes.winMeOver,
        },
        lets_chat_about: {
          topics: input.prompts.lets_chat_about.topics,
          chatPreference: input.prompts.lets_chat_about.chatPreference,
          replySpeed: input.prompts.lets_chat_about.replySpeed,
          humor: input.prompts.lets_chat_about.humor,
          askMeAbout: input.prompts.lets_chat_about.askMeAbout,
          debateMeOn: input.prompts.lets_chat_about.debateMeOn,
          talkForHoursAbout: input.prompts.lets_chat_about.talkForHoursAbout,
        },
      },
      onboardingStep: 'MEDIA_PROMPTS_COMPLETED',
      isProfileComplete: true,
      profileCompletedAt: existing.profileCompletedAt ?? new Date(),
    });

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    const publicProfile = userService.toPublicProfile(updated);

    await cache.set(
      getProfileCacheKey(userId),
      publicProfile,
      PROFILE_CACHE_TTL_SECONDS
    );

    if (orphanedAssets.length > 0) {
      const storage = getStorageService();
      void Promise.allSettled(
        orphanedAssets.map((asset) =>
          storage.deleteAsset(asset.publicId, asset.type)
        )
      ).catch((err) => {
        logger.warn({ err, userId }, 'Orphan media cleanup encountered an error');
      });
    }

    return publicProfile;
  },
};
