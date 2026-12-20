import { env } from '../../config/env.js';
import { logger, summarizeErrorForLog } from '../../config/logger.js';
import { BadRequestError } from '../../utils/errors.js';

export interface RouteResult {
  durationSeconds: number;
  distanceMeters: number;
  polyline?: string | undefined;
  departureTime: Date;
  arrivalTime: Date;
  recommendedDepartureTime: Date;
  steps: Array<{
    instruction: string;
    distanceMeters: number;
    durationSeconds: number;
    startLocation: { lat: number; lng: number };
    endLocation: { lat: number; lng: number };
  }>;
  trafficConditions?: 'UNKNOWN' | 'LIGHT' | 'MODERATE' | 'HEAVY';
}

export interface RoutingInput {
  originLat: number;
  originLng: number;
  destinationLat: number;
  destinationLng: number;
  destinationPlaceId?: string;
  travelMode?: 'DRIVING' | 'WALKING' | 'TRANSIT' | 'BICYCLING';
  arrivalTime?: Date; // When the user wants to arrive
  departureTime?: Date; // When the user wants to depart (optional, defaults to now)
}

const DEFAULT_TRAVEL_MODE = 'DRIVING';
const BUFFER_MINUTES = 5; // Extra buffer time for walking to car, finding parking, etc.

const GOOGLE_TRAVEL_MODE_MAP: Record<
  NonNullable<RoutingInput['travelMode']>,
  'DRIVE' | 'WALK' | 'BICYCLE' | 'TRANSIT'
> = {
  DRIVING: 'DRIVE',
  WALKING: 'WALK',
  BICYCLING: 'BICYCLE',
  TRANSIT: 'TRANSIT',
};

function isValidCoordinatePair(lat: number, lng: number): boolean {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  );
}

export class GoogleRoutesService {
  private apiKey: string;

  constructor() {
    this.apiKey = env.GOOGLE_MAPS_ROUTES_API_KEY || '';
    if (!this.apiKey) {
      logger.warn('[routing] GOOGLE_MAPS_ROUTES_API_KEY not configured; routing will be unavailable');
    }
  }

