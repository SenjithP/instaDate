import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { UserModel } from './user.model.js';

export type AuthProvider = 'email' | 'google' | 'whatsapp';
export type GenderOption = 'Man' | 'Women' | 'Others';
export type InterestedInOption = 'Men' | 'Women' | 'Everyone';

export interface UserRecord {
  id: string;
  email?: string;
  emailVerified: boolean;
  passwordHash?: string;
  googleId?: string;
  phoneE164?: string;
  phoneVerified: boolean;
  displayName?: string;
  dateOfBirth?: Date;
  gender?: GenderOption;
  showGenderOnProfile?: boolean;
  interestedIn?: InterestedInOption;
  isProfileComplete: boolean;
  profileCompletedAt?: Date;
  avatarUrl?: string;
  providers: AuthProvider[];
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserInput {
  email?: string;
  emailVerified?: boolean;
  passwordHash?: string;
  googleId?: string;
  phoneE164?: string;
  phoneVerified?: boolean;
  displayName?: string;
  avatarUrl?: string;
  providers: AuthProvider[];
}

export type UpdateUserInput = Partial<CreateUserInput> & {
  lastLoginAt?: Date;
  dateOfBirth?: Date;
  gender?: GenderOption;
  showGenderOnProfile?: boolean;
  interestedIn?: InterestedInOption;
  isProfileComplete?: boolean;
  profileCompletedAt?: Date;
};

// In-memory store used only when MONGODB_URI is not configured in dev mock mode
const mockUsers = new Map<string, UserRecord>();

function mapDoc(doc: {
  _id: { toString(): string };
  email?: string | null;
  emailVerified: boolean;
  passwordHash?: string | null;
  googleId?: string | null;
  phoneE164?: string | null;
  phoneVerified: boolean;
  displayName?: string | null;
  dateOfBirth?: Date | null;
  gender?: string | null;
  showGenderOnProfile?: boolean | null;
  interestedIn?: string | null;
  isProfileComplete?: boolean | null;
  profileCompletedAt?: Date | null;
  avatarUrl?: string | null;
  providers: string[];
  isActive: boolean;
  lastLoginAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): UserRecord {
  return {
    id: doc._id.toString(),
    ...(doc.email ? { email: doc.email } : {}),
    emailVerified: doc.emailVerified,
    ...(doc.passwordHash ? { passwordHash: doc.passwordHash } : {}),
    ...(doc.googleId ? { googleId: doc.googleId } : {}),
    ...(doc.phoneE164 ? { phoneE164: doc.phoneE164 } : {}),
    phoneVerified: doc.phoneVerified,
    ...(doc.displayName ? { displayName: doc.displayName } : {}),
    ...(doc.dateOfBirth ? { dateOfBirth: doc.dateOfBirth } : {}),
    ...(doc.gender ? { gender: doc.gender as GenderOption } : {}),
    ...(doc.showGenderOnProfile !== undefined && doc.showGenderOnProfile !== null
      ? { showGenderOnProfile: doc.showGenderOnProfile }
      : {}),
    ...(doc.interestedIn ? { interestedIn: doc.interestedIn as InterestedInOption } : {}),
    isProfileComplete: doc.isProfileComplete ?? false,
    ...(doc.profileCompletedAt ? { profileCompletedAt: doc.profileCompletedAt } : {}),
    ...(doc.avatarUrl ? { avatarUrl: doc.avatarUrl } : {}),
    providers: doc.providers as AuthProvider[],
    isActive: doc.isActive,
    ...(doc.lastLoginAt ? { lastLoginAt: doc.lastLoginAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

const PUBLIC_PROJECTION =
  'email emailVerified googleId phoneE164 phoneVerified displayName dateOfBirth gender showGenderOnProfile interestedIn isProfileComplete profileCompletedAt avatarUrl providers isActive lastLoginAt createdAt updatedAt';

export const userRepository = {
  async findById(id: string): Promise<UserRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockUsers.get(id) ?? null;
    }
    const doc = await UserModel.findById(id).select(PUBLIC_PROJECTION).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByEmailWithPassword(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (!isDatabaseEnabled()) {
      for (const user of mockUsers.values()) {
        if (user.email === normalized) return user;
      }
      return null;
    }
    const doc = await UserModel.findOne({ email: normalized })
      .select(`${PUBLIC_PROJECTION} +passwordHash`)
      .lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByGoogleIdOrEmail(
    googleId: string,
    email?: string
  ): Promise<UserRecord | null> {
    const normalizedEmail = email?.trim().toLowerCase();
    if (!isDatabaseEnabled()) {
      for (const user of mockUsers.values()) {
        if (user.googleId === googleId) return user;
      }
      if (normalizedEmail) {
        for (const user of mockUsers.values()) {
          if (user.email === normalizedEmail) return user;
        }
      }
      return null;
    }

    const filter = normalizedEmail
      ? { $or: [{ googleId }, { email: normalizedEmail }] }
      : { googleId };
    const doc = await UserModel.findOne(filter).select(PUBLIC_PROJECTION).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByPhone(phoneE164: string): Promise<UserRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const user of mockUsers.values()) {
        if (user.phoneE164 === phoneE164) return user;
      }
      return null;
    }
    const doc = await UserModel.findOne({ phoneE164 })
      .select(PUBLIC_PROJECTION)
      .lean();
    return doc ? mapDoc(doc) : null;
  },

  async create(input: CreateUserInput): Promise<UserRecord> {
    if (!isDatabaseEnabled()) {
      const now = new Date();
      const record: UserRecord = {
        id: randomUUID(),
        ...(input.email ? { email: input.email.trim().toLowerCase() } : {}),
        emailVerified: input.emailVerified ?? false,
        ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
        ...(input.googleId ? { googleId: input.googleId } : {}),
        ...(input.phoneE164 ? { phoneE164: input.phoneE164 } : {}),
        phoneVerified: input.phoneVerified ?? false,
        ...(input.displayName ? { displayName: input.displayName } : {}),
        ...(input.avatarUrl ? { avatarUrl: input.avatarUrl } : {}),
        isProfileComplete: false,
        providers: [...new Set(input.providers)],
        isActive: true,
        lastLoginAt: now,
        createdAt: now,
        updatedAt: now,
      };
      mockUsers.set(record.id, record);
      return record;
    }

    const created = await UserModel.create({
      ...input,
      ...(input.email ? { email: input.email.trim().toLowerCase() } : {}),
      providers: [...new Set(input.providers)],
      lastLoginAt: new Date(),
    });
    return mapDoc(created);
  },

  async updateById(id: string, input: UpdateUserInput): Promise<UserRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockUsers.get(id);
      if (!existing) return null;
      const updated: UserRecord = {
        ...existing,
        ...input,
        providers: input.providers
          ? [...new Set(input.providers)]
          : existing.providers,
        updatedAt: new Date(),
      };
      mockUsers.set(id, updated);
      return updated;
    }

    const doc = await UserModel.findByIdAndUpdate(
      id,
      {
        $set: {
          ...input,
          ...(input.providers ? { providers: [...new Set(input.providers)] } : {}),
        },
      },
      { new: true }
    )
      .select(PUBLIC_PROJECTION)
      .lean();

    return doc ? mapDoc(doc) : null;
  },
};
