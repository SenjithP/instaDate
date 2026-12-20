import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { EmergencyContactModel } from './emergencyContact.model.js';

export interface EmergencyContactRecord {
  id: string;
  userId: string;
  name: string;
  phone: string;
  relation?: string;
  consentToken?: string;
  consentConfirmed: boolean;
  confirmedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const mockEmergencyContacts = new Map<string, EmergencyContactRecord>();

function mapDoc(doc: {
  _id: { toString(): string };
  userId: string;
  name: string;
  phone: string;
  relation?: string | null;
  consentToken?: string | null;
  consentConfirmed: boolean;
  confirmedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): EmergencyContactRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    name: doc.name,
    phone: doc.phone,
    ...(doc.relation ? { relation: doc.relation } : {}),
    ...(doc.consentToken ? { consentToken: doc.consentToken } : {}),
    consentConfirmed: doc.consentConfirmed,
    ...(doc.confirmedAt ? { confirmedAt: doc.confirmedAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const emergencyContactRepository = {
  async findByUserId(userId: string): Promise<EmergencyContactRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockEmergencyContacts.get(userId) ?? null;
    }
    const doc = await EmergencyContactModel.findOne({ userId }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async deleteForUser(userId: string): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      return mockEmergencyContacts.delete(userId);
    }
    const res = await EmergencyContactModel.deleteOne({ userId });
    return (res.deletedCount ?? 0) > 0;
  },

  async upsertForUser(input: {
    userId: string;
    name: string;
    phone: string;
    relation?: string;
    consentToken: string;
  }): Promise<EmergencyContactRecord> {
    if (!isDatabaseEnabled()) {
      const existing = mockEmergencyContacts.get(input.userId);
      const now = new Date();
      const record: EmergencyContactRecord = {
        id: existing?.id ?? randomUUID(),
        userId: input.userId,
        name: input.name,
        phone: input.phone,
        ...(input.relation ? { relation: input.relation } : {}),
        consentToken: input.consentToken,
        consentConfirmed: false,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      mockEmergencyContacts.set(input.userId, record);
      return record;
    }

    const doc = await EmergencyContactModel.findOneAndUpdate(
      { userId: input.userId },
      {
        $set: {
          name: input.name,
          phone: input.phone,
          ...(input.relation ? { relation: input.relation } : {}),
          consentToken: input.consentToken,
          consentConfirmed: false,
        },
        $unset: { confirmedAt: 1 },
      },
      { upsert: true, returnDocument: 'after' }
    ).lean();
    return mapDoc(doc);
  },

  async confirmByToken(
    token: string
  ): Promise<EmergencyContactRecord | null> {
    if (!token || token.trim().length === 0) return null;
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const [uid, rec] of mockEmergencyContacts.entries()) {
        if (rec.consentToken === token && rec.consentConfirmed === false) {
          const updated: EmergencyContactRecord = {
            ...rec,
            consentConfirmed: true,
            confirmedAt: now,
            updatedAt: now,
          };
          // Single-use token: remove immediately upon consumption
          delete updated.consentToken;
          mockEmergencyContacts.set(uid, updated);
          return updated;
        }
      }
      return null;
    }

    const doc = await EmergencyContactModel.findOneAndUpdate(
      { consentToken: token, consentConfirmed: false },
      {
        $set: { consentConfirmed: true, confirmedAt: now },
        $unset: { consentToken: 1 },
      },
      { returnDocument: 'after' }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },
};
