import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { BadRequestError } from '../../utils/errors.js';

export interface CheckpointVerificationResult {
  verified: boolean;
  method: 'QR' | 'MANUAL_ACCESSIBLE';
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export const checkpointVerificationService = {
  hashValue(value: string): string {
    return hashToken(value);
  },

  issueSignedQrToken(huntId: string, order: number): {
    token: string;
    tokenHash: string;
  } {
    const payload = `${huntId}:${order}`;
    const sig = createHmac('sha256', env.JWT_ACCESS_SECRET)
      .update(payload)
      .digest('hex')
      .slice(0, 24);
    const token = `THQR.${huntId}.${order}.${sig}`;
    return { token, tokenHash: hashToken(token) };
  },

  verifyProof(params: {
    huntId: string;
    order: number;
    expectedTokenHash: string;
    expectedAccessibleCodeHash?: string;
    method: 'QR' | 'MANUAL_ACCESSIBLE';
    qrToken?: string;
    manualConfirmationCode?: string;
  }): CheckpointVerificationResult {
    if (params.method === 'QR') {
      const provided = params.qrToken?.trim() ?? '';
      if (!provided) {
        throw new BadRequestError(
          'A signed QR token is required for QR verification',
          'QR_TOKEN_REQUIRED'
        );
      }
      const providedHash = Buffer.from(hashToken(provided), 'utf8');
      const expectedHash = Buffer.from(params.expectedTokenHash, 'utf8');
      if (
        providedHash.length !== expectedHash.length ||
        !timingSafeEqual(providedHash, expectedHash)
      ) {
        throw new BadRequestError(
          'Invalid or mismatched checkpoint QR code',
          'INVALID_QR_PROOF'
        );
      }
      return { verified: true, method: 'QR' };
    }

    const manual = params.manualConfirmationCode?.trim().toUpperCase() ?? '';
    if (manual.length < 2) {
      throw new BadRequestError(
        'Provide the checkpoint landmark confirmation code for accessible verification',
        'ACCESSIBLE_PROOF_REQUIRED'
      );
    }
    if (!params.expectedAccessibleCodeHash) {
      throw new BadRequestError(
        'Accessible verification code is not configured for this checkpoint',
        'ACCESSIBLE_PROOF_REQUIRED'
      );
    }
    const providedManualHash = Buffer.from(hashToken(manual), 'utf8');
    const expectedManualHash = Buffer.from(
      params.expectedAccessibleCodeHash,
      'utf8'
    );
    if (
      providedManualHash.length !== expectedManualHash.length ||
      !timingSafeEqual(providedManualHash, expectedManualHash)
    ) {
      throw new BadRequestError(
        'Landmark confirmation code does not match this checkpoint',
        'INVALID_ACCESSIBLE_PROOF'
      );
    }
    return { verified: true, method: 'MANUAL_ACCESSIBLE' };
  },
};
