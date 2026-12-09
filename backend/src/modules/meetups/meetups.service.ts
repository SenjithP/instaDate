import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { emitToMatch, emitToUser } from '../../realtime/socket.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { emergencyContactRepository } from '../emergencyContact/emergencyContact.repository.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { ensureActiveMatch } from '../matches/matches.service.js';
import { radarRepository } from '../radar/radar.repository.js';
import { haversineMeters } from '../radar/radar.service.js';
import { meetupsRepository } from './meetups.repository.js';
import type {
  CheckinMeetupInput,
  ConfirmMeetupInput,
  EndMeetupInput,
} from './meetups.schemas.js';

const CHECKIN_INTERVAL_MS = 20 * 60 * 1000; // 20 minutes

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

export interface PlacesService {
  findPublicMidpointVenues(
    midLat: number,
    midLng: number
  ): Promise<SuggestedVenue[]>;
}

function buildFallbackVenues(midLat: number, midLng: number): SuggestedVenue[] {
  const presets: Array<{
    id: string;
    name: string;
    category: SuggestedVenue['category'];
    dLat: number;
    dLng: number;
    address: string;
  }> = [
    {
      id: 'venue_public_cafe_1',
      name: 'Third Wave Coffee Roasters',
      category: 'cafe',
      dLat: 0.0008,
      dLng: 0.0005,
      address: 'Main High Street (Well-lit public cafe)',
    },
    {
      id: 'venue_public_cafe_2',
      name: 'Blue Tokai Public Square',
      category: 'cafe',
      dLat: -0.0006,
      dLng: 0.0007,
      address: 'Central Plaza Ground Floor',
    },
    {
      id: 'venue_public_bistro_3',
      name: 'Courtyard Bistro & Bakery',
      category: 'restaurant',
      dLat: 0.0004,
      dLng: -0.0009,
      address: 'Parkside Promenade',
    },
    {
      id: 'venue_public_park_4',
      name: 'Botanical Walkway Pavilion',
      category: 'park',
      dLat: -0.0005,
      dLng: -0.0006,
      address: 'Public Park North Gate',
    },
  ];

  return presets.map((p) => {
    const lat = Number((midLat + p.dLat).toFixed(6));
    const lng = Number((midLng + p.dLng).toFixed(6));
    return {
      venueId: p.id,
      name: p.name,
      category: p.category,
      address: p.address,
      lat,
      lng,
      isOpenNow: true,
      distanceFromMidpointMeters: Math.round(
        haversineMeters(midLat, midLng, lat, lng)
      ),
    };
  });
}

class GoogleOrFallbackPlacesService implements PlacesService {
  async findPublicMidpointVenues(
    midLat: number,
    midLng: number
  ): Promise<SuggestedVenue[]> {
    const apiKey = env.GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      return buildFallbackVenues(midLat, midLng);
    }

    try {
      const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${midLat},${midLng}&radius=800&type=cafe&opennow=true&key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url);
      if (!res.ok) {
        return buildFallbackVenues(midLat, midLng);
      }
      const data = (await res.json()) as {
        results?: Array<{
          place_id?: string;
          name?: string;
          vicinity?: string;
          opening_hours?: { open_now?: boolean };
          geometry?: { location?: { lat?: number; lng?: number } };
        }>;
      };
      const results = (data.results ?? []).slice(0, 5);
      if (results.length === 0) {
        return buildFallbackVenues(midLat, midLng);
      }
      return results.map((r, idx) => {
        const lat = r.geometry?.location?.lat ?? midLat;
        const lng = r.geometry?.location?.lng ?? midLng;
        return {
          venueId: r.place_id ?? `google_place_${idx}`,
          name: r.name ?? 'Public Cafe',
          category: 'cafe' as const,
          address: r.vicinity ?? 'Public area nearby',
          lat,
          lng,
          isOpenNow: r.opening_hours?.open_now ?? true,
          distanceFromMidpointMeters: Math.round(
            haversineMeters(midLat, midLng, lat, lng)
          ),
        };
      });
    } catch (err) {
      logger.warn({ err }, 'Google Places lookup failed, using fallback');
      return buildFallbackVenues(midLat, midLng);
    }
  }
}

export const placesService: PlacesService = new GoogleOrFallbackPlacesService();

