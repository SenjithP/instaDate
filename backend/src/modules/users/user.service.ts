import { cache } from '../../config/cache.js';
import { NotFoundError } from '../../utils/errors.js';
import { userRepository, type UserRecord } from './user.repository.js';

export type PublicUserProfile = Omit<UserRecord, 'passwordHash' | 'pushToken'>;

function toPublicProfile(user: UserRecord): PublicUserProfile {
  const { passwordHash: _omitted, pushToken: _omitPush, ...publicFields } = user;
  return publicFields;
}

export const userService = {
  toPublicProfile,

  async getProfileById(userId: string, options: { fresh?: boolean } = {}): Promise<PublicUserProfile> {
    // A Didit webhook or moderator may have updated the user on another instance.
    if (options.fresh) {
      const user = await userRepository.findById(userId);
      if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');
      return toPublicProfile(user);
    }
    const cacheKey = `user:profile:${userId}`;
    const profile = await cache.getOrSet<PublicUserProfile | null>(
      cacheKey,
      120,
      async () => {
        const user = await userRepository.findById(userId);
        return user ? toPublicProfile(user) : null;
      }
    );

    if (!profile) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    return profile;
  },

  async invalidateProfileCache(userId: string): Promise<void> {
    await cache.del(`user:profile:${userId}`);
  },
};
