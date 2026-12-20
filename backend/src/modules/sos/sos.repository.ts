import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { SosEventModel } from './sosEvent.model.js';

export type SosStatus = 'ACTIVE' | 'CANCELLED' | 'RESOLVED';

export interface SosLocationPoint {
  lat: number;
  lng: number;
  recordedAt: Date;
}

export type SosDeliveryStatus =
  | 'PENDING'
  | 'SENT'
  | 'PARTIAL'
  | 'DEV_LOGGED'
  | 'PROVIDER_UNCONFIGURED'
  | 'NO_CONTACTS'
  | 'PROVIDER_FAILED';

export interface SosDispatchedRecipient {
  contactId?: string;
  name: string;
  phoneE164: string;
  source: 'EMERGENCY_CONTACT' | 'TRUSTED_CONTACT';
  status?: 'PENDING' | 'SENT' | 'FAILED';
  providerMessageId?: string;
  ackAt?: Date;
  errorCode?: string;
}

export interface SosEventRecord {
  id: string;
  userId: string;
  meetupId?: string;
  partnerUserId?: string;
  source?: 'DATE_MODE' | 'SAFETY_CENTER';
  dispatchedRecipients?: SosDispatchedRecipient[];
  deliveryStatus?: SosDeliveryStatus;
  ackAt?: Date;
  trackingToken: string;
  status: SosStatus;
  latestLat?: number;
  latestLng?: number;
  locationUnavailable?: boolean;
  locationHistory: SosLocationPoint[];
  cancelledAt?: Date;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const mockSosEvents = new Map<string, SosEventRecord>();

function mapDoc(doc: {
  _id: { toString(): string };
  userId: string;
  meetupId?: string | null;
  partnerUserId?: string | null;
  source?: string | null;
  dispatchedRecipients?: Array<{
    contactId?: string | null;
    name: string;
    phoneE164: string;
    source: string;
    status?: string | null;
    providerMessageId?: string | null;
    ackAt?: Date | null;
    errorCode?: string | null;
  }> | null;
  deliveryStatus?: string | null;
  ackAt?: Date | null;
  trackingToken: string;
  status: string;
  latestLat?: number | null;
  latestLng?: number | null;
  locationUnavailable?: boolean | null;
  locationHistory?: Array<{ lat: number; lng: number; recordedAt: Date }>;
  cancelledAt?: Date | null;
  expiresAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): SosEventRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    ...(doc.meetupId ? { meetupId: doc.meetupId } : {}),
    ...(doc.partnerUserId ? { partnerUserId: doc.partnerUserId } : {}),
    ...(doc.source ? { source: doc.source as 'DATE_MODE' | 'SAFETY_CENTER' } : {}),
    ...(Array.isArray(doc.dispatchedRecipients)
      ? {
          dispatchedRecipients: doc.dispatchedRecipients.map((r) => ({
            ...(r.contactId ? { contactId: r.contactId } : {}),
            name: r.name,
            phoneE164: r.phoneE164,
            source: r.source as 'EMERGENCY_CONTACT' | 'TRUSTED_CONTACT',
            ...(r.status ? { status: r.status as 'PENDING' | 'SENT' | 'FAILED' } : {}),
            ...(r.providerMessageId ? { providerMessageId: r.providerMessageId } : {}),
            ...(r.ackAt ? { ackAt: r.ackAt } : {}),
            ...(r.errorCode ? { errorCode: r.errorCode } : {}),
          })),
        }
      : {}),
    ...(doc.deliveryStatus ? { deliveryStatus: doc.deliveryStatus as SosDeliveryStatus } : {}),
    ...(doc.ackAt ? { ackAt: doc.ackAt } : {}),
    trackingToken: doc.trackingToken,
    status: doc.status as SosStatus,
    ...(doc.latestLat != null ? { latestLat: doc.latestLat } : {}),
    ...(doc.latestLng != null ? { latestLng: doc.latestLng } : {}),
    ...(doc.locationUnavailable ? { locationUnavailable: doc.locationUnavailable } : {}),
    locationHistory: (doc.locationHistory ?? []).map((p) => ({
      lat: p.lat,
      lng: p.lng,
      recordedAt: p.recordedAt,
    })),
    ...(doc.cancelledAt ? { cancelledAt: doc.cancelledAt } : {}),
    ...(doc.expiresAt ? { expiresAt: doc.expiresAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const sosRepository = {
  async createEvent(input: {
    userId: string;
    meetupId?: string;
    partnerUserId?: string;
    source?: 'DATE_MODE' | 'SAFETY_CENTER';
    dispatchedRecipients?: SosDispatchedRecipient[];
    trackingToken: string;
    lat?: number;
    lng?: number;
    locationUnavailable?: boolean;
    expiresAt?: Date;
  }): Promise<SosEventRecord> {
    const now = new Date();
    const expiresAt = input.expiresAt ?? new Date(now.getTime() + 2 * 60 * 60 * 1000);
    const hasCoords = input.lat !== undefined && input.lng !== undefined;
    const initialPoints: SosLocationPoint[] = hasCoords
      ? [{ lat: input.lat!, lng: input.lng!, recordedAt: now }]
      : [];

    if (!isDatabaseEnabled()) {
      const record: SosEventRecord = {
        id: randomUUID(),
        userId: input.userId,
        ...(input.meetupId ? { meetupId: input.meetupId } : {}),
        ...(input.partnerUserId ? { partnerUserId: input.partnerUserId } : {}),
        ...(input.source ? { source: input.source } : {}),
        ...(input.dispatchedRecipients ? { dispatchedRecipients: input.dispatchedRecipients } : {}),
        trackingToken: input.trackingToken,
        status: 'ACTIVE',
        ...(hasCoords ? { latestLat: input.lat, latestLng: input.lng } : {}),
        ...(input.locationUnavailable || !hasCoords ? { locationUnavailable: true } : {}),
        locationHistory: initialPoints,
        expiresAt,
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
      ...(input.source ? { source: input.source } : {}),
      ...(input.dispatchedRecipients ? { dispatchedRecipients: input.dispatchedRecipients } : {}),
      trackingToken: input.trackingToken,
      status: 'ACTIVE',
      ...(hasCoords ? { latestLat: input.lat, latestLng: input.lng } : {}),
      ...(input.locationUnavailable || !hasCoords ? { locationUnavailable: true } : {}),
      expiresAt,
      locationHistory: initialPoints,
    });
    return mapDoc(created);
  },

  async setDispatchedRecipients(
    id: string,
    recipients: SosDispatchedRecipient[],
    deliveryStatus?: SosDeliveryStatus,
    ackAt?: Date
  ): Promise<SosEventRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockSosEvents.get(id);
      if (!existing) return null;
      const updated: SosEventRecord = {
        ...existing,
        dispatchedRecipients: recipients,
        ...(deliveryStatus ? { deliveryStatus } : {}),
        ...(ackAt ? { ackAt } : {}),
        updatedAt: new Date(),
      };
      mockSosEvents.set(id, updated);
      return updated;
    }
    const setFields: Record<string, unknown> = { dispatchedRecipients: recipients };
    if (deliveryStatus) setFields.deliveryStatus = deliveryStatus;
    if (ackAt) setFields.ackAt = ackAt;
    const doc = await SosEventModel.findByIdAndUpdate(
      id,
      { $set: setFields },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findActiveByUserId(
    userId: string,
    source?: 'DATE_MODE' | 'SAFETY_CENTER'
  ): Promise<SosEventRecord[]> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const active: SosEventRecord[] = [];
      for (const item of mockSosEvents.values()) {
        if (
          item.userId === userId &&
          item.status === 'ACTIVE' &&
          (!source || item.source === source) &&
          (!item.expiresAt || item.expiresAt > now)
        ) {
          active.push(item);
        }
      }
      return active.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    const docs = await SosEventModel.find({
      userId,
      status: 'ACTIVE',
      ...(source ? { source } : {}),
      $or: [{ expiresAt: { $gt: now } }, { expiresAt: { $exists: false } }],
    })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map(mapDoc);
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
