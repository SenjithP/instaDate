import { randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { NotFoundError } from '../../utils/errors.js';
import { emergencyContactRepository } from './emergencyContact.repository.js';
import type { UpsertEmergencyContactInput } from './emergencyContact.schemas.js';

export const emergencyContactService = {
  async getContact(userId: string) {
    const contact = await emergencyContactRepository.findByUserId(userId);
    return {
      contact: contact
        ? {
            id: contact.id,
            name: contact.name,
            phone: contact.phone,
            ...(contact.relation ? { relation: contact.relation } : {}),
            consentConfirmed: contact.consentConfirmed,
            ...(contact.confirmedAt
              ? { confirmedAt: contact.confirmedAt.toISOString() }
              : {}),
          }
        : null,
    };
  },

  async saveContact(userId: string, input: UpsertEmergencyContactInput) {
    const consentToken = randomBytes(16).toString('hex');
    const contact = await emergencyContactRepository.upsertForUser({
      userId,
      name: input.name,
      phone: input.phone,
      ...(input.relation ? { relation: input.relation } : {}),
      consentToken,
    });

    const confirmUrl = `${env.SOS_TRACKING_BASE_URL}/api/v1/emergency-contact/confirm/${consentToken}`;
    logger.info(
      { userId, phone: input.phone, confirmUrl },
      'Emergency contact opt-in confirmation link generated'
    );

    return {
      contact: {
        id: contact.id,
        name: contact.name,
        phone: contact.phone,
        ...(contact.relation ? { relation: contact.relation } : {}),
        consentConfirmed: contact.consentConfirmed,
      },
      ...(env.isProduction ? {} : { devConfirmUrl: confirmUrl, consentToken }),
    };
  },

  async confirmConsent(token: string) {
    const updated = await emergencyContactRepository.confirmByToken(token);
    if (!updated) {
      throw new NotFoundError(
        'Emergency contact confirmation token is invalid or expired',
        'INVALID_CONSENT_TOKEN'
      );
    }

    return {
      confirmed: true,
      consentConfirmed: updated.consentConfirmed,
      confirmedAt: updated.confirmedAt?.toISOString(),
    };
  },
};
