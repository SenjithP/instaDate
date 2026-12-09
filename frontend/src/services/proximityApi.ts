import type {
  AboutMeDetails,
  DateVibesDetails,
  LetsChatAboutDetails,
  MediaItemPayload,
} from '../schemas/mediaPromptsSchema';
import { apiRequest } from './apiClient';

export type DiscoveryVibe =
  | 'Coffee now'
  | 'Walk'
  | 'Just chat'
  | 'Quick bite';

export interface EmergencyContactRecord {
  id: string;
  name: string;
  phone: string;
  relation?: string;
  consentConfirmed: boolean;
  confirmedAt?: string;
}

export interface DiscoverySession {
  id: string;
  vibe: DiscoveryVibe;
  verifiedOnly: boolean;
  womenFirstOnly: boolean;
  expiresAt: string;
}

export interface NearbyRadarUser {
  userId: string;
  name: string;
  age: number | null;
  gender?: string;
  primaryPhoto: string | null;
  media?: MediaItemPayload[];
  isPhotoVerified: boolean;
  vibe: DiscoveryVibe;
  distanceBand: string;
  approximateDistanceMeters?: number;
  approximateAngleDeg: number;
  sharedTopicsCount: number;
  about_me?: AboutMeDetails | null;
  date_vibes?: DateVibesDetails | null;
  lets_chat_about?: LetsChatAboutDetails | null;
}

export interface SuggestedVenue {
  venueId: string;
  name: string;
  category: 'cafe' | 'restaurant' | 'park';
  address: string;
  lat: number;
  lng: number;
  isOpenNow: boolean;
  distanceFromMidpointMeters: number;
}

export interface MeetupRecord {
  id: string;
  matchId: string;
  users: [string, string];
  status: 'PENDING_CONFIRMATION' | 'DATE_MODE_ACTIVE' | 'COMPLETED' | 'CANCELLED';
  venueId: string;
  venueName: string;
  venueAddress?: string;
  lat: number;
  lng: number;
  confirmations: Record<string, string>;
  activatedAt?: string;
  nextCheckinAt?: string;
  lastCheckinAt?: string;
  lastCheckinStatus?: 'ALL_GOOD' | 'NEED_HELP';
  endedAt?: string;
  reachedHomeSafely?: boolean;
}

export interface LocationConsentResponse {
  active: boolean;
  compassAvailable?: boolean;
  myConsent: boolean;
  peerConsent: boolean;
  expiresAt: string | null;
  bearingDeg?: number;
  approximateDistanceMeters?: number;
  cardinalDirection?: string;
}

export interface SosEventRecord {
  id: string;
  userId: string;
  meetupId?: string;
  partnerUserId?: string;
  trackingToken: string;
  status: 'ACTIVE' | 'CANCELLED' | 'RESOLVED';
  latestLat: number;
  latestLng: number;
}

export interface UserSettingsPayload {
  settings: {
    notifications: {
      matches: boolean;
      invites: boolean;
      messages: boolean;
    };
    privacy: {
      hideAge: boolean;
      hideDistance: boolean;
      incognito: boolean;
    };
    verifiedOnly: boolean;
    womenFirstOnly: boolean;
  };
  isPaused: boolean;
  isPhotoVerified: boolean;
}

