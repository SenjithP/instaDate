import { cache } from '../../config/cache.js';
import { ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { userRepository } from '../users/user.repository.js';
import { userService, type PublicUserProfile } from '../users/user.service.js';
import type { OnboardingProfileInput } from './profile.schemas.js';

const PROFILE_CACHE_TTL_SECONDS = 120;

export function getProfileCacheKey(userId: string): string {
  return `user:profile:${userId}`;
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

    const updated = await userRepository.updateById(userId, {
      displayName: input.name,
      dateOfBirth: input.dateOfBirth,
      gender: input.gender,
      showGenderOnProfile: input.showGenderOnProfile,
      interestedIn: input.interestedIn,
      isProfileComplete: true,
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
};
