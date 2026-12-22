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
  availabilityWindow?: AvailabilityWindowOption;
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
  vibe?: DiscoveryVibe;
  availabilityWindow?: AvailabilityWindowOption;
  intentions?: R1IntentionOption[];
  relationshipStructure?: RelationshipStructureOption;
  distanceBand: string | null;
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
  isOpenNow?: boolean;
  hours?: string;
  distanceFromMidpointMeters: number;
}

export interface MeetupRecord {
  id: string;
  matchId: string;
  users: [string, string];
  status: 'PENDING_CONFIRMATION' | 'CONFIRMED' | 'DATE_MODE_ACTIVE' | 'COMPLETED' | 'CANCELLED';
  version?: number;
  venueId: string;
  venueName: string;
  venueAddress?: string;
  lat: number;
  lng: number;
  confirmations: Record<string, string>;
  activatedAt?: string;
  checkinCycleNumber?: number;
  myCheckIn?: {
    status: 'PENDING' | 'ALL_GOOD' | 'NEED_HELP' | 'UNANSWERED';
    cycleNumber?: number;
  } | null;
  participantCheckIns?: Record<
    string,
    {
      status: 'PENDING' | 'ALL_GOOD' | 'NEED_HELP' | 'UNANSWERED';
      cycleNumber?: number;
    }
  >;
  nextCheckinAt?: string;
  startedAt?: string | null;
  datePlanId?: string;
  dateModeSessionId?: string;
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

export interface QuietHoursConfig {
  enabled: boolean;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  timezone: string;
}

export interface AccessibilityConfig {
  reducedMotion: boolean;
  textSize: 'small' | 'medium' | 'large';
  highContrast: boolean;
  hapticsEnabled: boolean;
}

export interface DataExportStatus {
  exportId: string;
  status: 'PENDING' | 'PROCESSING' | 'READY' | 'FAILED' | 'EXPIRED';
  expiresAt: string;
  createdAt: string;
  errorMessage?: string;
}

export interface UserSettingsPayload {
  settings: {
    notifications: {
      matches: boolean;
      invites: boolean;
      messages: boolean;
      promotions?: boolean;
      mutedMatchIds: string[];
      quietHours?: QuietHoursConfig;
    };
    privacy: {
      hideAge: boolean;
      hideDistance: boolean;
      incognito: boolean;
      invisibleMode?: boolean;
      visibility: 'public' | 'contacts-only' | 'hidden';
      showLastActive: boolean;
    };
    accessibility?: AccessibilityConfig;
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
    docType: 'DRIVING_LICENCE' | 'PASSPORT' | 'GOVT_ID';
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
    return apiRequest<{
      session: DiscoverySession | null;
      locationInvalidated?: boolean;
    }>(
      '/api/v1/discovery/status',
      { method: 'GET', authenticated: true }
    );
  },

