import type {
  AboutMeDetails,
  DateVibesDetails,
  LetsChatAboutDetails,
  MediaItemPayload,
} from '../schemas/mediaPromptsSchema';
import { apiRequest } from './apiClient';

export interface DiscoveryFilters {
  maxDistanceKm: number;
  minAge: number;
  maxAge: number;
  freeNowOnly: boolean;
}

export interface DiscoverCard {
  id: string;
  name: string;
  age: number | null;
  gender?: string;
  occupation?: string;
  city?: string;
  distanceKm: number | null;
  isPhotoVerified: boolean;
  isFreeNow: boolean;
  freeNowMinutesLeft: number | null;
  isBoosted: boolean;
  media: MediaItemPayload[];
  about_me: AboutMeDetails | null;
  date_vibes: DateVibesDetails | null;
  lets_chat_about: LetsChatAboutDetails | null;
}

export interface MatchItem {
  id: string;
  status: 'PENDING_DATE' | 'INVITE_SENT' | 'CONFIRMED' | 'EXPIRED';
  expiresAt: string;
  remainingSeconds: number;
  confirmedAt?: string;
  createdAt: string;
  peer: {
    id: string;
    name: string;
    age: number | null;
    isPhotoVerified: boolean;
    primaryPhotoUrl: string | null;
    occupation?: string;
    city?: string;
  };
}

export interface CuratedDateSpot {
  id: string;
  spotName: string;
  spotCategory: string;
  distanceKm: number;
  safetyTag: string;
  subtitle: string;
}

export interface DateInviteRecord {
  id: string;
  matchId: string;
  proposerId: string;
  recipientId: string;
  spotName: string;
  spotCategory: string;
  distanceKm: number;
  scheduledTime: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'RESCHEDULED';
}

export interface ChatConversation {
  matchId: string;
  status: MatchItem['status'];
  remainingSeconds: number;
  peer: MatchItem['peer'];
  unreadCount: number;
  lastMessage: {
    id: string;
    senderId: string;
    text: string;
    createdAt: string;
  } | null;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  senderId: string;
  text: string;
  readBy: string[];
  safetyWarning?: boolean;
  safetyReason?: string;
  createdAt: string;
}

export interface TrustedContact {
  id: string;
  name: string;
  phone: string;
  relation: string;
}

export interface BlockedUserItem {
  targetUserId: string;
  name: string;
  reason?: string;
  blockedAt: string;
}

