import type {
  AvailabilityWindowOption,
  R1IntentionOption,
  RelationshipStructureOption,
} from '../schemas/intentAvailabilitySchema';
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
  intentions?: R1IntentionOption[];
}

export interface DiscoverCard {
  id: string;
  name: string;
  age: number | null;
  gender?: string;
  occupation?: string;
  city?: string;
  distanceBand: string | null; // Coarse distance band for privacy (e.g., "~500 m")
  isPhotoVerified: boolean;
  isFreeNow: boolean;
  freeNowMinutesLeft: number | null;
  isBoosted: boolean;
  vibe?: string;
  sharedTopicsCount?: number;
  interestId?: string;
  interestExpiresAt?: string;
  intentions?: R1IntentionOption[];
  relationshipStructure?: RelationshipStructureOption;
  availabilityWindow?: AvailabilityWindowOption;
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
  address?: string;
  hours?: string;
  utcOffsetMinutes?: number;
  weekdayText?: string[];
  directionsUrl?: string;
  verifiedStatus?: string;
  isOpenNow?: boolean;
  accessibility?: string;
  distanceKm: number;
  safetyTag: string;
  lat?: number;
  lng?: number;
  provider?: string;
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
  scheduledFor?: string;
  expiresAt?: string;
  mode?: 'NOW' | 'LATER';
  activity?: string;
  budgetTier?: string;
  address?: string;
  hours?: string;
  accessibility?: string;
  lat?: number;
  lng?: number;
  provider?: string;
  placeId?: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'RESCHEDULED' | 'EXPIRED' | 'CANCELLED';
  version: number;
  revisionCount?: number;
  datePlanId?: string;
}

export interface UpcomingDateItem {
  planId: string;
  dateId: string;
  matchId: string;
  status: 'PROPOSED' | 'COUNTERED' | 'CONFIRMED';
  inviteStatus: DateInviteRecord['status'];
  bothApproved: boolean;
  dateModeActive: boolean;
  version: number;
  revisionCount: number;
  proposerId: string;
  mode: 'NOW' | 'LATER';
  activity: string;
  budgetTier: string;
  scheduledFor: string;
  scheduledTime: string;
  expiresAt?: string;
  venue: {
    provider: string;
    externalId: string;
    name: string;
    address?: string;
    hours?: string;
    accessibility?: string;
    lat?: number;
    lng?: number;
  };
  distanceKm: number;
  peer: {
    id: string;
    name: string;
    age: number | null;
    city?: string;
  };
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
  scheduledTime?: string;
  venueName?: string;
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
  isFailed?: boolean;
}

export interface TrustedContact {
  id: string;
  name: string;
  phone: string;
  relation?: string;
  consentConfirmed?: boolean;
  confirmedAt?: string;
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
    if (params.intentions && params.intentions.length > 0) {
      qs.set('intentions', params.intentions.join(','));
    }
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

