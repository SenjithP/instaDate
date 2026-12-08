import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { SosEventModel } from './sosEvent.model.js';

export type SosStatus = 'ACTIVE' | 'CANCELLED' | 'RESOLVED';

export interface SosLocationPoint {
  lat: number;
  lng: number;
  recordedAt: Date;
}

export interface SosEventRecord {
  id: string;
  userId: string;
  meetupId?: string;
  partnerUserId?: string;
  trackingToken: string;
  status: SosStatus;
  latestLat: number;
  latestLng: number;
  locationHistory: SosLocationPoint[];
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const mockSosEvents = new Map<string, SosEventRecord>();

function mapDoc(doc: {
  _id: { toString(): string };
  userId: string;
  meetupId?: string | null;
  partnerUserId?: string | null;
  trackingToken: string;
  status: string;
  latestLat: number;
  latestLng: number;
  locationHistory?: Array<{ lat: number; lng: number; recordedAt: Date }>;
  cancelledAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): SosEventRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    ...(doc.meetupId ? { meetupId: doc.meetupId } : {}),
    ...(doc.partnerUserId ? { partnerUserId: doc.partnerUserId } : {}),
    trackingToken: doc.trackingToken,
    status: doc.status as SosStatus,
    latestLat: doc.latestLat,
    latestLng: doc.latestLng,
    locationHistory: (doc.locationHistory ?? []).map((p) => ({
      lat: p.lat,
      lng: p.lng,
      recordedAt: p.recordedAt,
    })),
    ...(doc.cancelledAt ? { cancelledAt: doc.cancelledAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const sosRepository = {
  async createEvent(input: {
    userId: string;
    meetupId?: string;
    partnerUserId?: string;
    trackingToken: string;
    lat: number;
    lng: number;
  }): Promise<SosEventRecord> {
    const now = new Date();
    const initialPoint: SosLocationPoint = {
      lat: input.lat,
      lng: input.lng,
      recordedAt: now,
    };

    if (!isDatabaseEnabled()) {
      const record: SosEventRecord = {
        id: randomUUID(),
        userId: input.userId,
        ...(input.meetupId ? { meetupId: input.meetupId } : {}),
        ...(input.partnerUserId ? { partnerUserId: input.partnerUserId } : {}),
        trackingToken: input.trackingToken,
        status: 'ACTIVE',
        latestLat: input.lat,
        latestLng: input.lng,
        locationHistory: [initialPoint],
        createdAt: now,
        updatedAt: now,
      };
      mockSosEvents.set(record.id, record);
      return record;
    }

    const created = await SosEventModel.create({
      userId: input.userId,
      ...(input.meetupId ? { meetupId: input.meetupId } : {}),
      ...(input.partnerUserId ? { partnerUserId: input.partnerUserId } : {}),
      trackingToken: input.trackingToken,
      status: 'ACTIVE',
      latestLat: input.lat,
      latestLng: input.lng,
      locationHistory: [initialPoint],
    });
    return mapDoc(created);
  },

  async findById(id: string): Promise<SosEventRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockSosEvents.get(id) ?? null;
    }
    const doc = await SosEventModel.findById(id).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByToken(trackingToken: string): Promise<SosEventRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const item of mockSosEvents.values()) {
        if (item.trackingToken === trackingToken) return item;
      }
      return null;
    }
    const doc = await SosEventModel.findOne({ trackingToken }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async appendLocation(
    id: string,
    lat: number,
    lng: number
  ): Promise<SosEventRecord | null> {
    const now = new Date();
    const point: SosLocationPoint = { lat, lng, recordedAt: now };

    if (!isDatabaseEnabled()) {
      const existing = mockSosEvents.get(id);
      if (!existing) return null;
      const updated: SosEventRecord = {
        ...existing,
        latestLat: lat,
        latestLng: lng,
        locationHistory: [...existing.locationHistory, point],
        updatedAt: now,
      };
      mockSosEvents.set(id, updated);
      return updated;
    }

    const doc = await SosEventModel.findByIdAndUpdate(
      id,
      {
        $set: { latestLat: lat, latestLng: lng },
        $push: { locationHistory: point },
      },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async cancelActiveForUser(
    userId: string,
    sosId?: string
  ): Promise<SosEventRecord[]> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const cancelled: SosEventRecord[] = [];
      for (const [id, item] of mockSosEvents.entries()) {
        if (
          item.userId === userId &&
          item.status === 'ACTIVE' &&
          (!sosId || item.id === sosId)
        ) {
          const updated: SosEventRecord = {
            ...item,
            status: 'CANCELLED',
            cancelledAt: now,
            updatedAt: now,
          };
          mockSosEvents.set(id, updated);
          cancelled.push(updated);
        }
      }
      return cancelled;
    }

    const filter: Record<string, unknown> = { userId, status: 'ACTIVE' };
    if (sosId) filter._id = sosId;

    const docs = await SosEventModel.find(filter).lean();
    if (docs.length === 0) return [];
    await SosEventModel.updateMany(filter, {
      $set: { status: 'CANCELLED', cancelledAt: now },
    });
    return docs.map((d) =>
      mapDoc({ ...d, status: 'CANCELLED', cancelledAt: now })
    );
  },
};
