import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { SosDispatchReceiptModel, SosEventModel } from './sosEvent.model.js';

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
  clientOperationId?: string;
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
  dispatchInFlight?: boolean;
  dispatchClaimedAt?: Date;
  dispatchClaimToken?: string;
  createdAt: Date;
  updatedAt: Date;
}

const mockSosEvents = new Map<string, SosEventRecord>();
const mockSosDispatchReceipts = new Map<string, Map<string, SosDispatchedRecipient>>();

function mapDoc(doc: {
  _id: { toString(): string };
  userId: string;
  clientOperationId?: string | null;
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
    ...(doc.clientOperationId ? { clientOperationId: doc.clientOperationId } : {}),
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
  async findByClientOperationId(
    userId: string,
    clientOperationId: string
  ): Promise<SosEventRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const ev of mockSosEvents.values()) {
        if (ev.userId === userId && ev.clientOperationId === clientOperationId) {
          return ev;
        }
      }
      return null;
    }
    const doc = await SosEventModel.findOne({ userId, clientOperationId }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async createEvent(input: {
    userId: string;
    clientOperationId?: string;
    meetupId?: string;
    partnerUserId?: string;
    source?: 'DATE_MODE' | 'SAFETY_CENTER';
    dispatchedRecipients?: SosDispatchedRecipient[];
    trackingToken: string;
    lat?: number;
    lng?: number;
    locationUnavailable?: boolean;
    expiresAt?: Date;
  }): Promise<{ event: SosEventRecord; created: boolean }> {
    const now = new Date();
    const expiresAt = input.expiresAt ?? new Date(now.getTime() + 2 * 60 * 60 * 1000);
    const hasCoords = input.lat !== undefined && input.lng !== undefined;
    const initialPoints: SosLocationPoint[] = hasCoords
      ? [{ lat: input.lat!, lng: input.lng!, recordedAt: now }]
      : [];

    if (!isDatabaseEnabled()) {
      if (input.clientOperationId) {
        const existing = await this.findByClientOperationId(
          input.userId,
          input.clientOperationId
        );
        if (existing) {
          return { event: existing, created: false };
        }
      }
      const record: SosEventRecord = {
        id: randomUUID(),
        userId: input.userId,
        ...(input.clientOperationId ? { clientOperationId: input.clientOperationId } : {}),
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
      return { event: record, created: true };
    }

    try {
      const created = await SosEventModel.create({
        userId: input.userId,
        ...(input.clientOperationId ? { clientOperationId: input.clientOperationId } : {}),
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
      return { event: mapDoc(created), created: true };
    } catch (err: unknown) {
      const code = (err as { code?: number })?.code;
      if (code === 11000 && input.clientOperationId) {
        const existing = await this.findByClientOperationId(
          input.userId,
          input.clientOperationId
        );
        if (existing) {
          return { event: existing, created: false };
        }
      }
      throw err;
    }
  },

  async claimDispatchLock(
    id: string,
    ttlMs = 30_000
  ): Promise<{ claimed: boolean; claimToken?: string }> {
    const now = new Date();
    const staleCutoff = new Date(now.getTime() - ttlMs);
    const claimToken = randomUUID();
    if (!isDatabaseEnabled()) {
      const existing = mockSosEvents.get(id);
      if (!existing || existing.status !== 'ACTIVE') return { claimed: false };
      if (
        existing.dispatchInFlight &&
        existing.dispatchClaimedAt &&
        existing.dispatchClaimedAt > staleCutoff
      ) {
        return { claimed: false };
      }
      mockSosEvents.set(id, {
        ...existing,
        dispatchInFlight: true,
        dispatchClaimedAt: now,
        dispatchClaimToken: claimToken,
        updatedAt: now,
      });
      return { claimed: true, claimToken };
    }

    const claimed = await SosEventModel.findOneAndUpdate(
      {
        _id: id,
        status: 'ACTIVE',
        $or: [
          { dispatchInFlight: { $ne: true } },
          { dispatchClaimedAt: { $lt: staleCutoff } },
          { dispatchClaimedAt: { $exists: false } },
        ],
      },
      {
        $set: {
          dispatchInFlight: true,
          dispatchClaimedAt: now,
          dispatchClaimToken: claimToken,
        },
      },
      { returnDocument: 'after' }
    ).lean();
    return claimed ? { claimed: true, claimToken } : { claimed: false };
  },

  async releaseDispatchLock(id: string, claimToken: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const existing = mockSosEvents.get(id);
      if (existing && existing.dispatchClaimToken === claimToken) {
        mockSosEvents.set(id, {
          ...existing,
          dispatchInFlight: false,
          updatedAt: new Date(),
        });
      }
      return;
    }
    await SosEventModel.updateOne(
      { _id: id, dispatchClaimToken: claimToken },
      { $set: { dispatchInFlight: false } }
    );
  },

  async renewDispatchLock(id: string, claimToken: string): Promise<boolean> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockSosEvents.get(id);
      if (!existing || existing.status !== 'ACTIVE' || !existing.dispatchInFlight ||
          existing.dispatchClaimToken !== claimToken) {
        return false;
      }
      mockSosEvents.set(id, {
        ...existing,
        dispatchClaimedAt: now,
        updatedAt: now,
      });
      return true;
    }
    const updated = await SosEventModel.findOneAndUpdate(
      { _id: id, status: 'ACTIVE', dispatchInFlight: true, dispatchClaimToken: claimToken },
      { $set: { dispatchClaimedAt: now } },
      { returnDocument: 'after' }
    ).lean();
    return Boolean(updated);
  },

  async setDispatchedRecipients(
    id: string,
    recipients: SosDispatchedRecipient[],
    deliveryStatus?: SosDeliveryStatus,
    ackAt?: Date,
    claimToken?: string
  ): Promise<SosEventRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockSosEvents.get(id);
      if (!existing) return null;
      if (existing.status !== 'ACTIVE' ||
          (claimToken && (!existing.dispatchInFlight || existing.dispatchClaimToken !== claimToken))) {
        return null;
      }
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
    const filter: Record<string, unknown> = { _id: id, status: 'ACTIVE' };
    if (claimToken) {
      filter.dispatchInFlight = true;
      filter.dispatchClaimToken = claimToken;
    }
    const doc = await SosEventModel.findOneAndUpdate(
      filter,
      { $set: setFields },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async upsertRecipientReceipt(
    sosEventId: string,
    recipientKey: string,
    receipt: SosDispatchedRecipient
  ): Promise<void> {
    if (!isDatabaseEnabled()) {
      let byEvent = mockSosDispatchReceipts.get(sosEventId);
      if (!byEvent) {
        byEvent = new Map<string, SosDispatchedRecipient>();
        mockSosDispatchReceipts.set(sosEventId, byEvent);
      }
      const existing = byEvent.get(recipientKey);
      if (existing?.status === 'SENT' && receipt.status !== 'SENT') {
        return;
      }
      byEvent.set(recipientKey, receipt);
      return;
    }

    await SosDispatchReceiptModel.findOneAndUpdate(
      { sosEventId, recipientKey, status: { $ne: 'SENT' } },
      {
        $set: {
          sosEventId,
          recipientKey,
          ...(receipt.contactId ? { contactId: receipt.contactId } : {}),
          name: receipt.name,
          phoneE164: receipt.phoneE164,
          source: receipt.source,
          status: receipt.status ?? 'PENDING',
          ...(receipt.providerMessageId ? { providerMessageId: receipt.providerMessageId } : {}),
          ...(receipt.ackAt ? { ackAt: receipt.ackAt } : {}),
          ...(receipt.errorCode ? { errorCode: receipt.errorCode } : {}),
        },
      },
      { upsert: true, returnDocument: 'after' }
    ).catch(async (err: unknown) => {
      const code = (err as { code?: number })?.code;
      if (code === 11000) return; // Already recorded as SENT
      throw err;
    });
  },

  async findRecipientReceipts(sosEventId: string): Promise<Map<string, SosDispatchedRecipient>> {
    if (!isDatabaseEnabled()) {
      return new Map(mockSosDispatchReceipts.get(sosEventId) ?? []);
    }
    const docs = await SosDispatchReceiptModel.find({ sosEventId }).lean();
    const map = new Map<string, SosDispatchedRecipient>();
    for (const d of docs) {
      map.set(d.recipientKey, {
        ...(d.contactId ? { contactId: d.contactId } : {}),
        name: d.name,
        phoneE164: d.phoneE164,
        source: d.source as 'EMERGENCY_CONTACT' | 'TRUSTED_CONTACT',
        status: d.status as 'PENDING' | 'SENT' | 'FAILED',
        ...(d.providerMessageId ? { providerMessageId: d.providerMessageId } : {}),
        ...(d.ackAt ? { ackAt: d.ackAt } : {}),
        ...(d.errorCode ? { errorCode: d.errorCode } : {}),
      });
    }
    return map;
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
            dispatchInFlight: false,
            cancelledAt: now,
            updatedAt: now,
          };
          delete updated.dispatchClaimToken;
          delete updated.dispatchClaimedAt;
          mockSosEvents.set(id, updated);
          cancelled.push(updated);
        }
      }
      return cancelled;
    }

    const filter: Record<string, unknown> = { userId, status: 'ACTIVE' };
    if (sosId) filter._id = sosId;

    const ids = await SosEventModel.distinct('_id', filter);
    const cancelled: SosEventRecord[] = [];
    for (const id of ids) {
      const doc = await SosEventModel.findOneAndUpdate(
        { ...filter, _id: id },
        {
          $set: { status: 'CANCELLED', cancelledAt: now, dispatchInFlight: false },
          $unset: { dispatchClaimToken: 1, dispatchClaimedAt: 1 },
        },
        { returnDocument: 'after' }
      ).lean();
      if (doc) cancelled.push(mapDoc(doc));
    }
    return cancelled;
  },
};
