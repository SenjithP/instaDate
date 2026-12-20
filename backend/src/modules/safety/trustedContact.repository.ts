import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { TrustedContactModel, type TrustedContactDocument, type TrustedContactConsentStatus } from './trustedContact.model.js';

export interface TrustedContactRecord {
  id: string;
  userId: string;
  name: string;
  phoneE164: string;
  relation?: string;
  consentStatus: TrustedContactConsentStatus;
  consentToken?: string;
  confirmedAt?: Date;
  legacySource?: string;
  legacySourceId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const mockTrustedContacts = new Map<string, TrustedContactRecord[]>();

function mapDoc(doc: TrustedContactDocument | any): TrustedContactRecord {
  return {
    id: doc._id.toString(),
    userId: doc.userId,
    name: doc.name,
    phoneE164: doc.phoneE164 ?? doc.phone ?? '',
    relation: doc.relation,
    consentStatus: doc.consentStatus,
    consentToken: doc.consentToken,
    confirmedAt: doc.confirmedAt,
    legacySource: doc.legacySource,
    legacySourceId: doc.legacySourceId,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const trustedContactRepository = {
  async findByUserId(userId: string): Promise<TrustedContactRecord[]> {
    if (!isDatabaseEnabled()) {
      return [...(mockTrustedContacts.get(userId) ?? [])].sort(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
      );
    }
    const docs = await TrustedContactModel.find({ userId }).sort({ createdAt: 1 }).lean();
    return docs.map(mapDoc);
  },

  async findById(contactId: string): Promise<TrustedContactRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const contacts of mockTrustedContacts.values()) {
        const found = contacts.find((c) => c.id === contactId);
        if (found) return found;
      }
      return null;
    }
    const doc = await TrustedContactModel.findById(contactId).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByConsentToken(token: string): Promise<TrustedContactRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const contacts of mockTrustedContacts.values()) {
        const found = contacts.find((c) => c.consentToken === token);
        if (found) return found;
      }
      return null;
    }
    const doc = await TrustedContactModel.findOne({ consentToken: token }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async create(input: {
    userId: string;
    name: string;
    phoneE164: string;
    relation?: string;
    legacySource?: string;
    legacySourceId?: string;
  }): Promise<TrustedContactRecord> {
    if (!isDatabaseEnabled()) {
      const record: TrustedContactRecord = {
        id: randomUUID(),
        ...input,
        consentStatus: 'PENDING',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const existing = mockTrustedContacts.get(input.userId) ?? [];
      mockTrustedContacts.set(input.userId, [...existing, record]);
      return record;
    }

    const created = await TrustedContactModel.create({
      ...input,
      consentStatus: 'PENDING',
    });
    return mapDoc(created);
  },

  async updateConsentStatus(
    contactId: string,
    consentStatus: TrustedContactConsentStatus
  ): Promise<TrustedContactRecord | null> {
    const now = new Date();
    const update: Partial<TrustedContactRecord> = { consentStatus, updatedAt: now };
    if (consentStatus === 'CONFIRMED') {
      update.confirmedAt = now;
    }

    if (!isDatabaseEnabled()) {
      for (const [userId, contacts] of mockTrustedContacts.entries()) {
        const index = contacts.findIndex((c) => c.id === contactId);
        if (index !== -1) {
          const updated: TrustedContactRecord = { ...contacts[index], ...update } as TrustedContactRecord;
          contacts[index] = updated;
          return updated;
        }
      }
      return null;
    }

    const doc = await TrustedContactModel.findByIdAndUpdate(
      contactId,
      { $set: update },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async updatePhoneE164(contactId: string, phoneE164: string): Promise<TrustedContactRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const [userId, contacts] of mockTrustedContacts.entries()) {
        const index = contacts.findIndex((c) => c.id === contactId);
        if (index !== -1) {
          const updated: TrustedContactRecord = { ...contacts[index], phoneE164, consentStatus: 'PENDING' as TrustedContactConsentStatus, updatedAt: now } as TrustedContactRecord;
          delete updated.confirmedAt;
          contacts[index] = updated;
          return updated;
        }
      }
      return null;
    }

    const doc = await TrustedContactModel.findByIdAndUpdate(
      contactId,
      { $set: { phoneE164, consentStatus: 'PENDING', updatedAt: now }, $unset: { confirmedAt: 1 } },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async revoke(contactId: string): Promise<TrustedContactRecord | null> {
    return this.updateConsentStatus(contactId, 'REVOKED');
  },

  async delete(contactId: string): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      for (const [userId, contacts] of mockTrustedContacts.entries()) {
        const filtered = contacts.filter((c) => c.id !== contactId);
        if (filtered.length !== contacts.length) {
          mockTrustedContacts.set(userId, filtered);
          return true;
        }
      }
      return false;
    }
    const res = await TrustedContactModel.findByIdAndDelete(contactId);
    return Boolean(res);
  },

  async countByUserId(userId: string): Promise<number> {
    if (!isDatabaseEnabled()) {
      return (mockTrustedContacts.get(userId) ?? []).length;
    }
    return TrustedContactModel.countDocuments({ userId });
  },
};