export const datingApi = {
  // Module A: Discover & Filters
  async getDiscoverFeed(params: Partial<DiscoveryFilters & { cursor: number; limit: number }> = {}) {
    const qs = new URLSearchParams();
    if (params.maxDistanceKm !== undefined) qs.set('maxDistanceKm', String(params.maxDistanceKm));
    if (params.minAge !== undefined) qs.set('minAge', String(params.minAge));
    if (params.maxAge !== undefined) qs.set('maxAge', String(params.maxAge));
    if (params.freeNowOnly !== undefined) qs.set('freeNowOnly', String(params.freeNowOnly));
    if (params.cursor !== undefined) qs.set('cursor', String(params.cursor));
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return apiRequest<{
      profiles: DiscoverCard[];
      nextCursor: number | null;
      appliedFilters: DiscoveryFilters;
    }>(`/api/v1/discover${query ? `?${query}` : ''}`, {
      method: 'GET',
      authenticated: true,
    });
  },

  async updateFilters(filters: DiscoveryFilters) {
    return apiRequest<{ filters: DiscoveryFilters }>('/api/v1/discover/filters', {
      method: 'PATCH',
      authenticated: true,
      body: filters,
    });
  },

  async toggleFreeNow(enabled: boolean) {
    return apiRequest<{ isFreeNow: boolean; freeNowUntil: string | null }>(
      '/api/v1/discover/free-now',
      {
        method: 'PATCH',
        authenticated: true,
        body: { enabled },
      }
    );
  },

  async swipe(targetUserId: string, action: 'LIKE' | 'PASS') {
    return apiRequest<{
      matched: boolean;
      match?: { id: string; status: string; expiresAt: string };
    }>('/api/v1/discover/swipe', {
      method: 'POST',
      authenticated: true,
      body: { targetUserId, action },
    });
  },

  // Module B: Matches, Dates & Chat
  async getMatches() {
    return apiRequest<{
      activeMatches: MatchItem[];
      confirmedDates: MatchItem[];
    }>('/api/v1/matches', {
      method: 'GET',
      authenticated: true,
    });
  },

  async getDateSpots(matchId: string) {
    return apiRequest<{ spots: CuratedDateSpot[] }>(
      `/api/v1/dates/spots?matchId=${encodeURIComponent(matchId)}`,
      { method: 'GET', authenticated: true }
    );
  },

  async sendDateInvite(input: {
    matchId: string;
    spotName: string;
    spotCategory: string;
    distanceKm: number;
    scheduledTime: string;
  }) {
    return apiRequest<{ dateInvite: DateInviteRecord }>('/api/v1/dates/invite', {
      method: 'POST',
      authenticated: true,
      body: input,
    });
  },

  async respondToDateInvite(
    dateId: string,
    input: { action: 'ACCEPT' | 'DECLINE' | 'RESCHEDULE'; scheduledTime?: string }
  ) {
    return apiRequest<{ dateInvite: DateInviteRecord; match: MatchItem }>(
      `/api/v1/dates/${encodeURIComponent(dateId)}/respond`,
      {
        method: 'PATCH',
        authenticated: true,
        body: input,
      }
    );
  },

  async submitCheckIn(
    dateId: string,
    status: 'GOING_GREAT' | 'NEED_A_CALL' | 'SOS'
  ) {
    return apiRequest<{ status: string; urgent: boolean }>(
      `/api/v1/dates/${encodeURIComponent(dateId)}/checkin`,
      {
        method: 'POST',
        authenticated: true,
        body: { status },
      }
    );
  },

  async submitDateFeedback(
    dateId: string,
    input: { wouldMeetAgain: boolean; vibeRating: string; notes?: string }
  ) {
    return apiRequest<{ recorded: boolean }>(
      `/api/v1/dates/${encodeURIComponent(dateId)}/feedback`,
      {
        method: 'POST',
        authenticated: true,
        body: input,
      }
    );
  },

  async getChats() {
    return apiRequest<{ conversations: ChatConversation[] }>('/api/v1/chats', {
      method: 'GET',
      authenticated: true,
    });
  },

  async getMessages(matchId: string, cursor?: string) {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return apiRequest<{ messages: ChatMessage[]; nextCursor: string | null }>(
      `/api/v1/chats/${encodeURIComponent(matchId)}/messages${qs}`,
      { method: 'GET', authenticated: true }
    );
  },

  async sendMessage(matchId: string, text: string) {
    return apiRequest<{ message: ChatMessage }>(
      `/api/v1/chats/${encodeURIComponent(matchId)}/messages`,
      {
        method: 'POST',
        authenticated: true,
        body: { text },
      }
    );
  },

  // Module C: Likes & Premium
  async getLikes() {
    return apiRequest<{
      isPremium: boolean;
      totalCount: number;
      likes: Array<
        | DiscoverCard
        | {
            id: string;
            blurred: true;
            isPhotoVerified: boolean;
            isFreeNow: boolean;
          }
      >;
    }>('/api/v1/likes', {
      method: 'GET',
      authenticated: true,
    });
  },

  async getPremiumStatus() {
    return apiRequest<{
      isPremium: boolean;
      plan?: '1m' | '3m' | '6m';
      premiumExpiresAt?: string;
      isBoosted: boolean;
      boostedUntil?: string;
    }>('/api/v1/premium/status', {
      method: 'GET',
      authenticated: true,
    });
  },

  async subscribePremium(plan: '1m' | '3m' | '6m') {
    return apiRequest<{
      isPremium: boolean;
      plan: '1m' | '3m' | '6m';
      premiumExpiresAt: string;
    }>('/api/v1/premium/subscribe', {
      method: 'POST',
      authenticated: true,
      body: { plan, provider: 'mock' },
    });
  },

  async activateBoost() {
    return apiRequest<{ isBoosted: boolean; boostedUntil: string }>(
      '/api/v1/premium/boost',
      { method: 'POST', authenticated: true }
    );
  },

  // Module D & E: Edit Profile, Settings & Safety
  async editProfile(input: {
    media?: MediaItemPayload[];
    about_me?: AboutMeDetails;
    date_vibes?: DateVibesDetails;
    lets_chat_about?: LetsChatAboutDetails;
  }) {
    return apiRequest<{ user: Record<string, unknown> }>('/api/v1/profile/edit', {
      method: 'PATCH',
      authenticated: true,
      body: input,
    });
  },

  async updateSettings(input: {
    notifications?: { matches?: boolean; invites?: boolean; messages?: boolean };
    privacy?: { hideAge?: boolean; hideDistance?: boolean; incognito?: boolean };
    isPaused?: boolean;
  }) {
    return apiRequest<{
      settings: {
        notifications: { matches: boolean; invites: boolean; messages: boolean };
        privacy: { hideAge: boolean; hideDistance: boolean; incognito: boolean };
      };
      isPaused: boolean;
    }>('/api/v1/settings', {
      method: 'PATCH',
      authenticated: true,
      body: input,
    });
  },

  async deleteAccount() {
    return apiRequest<{ deleted: boolean }>('/api/v1/settings/account', {
      method: 'DELETE',
      authenticated: true,
    });
  },

  async getTrustedContacts() {
    return apiRequest<{ contacts: TrustedContact[] }>(
      '/api/v1/safety/trusted-contacts',
      { method: 'GET', authenticated: true }
    );
  },

  async addTrustedContact(input: {
    name: string;
    phone: string;
    relation: string;
  }) {
    return apiRequest<{ contact: TrustedContact }>(
      '/api/v1/safety/trusted-contacts',
      {
        method: 'POST',
        authenticated: true,
        body: input,
      }
    );
  },

  async deleteTrustedContact(contactId: string) {
    return apiRequest<{ deleted: boolean }>(
      `/api/v1/safety/trusted-contacts/${encodeURIComponent(contactId)}`,
      { method: 'DELETE', authenticated: true }
    );
  },

  async shareDatePlan(input: {
    matchId: string;
    spotName: string;
    scheduledTime: string;
  }) {
    return apiRequest<{
      shareId: string;
      ownerFirstName: string;
      matchFirstName: string;
      spotName: string;
      scheduledTime: string;
      expiresAt: string;
      trustedContactsCount: number;
    }>('/api/v1/safety/share-date', {
      method: 'POST',
      authenticated: true,
      body: input,
    });
  },

  async triggerSos(input: {
    dateId?: string;
    coordinates?: { latitude: number; longitude: number };
    notes?: string;
  }) {
    return apiRequest<{
      sosTriggered: boolean;
      eventId: string;
      trustedContactsAlerted: TrustedContact[];
    }>('/api/v1/safety/sos', {
      method: 'POST',
      authenticated: true,
      body: input,
    });
  },

  async reportAndBlock(input: {
    targetUserId: string;
    reason: 'Fake profile' | 'Rude' | 'Unsafe' | 'Spam' | 'Other';
    details?: string;
    blockUser: boolean;
  }) {
    return apiRequest<{
      reported: boolean;
      blocked: boolean;
      targetUserId: string;
    }>('/api/v1/safety/report-block', {
      method: 'POST',
      authenticated: true,
      body: input,
    });
  },

  async getBlockedUsers() {
    return apiRequest<{ blocked: BlockedUserItem[] }>(
      '/api/v1/safety/blocked',
      { method: 'GET', authenticated: true }
    );
  },

  async unblockUser(targetUserId: string) {
    return apiRequest<{ unblocked: boolean; targetUserId: string }>(
      `/api/v1/safety/blocked/${encodeURIComponent(targetUserId)}`,
      { method: 'DELETE', authenticated: true }
    );
  },
};