  async swipe(targetUserId: string, action: 'LIKE' | 'PASS') {
    return apiRequest<{
      matched: boolean;
      match?: { id: string; status: string; expiresAt: string };
      interest?: { id: string; status: string; expiresAt: string };
      sharedInterests?: string[];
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

  async getDateSpots(matchId: string, activity?: string) {
    const qs = new URLSearchParams({ matchId });
    if (activity) qs.set('activity', activity);
    return apiRequest<{ spots: CuratedDateSpot[]; providerStatus?: string }>(
      `/api/v1/dates/spots?${qs.toString()}`,
      { method: 'GET', authenticated: true }
    );
  },

  async sendDateInvite(input: {
    clientProposalId?: string;
    matchId: string;
    spotName: string;
    spotCategory: string;
    distanceKm: number;
    scheduledTime: string;
    scheduledFor?: string;
    timezoneOffsetMinutes?: number;
    mode?: 'NOW' | 'LATER';
    activity?: string;
    budgetTier?: string;
    address?: string;
    hours?: string;
    accessibility?: string;
    lat?: number;
    lng?: number;
    provider?: string;
    placeId?: string;
  }) {
    return apiRequest<{ dateInvite: DateInviteRecord }>('/api/v1/dates/invite', {
      method: 'POST',
      authenticated: true,
      body: input,
    });
  },

  async respondToDateInvite(
    dateId: string,
    input: {
      action: 'ACCEPT' | 'DECLINE' | 'RESCHEDULE' | 'CANCEL';
      version: number;
      scheduledTime?: string;
      scheduledFor?: string;
      timezoneOffsetMinutes?: number;
      spotName?: string;
      spotCategory?: string;
      distanceKm?: number;
      activity?: string;
      budgetTier?: string;
      address?: string;
      hours?: string;
      accessibility?: string;
      lat?: number;
      lng?: number;
      provider?: string;
      placeId?: string;
      rescheduleConfirmed?: boolean;
    }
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

  async getDateDetails(dateId: string) {
    return apiRequest<{
      dateInvite: DateInviteRecord;
      bothApproved: boolean;
      dateModeActive: boolean;
      meetupId?: string | null;
      dateModeSessionId?: string | null;
      dateModeStatus?: string | null;
      startedAt?: string | null;
      arrivalStatuses?: Record<string, { status: 'NONE' | 'EN_ROUTE' | 'ARRIVED' | 'CANCELLED'; updatedAt: string }>;
      myArrivalStatus?: 'NONE' | 'EN_ROUTE' | 'ARRIVED' | 'CANCELLED';
      peerArrivalStatus?: 'NONE' | 'EN_ROUTE' | 'ARRIVED' | 'CANCELLED';
      peer: { id: string; name: string };
    }>(`/api/v1/dates/${encodeURIComponent(dateId)}`, {
      method: 'GET',
      authenticated: true,
    });
  },

  async cancelDate(dateId: string) {
    return apiRequest<{ dateInvite: DateInviteRecord; match: MatchItem }>(
      `/api/v1/dates/${encodeURIComponent(dateId)}/cancel`,
      {
        method: 'POST',
        authenticated: true,
      }
    );
  },

  async getUpcomingDates() {
    return apiRequest<{ dates: UpcomingDateItem[] }>('/api/v1/dates/upcoming', {
      method: 'GET',
      authenticated: true,
    });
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

  async updateArrivalStatus(
    dateId: string,
    status: 'NONE' | 'EN_ROUTE' | 'ARRIVED' | 'CANCELLED'
  ) {
    return apiRequest<{
      status: string;
      duplicate: boolean;
      arrivalStatuses?: Record<string, { status: string; updatedAt: string }>;
    }>(
      `/api/v1/dates/${encodeURIComponent(dateId)}/arrival`,
      {
        method: 'PATCH',
        authenticated: true,
        body: { status },
      }
    );
  },

  async getDirections(dateId: string, input: {
    originLat: number;
    originLng: number;
    travelMode?: 'DRIVING' | 'WALKING' | 'TRANSIT' | 'BICYCLING';
    arrivalTime?: string;
  }) {
    const qs = new URLSearchParams();
    qs.set('originLat', String(input.originLat));
    qs.set('originLng', String(input.originLng));
    if (input.travelMode) qs.set('travelMode', input.travelMode);
    if (input.arrivalTime) qs.set('arrivalTime', input.arrivalTime);
    return apiRequest<{
      durationSeconds: number;
      distanceMeters: number;
      polyline?: string;
      departureTime: string;
      arrivalTime: string;
      recommendedDepartureTime: string;
      steps: {
        instruction: string;
        distanceMeters: number;
        durationSeconds: number;
        startLocation: { lat: number; lng: number };
        endLocation: { lat: number; lng: number };
      }[];
      trafficConditions?: 'UNKNOWN' | 'LIGHT' | 'MODERATE' | 'HEAVY';
      venue?: {
        name: string;
        address?: string;
        lat: number;
        lng: number;
        placeId?: string;
        directionsUrl: string;
      };
    }>(`/api/v1/dates/${encodeURIComponent(dateId)}/directions?${qs.toString()}`, {
      method: 'GET',
      authenticated: true,
    });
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

  async sendMessage(matchId: string, text: string, clientMessageId?: string) {
    return apiRequest<{ message: ChatMessage }>(
      `/api/v1/chats/${encodeURIComponent(matchId)}/messages`,
      {
        method: 'POST',
        authenticated: true,
        body: {
          text,
          ...(clientMessageId ? { clientMessageId } : {}),
        },
      }
    );
  },

  // Community Rules (1.011)
  async acceptCommunityRules(accepted: boolean) {
    return apiRequest<{
      accepted: boolean;
      communityRulesAcceptedAt: string;
    }>('/api/v1/profile/community-rules', {
      method: 'POST',
      authenticated: true,
      body: { accepted },
    });
  },

  // Module C: Likes (Free & Unblurred in R1)
  async getLikes() {
    return apiRequest<{
      isPremium: boolean;
      totalCount: number;
      likes: DiscoverCard[];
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

  async subscribePremium(
    plan: '1m' | '3m' | '6m',
    provider: 'revenuecat' | 'stripe' = 'stripe'
  ) {
    return apiRequest<{
      isPremium: boolean;
      plan: '1m' | '3m' | '6m';
      premiumExpiresAt: string;
    }>('/api/v1/premium/subscribe', {
      method: 'POST',
      authenticated: true,
      body: { plan, provider },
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

  async getSettings() {
    return apiRequest<{
      settings: {
        notifications: {
          matches: boolean;
          invites: boolean;
          messages: boolean;
          mutedMatchIds?: string[];
        };
        privacy: { hideAge: boolean; hideDistance: boolean; incognito: boolean };
        isPaused: boolean;
        isPhotoVerified: boolean;
      };
    }>('/api/v1/settings', {
      method: 'GET',
      authenticated: true,
    });
  },

  async updateSettings(input: {
    notifications?: {
      matches?: boolean;
      invites?: boolean;
      messages?: boolean;
      mutedMatchIds?: string[];
    };
    privacy?: { hideAge?: boolean; hideDistance?: boolean; incognito?: boolean };
    isPaused?: boolean;
  }) {
    return apiRequest<{
      settings: {
        notifications: { matches: boolean; invites: boolean; messages: boolean; mutedMatchIds?: string[] };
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
    return apiRequest<{
      contact: TrustedContact;
      optInDeliveryStatus?: 'SENT' | 'DEV_LOGGED' | 'PROVIDER_UNCONFIGURED' | 'PROVIDER_FAILED';
    }>(
      '/api/v1/safety/trusted-contacts',
      {
        method: 'POST',
        authenticated: true,
        body: input,
      }
    );
  },

  async updateTrustedContact(
    contactId: string,
    input: { name?: string; phone?: string; relation?: string }
  ) {
    return apiRequest<{
      contact: TrustedContact;
      phoneChanged: boolean;
      consentStatus: 'PENDING' | 'CONFIRMED' | 'DECLINED' | 'REVOKED';
      optInDeliveryStatus?: 'SENT' | 'DEV_LOGGED' | 'PROVIDER_UNCONFIGURED' | 'PROVIDER_FAILED';
    }>(
      `/api/v1/safety/trusted-contacts/${encodeURIComponent(contactId)}`,
      {
        method: 'PATCH',
        authenticated: true,
        body: input,
      }
    );
  },

  async resendTrustedContactOptIn(contactId: string) {
    return apiRequest<{
      contact: TrustedContact;
      optInDeliveryStatus: 'SENT' | 'DEV_LOGGED' | 'PROVIDER_UNCONFIGURED' | 'PROVIDER_FAILED';
      alreadyConfirmed?: boolean;
    }>(
      `/api/v1/safety/trusted-contacts/${encodeURIComponent(contactId)}/resend-opt-in`,
      {
        method: 'POST',
        authenticated: true,
      }
    );
  },

  async deleteTrustedContact(contactId: string) {
    return apiRequest<{ deleted: boolean }>(
      `/api/v1/safety/trusted-contacts/${encodeURIComponent(contactId)}`,
      { method: 'DELETE', authenticated: true }
    );
  },

  async readSharedPlan(id: string) {
    return apiRequest<{ spotName: string; scheduledTime: string; expiresAt: string }>(
      '/api/v1/safety/share-date/' + encodeURIComponent(id), { authenticated: true }
    );
  },

  async listActiveSharedPlans(matchId: string) {
    return apiRequest<{
      links: {
        shareId: string;
        shareUrl: string;
        matchId: string;
        spotName: string;
        scheduledTime: string;
        expiresAt: string;
        createdAt: string;
      }[];
    }>(
      `/api/v1/safety/share-date/active/${encodeURIComponent(matchId)}`,
      { method: 'GET', authenticated: true }
    );
  },

  async revokeSharedPlan(id: string) {
    return apiRequest('/api/v1/safety/share-date/' + encodeURIComponent(id), { method: 'DELETE', authenticated: true });
  },

  async shareDatePlan(input: {
    planId: string;
    planVersion: number;
    matchId: string;
    spotName: string;
    scheduledTime: string;
    expiryHours?: 1 | 4 | 8 | 24;
    recipientContactIds: string[];
  }) {
    return apiRequest<{
      shareId: string;
      shareUrl?: string;
      ownerFirstName: string;
      matchFirstName: string;
      spotName: string;
      scheduledTime: string;
      expiresAt: string;
      expiryHours?: number;
      trustedContactsCount: number;
      deliveryStatus?:
        | 'SENT'
        | 'PARTIAL'
        | 'DEV_LOGGED'
        | 'PROVIDER_UNCONFIGURED'
        | 'NO_CONTACTS'
        | 'PROVIDER_FAILED';
      deliveredCount?: number;
      failedCount?: number;
      deliveredToNames?: string[];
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
      sosEventId?: string;
      liveTrackingUrl?: string;
      alertDispatched: boolean;
      deliveryStatus:
        | 'SENT'
        | 'PARTIAL'
        | 'DEV_LOGGED'
        | 'PROVIDER_UNCONFIGURED'
        | 'NO_CONTACTS'
        | 'PROVIDER_FAILED';
      ackAt?: string | null;
      dispatchedCount: number;
      failedCount: number;
      trustedContactsCount: number;
      failedRecipients?: { id: string; name: string; phone: string }[];
      emergencyNumber?: string | null;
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

  async reportUser(input: {
    targetUserId: string;
    reason: 'Fake profile' | 'Rude' | 'Unsafe' | 'Spam' | 'Other';
    details?: string;
  }) {
    return apiRequest<{
      reported: boolean;
      targetUserId: string;
    }>('/api/v1/safety/report', {
      method: 'POST',
      authenticated: true,
      body: input,
    });
  },

  async blockUser(input: { targetUserId: string; reason?: string }) {
    return apiRequest<{
      blocked: boolean;
      targetUserId: string;
    }>('/api/v1/safety/block', {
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
