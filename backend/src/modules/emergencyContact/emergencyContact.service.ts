import { randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { NotFoundError } from '../../utils/errors.js';
import { alertDispatcher, isDevLogAlertDispatcher } from '../sos/sos.service.js';
import { userRepository } from '../users/user.repository.js';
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
    const saved = await emergencyContactRepository.upsertForUser({
      userId,
      name: input.name,
      phone: input.phone,
      ...(input.relation ? { relation: input.relation } : {}),
      consentToken,
    });

    const baseUrl = env.SOS_TRACKING_BASE_URL.replace(/\/+$/, '');
    const confirmUrl = `${baseUrl}/api/v1/emergency-contact/confirm/${consentToken}`;
    const user = await userRepository.findById(userId).catch(() => null);

    if (!(env.isProduction && isDevLogAlertDispatcher())) {
      await alertDispatcher
        .sendTrustedContactOptIn?.({
          toPhone: saved.phone,
          contactName: saved.name,
          userName: user?.displayName ?? 'Your InstaDate contact',
          confirmUrl,
        })
        .catch((err) => {
          logger.error({ err, userId }, 'Emergency contact opt-in SMS delivery failed');
        });
    }

    return {
      contact: {
        id: saved.id,
        name: saved.name,
        phone: saved.phone,
        ...(saved.relation ? { relation: saved.relation } : {}),
        consentConfirmed: saved.consentConfirmed,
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
