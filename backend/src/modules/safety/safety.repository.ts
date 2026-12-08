import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import {
  BlockReportModel,
  SafetyEventModel,
  TrustedContactModel,
} from './safety.models.js';

export interface TrustedContactRecord {
  id: string;
  userId: string;
  name: string;
  phone: string;
  relation: string;
  createdAt: Date;
}

export interface BlockRecord {
  id: string;
  actorUserId: string;
  targetUserId: string;
  reason?: string;
  details?: string;
  isBlocked: boolean;
  createdAt: Date;
}

export interface SafetyEventRecord {
  id: string;
  userId: string;
  type: 'SOS' | 'NEED_A_CALL' | 'SHARE_DATE';
  dateId?: string;
  coordinates?: { latitude: number; longitude: number };
  details?: string;
  createdAt: Date;
}

const mockContacts = new Map<string, TrustedContactRecord[]>();
const mockBlocks = new Map<string, BlockRecord>();
const mockEvents: SafetyEventRecord[] = [];

export const safetyRepository = {
  async listTrustedContacts(userId: string): Promise<TrustedContactRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...(mockContacts.get(userId) ?? [])];
    }
    const docs = await TrustedContactModel.find({ userId })
      .sort({ createdAt: 1 })
      .lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      userId: d.userId,
      name: d.name,
      phone: d.phone,
      relation: d.relation,
      createdAt: d.createdAt,
    }));
  },

  async addTrustedContact(input: {
    userId: string;
    name: string;
    phone: string;
    relation: string;
  }): Promise<TrustedContactRecord> {
    if (!isDatabaseEnabled()) {
      const record: TrustedContactRecord = {
        id: randomUUID(),
        ...input,
        createdAt: new Date(),
      };
      const existing = mockContacts.get(input.userId) ?? [];
      mockContacts.set(input.userId, [...existing, record]);
      return record;
    }

    const created = await TrustedContactModel.create(input);
    return {
      id: created._id.toString(),
      userId: created.userId,
      name: created.name,
      phone: created.phone,
      relation: created.relation,
      createdAt: created.createdAt,
    };
  },

  async deleteTrustedContact(
    userId: string,
    contactId: string
  ): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      const existing = mockContacts.get(userId) ?? [];
      const next = existing.filter((c) => c.id !== contactId);
      if (next.length === existing.length) return false;
      mockContacts.set(userId, next);
      return true;
    }

    const res = await TrustedContactModel.findOneAndDelete({
      _id: contactId,
      userId,
    });
    return Boolean(res);
  },

  async upsertReportBlock(input: {
    actorUserId: string;
    targetUserId: string;
    reason?: string;
    details?: string;
    isBlocked: boolean;
  }): Promise<BlockRecord> {
    const key = `${input.actorUserId}:${input.targetUserId}`;
    if (!isDatabaseEnabled()) {
      const record: BlockRecord = {
        id: mockBlocks.get(key)?.id ?? randomUUID(),
        actorUserId: input.actorUserId,
        targetUserId: input.targetUserId,
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.details ? { details: input.details } : {}),
        isBlocked: input.isBlocked,
        createdAt: mockBlocks.get(key)?.createdAt ?? new Date(),
      };
      mockBlocks.set(key, record);
      return record;
    }

    const doc = await BlockReportModel.findOneAndUpdate(
      { actorUserId: input.actorUserId, targetUserId: input.targetUserId },
      {
        $set: {
          ...(input.reason ? { reason: input.reason } : {}),
          ...(input.details ? { details: input.details } : {}),
          isBlocked: input.isBlocked,
        },
      },
      { upsert: true, new: true }
    ).lean();

    return {
      id: doc._id.toString(),
      actorUserId: doc.actorUserId,
      targetUserId: doc.targetUserId,
      ...(doc.reason ? { reason: doc.reason } : {}),
      ...(doc.details ? { details: doc.details } : {}),
      isBlocked: doc.isBlocked,
      createdAt: doc.createdAt,
    };
  },

  async listBlockedByUser(actorUserId: string): Promise<BlockRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...mockBlocks.values()].filter(
        (b) => b.actorUserId === actorUserId && b.isBlocked
      );
    }
    const docs = await BlockReportModel.find({
      actorUserId,
      isBlocked: true,
    })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      actorUserId: d.actorUserId,
      targetUserId: d.targetUserId,
      ...(d.reason ? { reason: d.reason } : {}),
      ...(d.details ? { details: d.details } : {}),
      isBlocked: d.isBlocked,
      createdAt: d.createdAt,
    }));
  },

  async unblockUser(actorUserId: string, targetUserId: string): Promise<boolean> {
    const key = `${actorUserId}:${targetUserId}`;
    if (!isDatabaseEnabled()) {
      const existing = mockBlocks.get(key);
      if (!existing || !existing.isBlocked) return false;
      mockBlocks.set(key, { ...existing, isBlocked: false });
      return true;
    }
    const res = await BlockReportModel.findOneAndUpdate(
      { actorUserId, targetUserId, isBlocked: true },
      { $set: { isBlocked: false } }
    );
    return Boolean(res);
  },

  async getAllBlockedPeerIds(userId: string): Promise<string[]> {
    if (!isDatabaseEnabled()) {
      const peers = new Set<string>();
      for (const b of mockBlocks.values()) {
        if (!b.isBlocked) continue;
        if (b.actorUserId === userId) peers.add(b.targetUserId);
        if (b.targetUserId === userId) peers.add(b.actorUserId);
      }
      return [...peers];
    }

    const docs = await BlockReportModel.find({
      isBlocked: true,
      $or: [{ actorUserId: userId }, { targetUserId: userId }],
    })
      .select('actorUserId targetUserId')
      .lean();

    const peers = new Set<string>();
    for (const d of docs) {
      if (d.actorUserId === userId) peers.add(d.targetUserId);
      else peers.add(d.actorUserId);
    }
    return [...peers];
  },

  async logSafetyEvent(input: {
    userId: string;
    type: 'SOS' | 'NEED_A_CALL' | 'SHARE_DATE';
    dateId?: string;
    coordinates?: { latitude: number; longitude: number };
    details?: string;
  }): Promise<SafetyEventRecord> {
    if (!isDatabaseEnabled()) {
      const record: SafetyEventRecord = {
        id: randomUUID(),
        ...input,
        createdAt: new Date(),
      };
      mockEvents.push(record);
      return record;
    }

    const doc = await SafetyEventModel.create(input);
    return {
      id: doc._id.toString(),
      userId: doc.userId,
      type: doc.type as SafetyEventRecord['type'],
      ...(doc.dateId ? { dateId: doc.dateId } : {}),
      ...(doc.coordinates?.latitude !== undefined &&
      doc.coordinates?.latitude !== null &&
      doc.coordinates?.longitude !== undefined &&
      doc.coordinates?.longitude !== null
        ? {
            coordinates: {
              latitude: doc.coordinates.latitude,
              longitude: doc.coordinates.longitude,
            },
          }
        : {}),
      ...(doc.details ? { details: doc.details } : {}),
      createdAt: doc.createdAt,
    };
  },
};