  async computeRoute(input: RoutingInput): Promise<RouteResult> {
    if (!this.apiKey) {
      throw new BadRequestError('Routing service is currently unavailable', 'ROUTING_UNAVAILABLE');
    }

    const {
      originLat,
      originLng,
      destinationLat,
      destinationLng,
      destinationPlaceId,
      travelMode = DEFAULT_TRAVEL_MODE,
      arrivalTime,
      departureTime,
    } = input;

    // Validate coordinates (including valid 0° equator/prime-meridian coordinates)
    if (
      !isValidCoordinatePair(originLat, originLng) ||
      !isValidCoordinatePair(destinationLat, destinationLng)
    ) {
      throw new BadRequestError('Valid coordinates are required for routing', 'INVALID_COORDINATES');
    }

    const now = new Date();
    const effectiveDepartureTime = departureTime ?? new Date(now.getTime() + 60000); // Default to 1 min from now
    const effectiveArrivalTime = arrivalTime ?? new Date(effectiveDepartureTime.getTime() + 30 * 60000); // Default 30 min

    const googleTravelMode = GOOGLE_TRAVEL_MODE_MAP[travelMode] ?? 'DRIVE';

    // Build the request body for Google Routes API v2
    const requestBody: Record<string, unknown> = {
      origin: {
        location: {
          latLng: {
            latitude: originLat,
            longitude: originLng,
          },
        },
      },
      destination: {
        location: {
          latLng: {
            latitude: destinationLat,
            longitude: destinationLng,
          },
        },
      },
      travelMode: googleTravelMode,
      computeAlternativeRoutes: false,
      languageCode: 'en-US',
      units: 'METRIC',
    };

    // Traffic-aware routingPreference and road modifiers apply only to DRIVE
    if (googleTravelMode === 'DRIVE') {
      requestBody.routingPreference = 'TRAFFIC_AWARE_OPTIMAL';
      requestBody.routeModifiers = {
        avoidTolls: false,
        avoidHighways: false,
        avoidFerries: false,
      };
    }

    // Add place ID if provided
    if (destinationPlaceId) {
      requestBody.destination = {
        placeId: destinationPlaceId,
      };
    }

    // Set departure time for traffic-aware routing
    requestBody.departureTime = effectiveDepartureTime.toISOString();

    try {
      const url = `https://routes.googleapis.com/directions/v2:computeRoutes?key=${encodeURIComponent(this.apiKey)}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration,routes.legs.steps.startLocation.latLng,routes.legs.steps.endLocation.latLng,routes.travelAdvisory.speedReadingIntervals',
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        const errorText = await response.text();
        logger.warn({ status: response.status, error: errorText }, 'Google Routes API error');
        throw new BadRequestError('Failed to compute route', 'ROUTE_COMPUTATION_FAILED');
      }

      const data = (await response.json()) as {
        routes?: Array<{
          duration?: string;
          distanceMeters?: number;
          polyline?: { encodedPolyline?: string };
          legs?: Array<{
            steps?: Array<{
              navigationInstruction?: { instructions?: string };
              distanceMeters?: number;
              staticDuration?: string;
              startLocation?: { latLng?: { latitude?: number; longitude?: number } };
              endLocation?: { latLng?: { latitude?: number; longitude?: number } };
            }>;
          }>;
          travelAdvisory?: {
            speedReadingIntervals?: Array<{
              speed?: 'NORMAL' | 'SLOW' | 'TRAFFIC_JAM';
              startPolylinePointIndex?: number;
              endPolylinePointIndex?: number;
            }>;
          };
        }>;
      };

      if (!data.routes || data.routes.length === 0) {
        throw new BadRequestError('No route found', 'NO_ROUTE_FOUND');
      }

      const route = data.routes[0]!;
      const durationSeconds = this.parseDuration(route.duration);
      const distanceMeters = route.distanceMeters ?? 0;
      const polyline = route.polyline?.encodedPolyline;

      // Parse steps
      const steps = (route.legs?.[0]?.steps ?? []).map((step) => ({
        instruction: step.navigationInstruction?.instructions ?? 'Continue',
        distanceMeters: step.distanceMeters ?? 0,
        durationSeconds: this.parseDuration(step.staticDuration),
        startLocation: {
          lat: step.startLocation?.latLng?.latitude ?? 0,
          lng: step.startLocation?.latLng?.longitude ?? 0,
        },
        endLocation: {
          lat: step.endLocation?.latLng?.latitude ?? 0,
          lng: step.endLocation?.latLng?.longitude ?? 0,
        },
      }));

      // Determine traffic conditions from speed reading intervals
      let trafficConditions: RouteResult['trafficConditions'] = 'UNKNOWN';
      const speedIntervals = route.travelAdvisory?.speedReadingIntervals ?? [];
      if (speedIntervals.length > 0) {
        const slowCount = speedIntervals.filter((s) => s.speed === 'SLOW').length;
        const jamCount = speedIntervals.filter((s) => s.speed === 'TRAFFIC_JAM').length;
        const total = speedIntervals.length;
        if (jamCount / total > 0.3) {
          trafficConditions = 'HEAVY';
        } else if (slowCount / total > 0.3) {
          trafficConditions = 'MODERATE';
        } else {
          trafficConditions = 'LIGHT';
        }
      }

      // Calculate recommended departure time (arrival time - duration - buffer)
      const bufferMs = BUFFER_MINUTES * 60 * 1000;
      const recommendedDepartureTime = new Date(effectiveArrivalTime.getTime() - durationSeconds * 1000 - bufferMs);

      return {
        durationSeconds,
        distanceMeters,
        polyline,
        departureTime: effectiveDepartureTime,
        arrivalTime: effectiveArrivalTime,
        recommendedDepartureTime,
        steps,
        trafficConditions,
      };
    } catch (err) {
      if (err instanceof BadRequestError) throw err;
      logger.warn({ ...summarizeErrorForLog(err) }, 'Google Routes API request failed');
      throw new BadRequestError('Routing service temporarily unavailable', 'ROUTING_UNAVAILABLE');
    }
  }

  private parseDuration(duration?: string): number {
    if (!duration) return 0;
    // Duration format: "123s" or "1.5s"
    const match = duration.match(/^([\d.]+)s$/);
    if (match && match[1]) {
      return Math.round(parseFloat(match[1]));
    }
    return 0;
  }
}

export let routesService: GoogleRoutesService = new GoogleRoutesService();

export function setRoutesServiceForTests(svc: GoogleRoutesService): void {
  routesService = svc;
}

export function resetRoutesServiceForTests(): void {
  routesService = new GoogleRoutesService();
}