  startDiscovery(body: {
    vibe: DiscoveryVibe;
    availabilityWindow?: AvailabilityWindowOption;
    verifiedOnly?: boolean;
    womenFirstOnly?: boolean;
  }) {
    return apiRequest<{ session: DiscoverySession }>('/api/v1/discovery/start', {
      method: 'POST',
      authenticated: true,
      body,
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
  updateLocation(body: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
    capturedAt?: string;
  }) {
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

  getNearby(filters?: {
    maxDistanceKm?: number;
    minAge?: number;
    maxAge?: number;
    freeNowOnly?: boolean;
    intentions?: R1IntentionOption[];
  }) {
    const qs = new URLSearchParams();
    if (filters?.maxDistanceKm !== undefined) {
      qs.set('maxDistanceKm', String(filters.maxDistanceKm));
    }
    if (filters?.minAge !== undefined) {
      qs.set('minAge', String(filters.minAge));
    }
    if (filters?.maxAge !== undefined) {
      qs.set('maxAge', String(filters.maxAge));
    }
    if (filters?.freeNowOnly !== undefined) {
      qs.set('freeNowOnly', String(filters.freeNowOnly));
    }
    if (filters?.intentions && filters.intentions.length > 0) {
      qs.set('intentions', filters.intentions.join(','));
    }
    const query = qs.toString();
    return apiRequest<{
      nearby: NearbyRadarUser[];
      recentAreaCount: number;
    }>(`/api/v1/nearby${query ? `?${query}` : ''}`, {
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
      sharedInterests?: string[];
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
      };
      icebreakers?: string[];
      sharedInterests?: string[];
    }>(`/api/v1/interest/${interestId}/respond`, {
      method: 'POST',
      authenticated: true,
      body: { action },
    });
  },

  withdrawInterest(interestId: string) {
    return apiRequest<{
      status: 'WITHDRAWN';
      interest: {
        id: string;
        status: string;
        respondedAt?: string;
      };
    }>(`/api/v1/interest/${interestId}/withdraw`, {
      method: 'POST',
      authenticated: true,
    });
  },

  getPendingSentInterests() {
    return apiRequest<{
      interests: {
        id: string;
        toUserId: string;
        toName: string;
        status: string;
        expiresAt: string;
        createdAt: string;
      }[];
    }>('/api/v1/interest/pending', {
      method: 'GET',
      authenticated: true,
    });
  },

  getInterestStatus(interestId: string) {
    return apiRequest<{
      interest: {
        id: string;
        fromUserId: string;
        toUserId: string;
        toName: string;
        status: 'PENDING' | 'ACCEPTED' | 'SKIPPED' | 'EXPIRED' | 'WITHDRAWN';
        expiresAt: string;
      };
      matchId?: string;
      sharedInterests?: string[];
    }>(`/api/v1/interest/${encodeURIComponent(interestId)}`, {
      method: 'GET',
      authenticated: true,
    });
  },

  // Match Unmatch & Mutual Location Consent
  unmatch(matchId: string, reason?: string) {
    return apiRequest<{
      unmatched: boolean;
      matchId: string;
      peerUserId?: string;
      reason?: string;
    }>(
      `/api/v1/matches/${matchId}/unmatch`,
      { method: 'POST', authenticated: true, body: reason ? { reason } : {} }
    );
  },

  getLocationConsent(matchId: string) {
    return apiRequest<LocationConsentResponse>(
      `/api/v1/matches/${matchId}/location-consent`,
      { method: 'GET', authenticated: true }
    );
  },

  updateLocationConsent(matchId: string, enabled: boolean, durationMinutes?: number) {
    return apiRequest<LocationConsentResponse>(
      `/api/v1/matches/${matchId}/location-consent`,
      {
        method: 'POST',
        authenticated: true,
        body: { enabled, ...(durationMinutes !== undefined ? { durationMinutes } : {}) },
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
    version?: number;
  }) {
    return apiRequest<MeetupRecord>('/api/v1/meetup/confirm', {
      method: 'POST',
      authenticated: true,
      body,
    });
  },

  getMeetupByMatch(matchId: string) {
    return apiRequest<MeetupRecord | null>(`/api/v1/meetup/match/${matchId}`, {
      method: 'GET',
      authenticated: true,
    });
  },

  getMeetup(meetupId: string) {
    return apiRequest<MeetupRecord>(`/api/v1/meetup/${meetupId}`, {
      method: 'GET',
      authenticated: true,
    });
  },

  getActiveDateMode() {
    return apiRequest<{ activeMeetup: MeetupRecord | null }>('/api/v1/meetup/active', {
      method: 'GET',
      authenticated: true,
    });
  },

  startDateModeForDate(dateId: string) {
    return apiRequest<MeetupRecord>(
      `/api/v1/meetup/for-date/${encodeURIComponent(dateId)}/start`,
      {
        method: 'POST',
        authenticated: true,
      }
    );
  },

  startDateMode(meetupId: string) {
    return apiRequest<MeetupRecord>(`/api/v1/meetup/${meetupId}/start`, {
      method: 'POST',
      authenticated: true,
    });
  },

  checkinMeetup(
    meetupId: string,
    status: 'ALL_GOOD' | 'NEED_HELP',
    cycleNumber?: number
  ) {
    return apiRequest<{ meetup: MeetupRecord; sosRecommended: boolean }>(
      `/api/v1/meetup/${meetupId}/checkin`,
      {
        method: 'POST',
        authenticated: true,
        body: {
          status,
          ...(cycleNumber !== undefined ? { cycleNumber } : {}),
        },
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
      safeHomeDeliveryStatus?:
        | 'NOT_REQUESTED'
        | 'NO_CONFIRMED_CONTACTS'
        | 'DEV_LOGGED'
        | 'PROVIDER_UNCONFIGURED'
        | 'SENT'
        | 'PARTIAL'
        | 'FAILED';
      safeHomeDeliveredCount?: number;
      safeHomeFailedCount?: number;
    }>(`/api/v1/meetup/${meetupId}/end`, {
      method: 'POST',
      authenticated: true,
      body,
    });
  },

  // SOS
  getActiveSos(source?: 'DATE_MODE' | 'SAFETY_CENTER') {
    const query = source ? `?source=${source}` : '';
    return apiRequest<{
      activeSos: {
        id: string;
        meetupId?: string | null;
        source: 'DATE_MODE' | 'SAFETY_CENTER';
        status: string;
        locationUnavailable: boolean;
        deliveryStatus?:
          | 'PENDING'
          | 'SENT'
          | 'DEV_LOGGED'
          | 'PROVIDER_UNCONFIGURED'
          | 'PROVIDER_FAILED'
          | 'PARTIAL'
          | 'NO_CONTACTS';
        ackAt?: string | null;
        dispatchedCount?: number;
        failedCount?: number;
        failedRecipients?: { id: string; name: string; phone: string }[];
        liveTrackingUrl?: string;
        emergencyNumber?: string | null;
        expiresAt: string | null;
        createdAt: string;
      }[];
    }>(`/api/v1/sos/active${query}`, {
      authenticated: true,
    });
  },

  triggerSos(body: {
    lat?: number;
    lng?: number;
    locationUnavailable?: boolean;
    meetupId?: string;
    clientOperationId?: string;
  }) {
    return apiRequest<{
      sosEvent: SosEventRecord;
      liveTrackingUrl: string;
      alertDispatched: boolean;
      deliveryStatus:
        | 'PENDING'
        | 'SENT'
        | 'PARTIAL'
        | 'DEV_LOGGED'
        | 'PROVIDER_UNCONFIGURED'
        | 'NO_CONTACTS'
        | 'PROVIDER_FAILED';
      ackAt?: string | null;
      dispatchedCount?: number;
      failedCount?: number;
      trustedContactsCount?: number;
      failedRecipients?: { id: string; name: string; phone: string }[];
      emergencyNumber?: string | null;
    }>('/api/v1/sos/trigger', {
      method: 'POST',
      authenticated: true,
      body,
      timeoutMs: 6000,
    });
  },

  retrySos(sosId: string) {
    return apiRequest<{
      sosEvent: SosEventRecord;
      liveTrackingUrl: string;
      alertDispatched: boolean;
      deliveryStatus:
        | 'PENDING'
        | 'SENT'
        | 'PARTIAL'
        | 'DEV_LOGGED'
        | 'PROVIDER_UNCONFIGURED'
        | 'NO_CONTACTS'
        | 'PROVIDER_FAILED';
      ackAt?: string | null;
      dispatchedCount?: number;
      failedCount?: number;
      trustedContactsCount?: number;
      failedRecipients?: { id: string; name: string; phone: string }[];
      emergencyNumber?: string | null;
    }>(`/api/v1/sos/${encodeURIComponent(sosId)}/retry`, {
      method: 'POST',
      authenticated: true,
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
      promotions: boolean;
      quietHours: QuietHoursConfig;
    }>;
    privacy?: Partial<{
      hideAge: boolean;
      hideDistance: boolean;
      incognito: boolean;
      invisibleMode: boolean;
      visibility: 'public' | 'contacts-only' | 'hidden';
      showLastActive: boolean;
    }>;
    accessibility?: Partial<AccessibilityConfig>;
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

  deleteAccount(reauthToken: string, exitReason?: string) {
    return apiRequest<{
      deleted: boolean;
      gracePeriodDays?: number;
      purgeAfterAt?: string;
    }>('/api/v1/settings/account', {
      method: 'DELETE',
      authenticated: true,
      body: {
        reauthToken,
        ...(exitReason ? { exitReason } : {}),
      },
    });
  },

  requestDataExport(reauthToken: string) {
    return apiRequest<DataExportStatus>('/api/v1/exports', {
      method: 'POST',
      authenticated: true,
      body: { reauthToken },
    });
  },

  getDataExportStatus(exportId: string) {
    return apiRequest<DataExportStatus>(`/api/v1/exports/${exportId}`, {
      method: 'GET',
      authenticated: true,
    });
  },

  downloadDataExport(exportId: string) {
    return apiRequest<Record<string, unknown>>(
      `/api/v1/exports/${exportId}/download`,
      {
        method: 'GET',
        authenticated: true,
      }
    );
  },
};