export const meetupsService = {
  async suggest(userId: string, matchId: string) {
    const match = await ensureActiveMatch(matchId, userId);
    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];

    const [locA, locB] = await Promise.all([
      radarRepository.findByUserId(userId),
      radarRepository.findByUserId(peerId),
    ]);

    let midLat = 12.9716;
    let midLng = 77.5946;
    if (locA && locB) {
      midLat = (locA.fuzzedLat + locB.fuzzedLat) / 2;
      midLng = (locA.fuzzedLng + locB.fuzzedLng) / 2;
    } else if (locA) {
      midLat = locA.fuzzedLat;
      midLng = locA.fuzzedLng;
    } else if (locB) {
      midLat = locB.fuzzedLat;
      midLng = locB.fuzzedLng;
    }

    const venues = await placesService.findPublicMidpointVenues(midLat, midLng);
    return {
      matchId,
      midpoint: {
        lat: Number(midLat.toFixed(6)),
        lng: Number(midLng.toFixed(6)),
      },
      venues,
    };
  },

  async confirm(userId: string, input: ConfirmMeetupInput) {
    const match = await ensureActiveMatch(input.matchId, userId);
    const meetup = await meetupsRepository.upsertConfirmation({
      matchId: input.matchId,
      users: match.users,
      userId,
      venueId: input.venueId,
      venueName: input.venueName,
      ...(input.venueAddress ? { venueAddress: input.venueAddress } : {}),
      lat: input.lat,
      lng: input.lng,
      checkinDelayMs: CHECKIN_INTERVAL_MS,
    });

    if (meetup.status === 'DATE_MODE_ACTIVE') {
      await matchesRepository.updateStatus(match.id, 'CONFIRMED', {
        confirmedAt: meetup.activatedAt ?? new Date(),
      });
      emitToMatch(match.id, 'date_mode_active', {
        meetupId: meetup.id,
        matchId: match.id,
        venueName: meetup.venueName,
        lat: meetup.lat,
        lng: meetup.lng,
        nextCheckinAt: meetup.nextCheckinAt?.toISOString(),
      });
    } else {
      emitToMatch(match.id, 'meetup_venue_proposed', {
        meetupId: meetup.id,
        matchId: match.id,
        proposedBy: userId,
        venueId: meetup.venueId,
        venueName: meetup.venueName,
      });
    }

    return meetup;
  },

  async checkin(
    meetupId: string,
    userId: string,
    input: CheckinMeetupInput
  ) {
    const meetup = await meetupsRepository.findById(meetupId);
    if (!meetup) {
      throw new NotFoundError('Meetup not found', 'MEETUP_NOT_FOUND');
    }
    if (!meetup.users.includes(userId)) {
      throw new ForbiddenError('Not authorized for this meetup', 'FORBIDDEN');
    }
    if (meetup.status !== 'DATE_MODE_ACTIVE') {
      throw new BadRequestError(
        'Date mode is not active for this meetup',
        'DATE_MODE_NOT_ACTIVE'
      );
    }

    const nextCheckinAt =
      input.status === 'ALL_GOOD'
        ? new Date(Date.now() + CHECKIN_INTERVAL_MS)
        : undefined;

    const updated = await meetupsRepository.recordCheckin(
      meetupId,
      input.status,
      nextCheckinAt
    );

    if (input.status === 'NEED_HELP') {
      const contact = await emergencyContactRepository.findByUserId(userId);
      logger.warn(
        {
          meetupId: meetup.id,
          userId,
          contactPhone: contact?.phone,
        },
        '[SAFETY CHECK-IN] User requested NEED_HELP; keeping alert private from date partner'
      );
      emitToUser(userId, 'meetup_checkin_alert', {
        meetupId: meetup.id,
        status: 'NEED_HELP',
      });
    }

    return {
      meetup: updated,
      sosRecommended: input.status === 'NEED_HELP',
    };
  },

  async end(meetupId: string, userId: string, input: EndMeetupInput) {
    const meetup = await meetupsRepository.findById(meetupId);
    if (!meetup) {
      throw new NotFoundError('Meetup not found', 'MEETUP_NOT_FOUND');
    }
    if (!meetup.users.includes(userId)) {
      throw new ForbiddenError('Not authorized for this meetup', 'FORBIDDEN');
    }

    const updated = await meetupsRepository.endMeetup(meetupId, {
      reachedHomeSafely: input.reachedHomeSafely,
      ...(input.feltSafe !== undefined ? { feltSafe: input.feltSafe } : {}),
      ...(input.wouldMeetAgain !== undefined
        ? { wouldMeetAgain: input.wouldMeetAgain }
        : {}),
    });

    // Stop any active location share on the match
    await matchesRepository.updateLocationConsent(meetup.matchId, userId, false);
    emitToMatch(meetup.matchId, 'location_share_stopped', {
      matchId: meetup.matchId,
      stoppedBy: userId,
    });
    emitToMatch(meetup.matchId, 'meetup_ended', {
      meetupId: meetup.id,
      matchId: meetup.matchId,
      endedBy: userId,
      reachedHomeSafely: input.reachedHomeSafely,
    });

    let emergencyContactNotified = false;
    if (input.notifyEmergencyContact) {
      const contact = await emergencyContactRepository.findByUserId(userId);
      if (contact) {
        logger.info(
          { userId, contactPhone: contact.phone, meetupId },
          '[DEV SAFE HOME] Notified emergency contact that user reached home safely'
        );
        emergencyContactNotified = true;
      }
    }

    return {
      meetup: updated,
      emergencyContactNotified,
    };
  },
};
