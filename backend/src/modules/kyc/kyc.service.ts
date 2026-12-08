import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { KycVerificationModel } from './kyc.model.js';

export type KycDocType = 'DRIVING_LICENCE' | 'PASSPORT' | 'GOVT_ID';
export type KycResult = 'VERIFIED' | 'PENDING' | 'REJECTED';

export interface KycRecord {
  id: string;
  userId: string;
  docType: KycDocType;
  result: KycResult;
  reviewedAt: Date;
}

export interface KycProviderAdapter {
  readonly providerName: string;
  verifyDocument(input: {
    userId: string;
    docType: KycDocType;
  }): Promise<{ result: KycResult; reviewedAt: Date }>;
}

class DevMockKycProvider implements KycProviderAdapter {
  readonly providerName = 'mock';

  async verifyDocument(): Promise<{ result: KycResult; reviewedAt: Date }> {
    return {
      result: 'VERIFIED',
      reviewedAt: new Date(),
    };
  }
}

let activeKycProvider: KycProviderAdapter = new DevMockKycProvider();
const mockKycRecords = new Map<string, KycRecord>();

export function setKycProvider(provider: KycProviderAdapter | null): void {
  activeKycProvider = provider ?? new DevMockKycProvider();
}

export const kycVerificationService = {
  async submitKyc(userId: string, docType: KycDocType): Promise<KycRecord> {
    const outcome = await activeKycProvider.verifyDocument({ userId, docType });

    // Store ONLY { userId, docType, result, reviewedAt } — never raw ID images or ID numbers
    if (!isDatabaseEnabled()) {
      const record: KycRecord = {
        id: randomUUID(),
        userId,
        docType,
        result: outcome.result,
        reviewedAt: outcome.reviewedAt,
      };
      mockKycRecords.set(userId, record);
      return record;
    }

    const created = await KycVerificationModel.create({
      userId,
      docType,
      result: outcome.result,
      reviewedAt: outcome.reviewedAt,
    });

    return {
      id: created._id.toString(),
      userId: created.userId,
      docType: created.docType as KycDocType,
      result: created.result as KycResult,
      reviewedAt: created.reviewedAt,
    };
  },
};