export const proximityApi = {
  // Emergency Contact
  getEmergencyContact() {
    return apiRequest<{ contact: EmergencyContactRecord | null }>(
      '/api/v1/emergency-contact',
      { method: 'GET', authenticated: true }
    );
  },

  saveEmergencyContact(body: {
    name: string;
    phone: string;
    relation?: string;
  }) {
    return apiRequest<{
      contact: EmergencyContactRecord;
      devConfirmUrl?: string;
      consentToken?: string;
    }>('/api/v1/emergency-contact', {
      method: 'POST',
      authenticated: true,
      body,
    });
  },

  // KYC
  submitKyc(body: {
    docType: 'AADHAAR' | 'PASSPORT' | 'DRIVING_LICENSE' | 'PAN';
    consentAccepted: boolean;
  }) {
    return apiRequest<{
      userId: string;
      docType: string;
      result: string;
      reviewedAt: string;
    }>('/api/v1/profile/kyc/submit', {
      method: 'POST',
      authenticated: true,
      body,
    });
  },

  // Discovery (90-min session)
  getDiscoveryStatus() {
    return apiRequest<{ session: DiscoverySession | null }>(
      '/api/v1/discovery/status',
      { method: 'GET', authenticated: true }
    );
  },

  startDiscovery(body: {
    vibe: DiscoveryVibe;
    verifiedOnly?: boolean;
    womenFirstOnly?: boolean;
  }) {
    return apiRequest<{ session: DiscoverySession }>('/api/v1/discovery/start', {
      method: 'POST',
      authenticated: true,
      body,
    });
  },

  extendDiscovery() {
    return apiRequest<{ session: DiscoverySession }>('/api/v1/discovery/extend', {
      method: 'POST',
      authenticated: true,
      body: {},
    });
  },

  stopDiscovery() {
    return apiRequest<{ stopped: boolean }>('/api/v1/discovery/stop', {
      method: 'POST',
      authenticated: true,
      body: {},
    });
  },

  setNotifyMe(enabled: boolean) {
    return apiRequest<{ notifyWhenNearby: boolean }>(
      '/api/v1/discovery/notify-me',
      {
        method: 'POST',
        authenticated: true,
        body: { enabled },
      }
    );
  },

  // Radar
  updateLocation(body: { latitude: number; longitude: number }) {
    return apiRequest<{
      updated: boolean;
      geohash: string;
      updatedAt: string;
    }>('/api/v1/location/update', {
      method: 'POST',
      authenticated: true,
      body,
    });
  },

  getNearby() {
    return apiRequest<{
      nearby: NearbyRadarUser[];
      recentAreaCount: number;
    }>('/api/v1/nearby', {
      method: 'GET',
      authenticated: true,
    });
  },

  // Interests & No-Ghost Match
  sendInterest(body: { toUserId: string; action: 'INTERESTED' | 'SKIP' }) {
    return apiRequest<{
      action: 'INTERESTED' | 'SKIP';
      skipped?: boolean;
      matched?: boolean;
      alreadyPending?: boolean;
      interest?: {
        id: string;
        fromUserId: string;
        toUserId: string;
        status: string;
        expiresAt: string;
      };
      match?: {
        id: string;
        users: [string, string];
        status: string;
        firstMessageExpiresAt?: string;
      };
      icebreakers?: string[];
    }>('/api/v1/interest', {
      method: 'POST',
      authenticated: true,
      body,
    });
  },

  respondToInterest(interestId: string, action: 'ACCEPT' | 'SKIP') {
    return apiRequest<{
      status: 'ACCEPTED' | 'SKIPPED';
      match?: {
        id: string;
        users: [string, string];
        status: string;
        firstMessageExpiresAt?: string;
      };
      icebreakers?: string[];
    }>(`/api/v1/interest/${interestId}/respond`, {
      method: 'POST',
      authenticated: true,
      body: { action },
    });
  },

  // Match Unmatch & Mutual Location Consent
  unmatch(matchId: string) {
    return apiRequest<{ unmatched: boolean; matchId: string }>(
      `/api/v1/matches/${matchId}/unmatch`,
      { method: 'POST', authenticated: true, body: {} }
    );
  },

  getLocationConsent(matchId: string) {
    return apiRequest<LocationConsentResponse>(
      `/api/v1/matches/${matchId}/location-consent`,
      { method: 'GET', authenticated: true }
    );
  },

  updateLocationConsent(matchId: string, enabled: boolean) {
    return apiRequest<LocationConsentResponse>(
      `/api/v1/matches/${matchId}/location-consent`,
      {
        method: 'POST',
        authenticated: true,
        body: { enabled },
      }
    );
  },

  // Meet Now & Date Mode
  suggestMeetups(matchId: string) {
    return apiRequest<{
      matchId: string;
      midpoint: { lat: number; lng: number };
      venues: SuggestedVenue[];
    }>('/api/v1/meetup/suggest', {
      method: 'POST',
      authenticated: true,
      body: { matchId },
    });
  },

  confirmMeetup(body: {
    matchId: string;
    venueId: string;
    venueName: string;
    venueAddress?: string;
    lat: number;
    lng: number;
  }) {
    return apiRequest<MeetupRecord>('/api/v1/meetup/confirm', {
      method: 'POST',
      authenticated: true,
      body,
    });
  },

  checkinMeetup(meetupId: string, status: 'ALL_GOOD' | 'NEED_HELP') {
    return apiRequest<{ meetup: MeetupRecord; sosRecommended: boolean }>(
      `/api/v1/meetup/${meetupId}/checkin`,
      {
        method: 'POST',
        authenticated: true,
        body: { status },
      }
    );
  },

  endMeetup(
    meetupId: string,
    body: {
      reachedHomeSafely: boolean;
      notifyEmergencyContact?: boolean;
      feltSafe?: boolean;
      wouldMeetAgain?: boolean;
    }
  ) {
    return apiRequest<{
      meetup: MeetupRecord;
      emergencyContactNotified: boolean;
    }>(`/api/v1/meetup/${meetupId}/end`, {
      method: 'POST',
      authenticated: true,
      body,
    });
  },

  // SOS
  triggerSos(body: { lat: number; lng: number; meetupId?: string }) {
    return apiRequest<{
      sosEvent: SosEventRecord;
      liveTrackingUrl: string;
      alertDispatched: boolean;
    }>('/api/v1/sos/trigger', {
      method: 'POST',
      authenticated: true,
      body,
      timeoutMs: 6000,
    });
  },

  updateSosLocation(sosId: string, body: { lat: number; lng: number }) {
    return apiRequest<{ sosEvent: SosEventRecord }>(
      `/api/v1/sos/${sosId}/location`,
      {
        method: 'POST',
        authenticated: true,
        body,
      }
    );
  },

  cancelSos(sosId?: string) {
    return apiRequest<{ cancelledCount: number }>('/api/v1/sos/cancel', {
      method: 'POST',
      authenticated: true,
      body: sosId ? { sosId } : {},
    });
  },

  // Settings
  getSettings() {
    return apiRequest<UserSettingsPayload>('/api/v1/settings', {
      method: 'GET',
      authenticated: true,
    });
  },

  updateSettings(body: {
    notifications?: Partial<{
      matches: boolean;
      invites: boolean;
      messages: boolean;
    }>;
    privacy?: Partial<{
      hideAge: boolean;
      hideDistance: boolean;
      incognito: boolean;
    }>;
    isPaused?: boolean;
    verifiedOnly?: boolean;
    womenFirstOnly?: boolean;
  }) {
    return apiRequest<{
      settings: UserSettingsPayload['settings'];
      isPaused: boolean;
    }>('/api/v1/settings', {
      method: 'PATCH',
      authenticated: true,
      body,
    });
  },

  deleteAccount(exitReason?: string) {
    return apiRequest<{ deleted: boolean }>('/api/v1/settings/account', {
      method: 'DELETE',
      authenticated: true,
      body: exitReason ? { exitReason } : {},
    });
  },
};
