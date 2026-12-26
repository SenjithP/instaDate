import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { ServiceUnavailableError } from '../../../utils/errors.js';

export interface PhoneOtpProvider {
  sendOtp(phoneE164: string, code: string): Promise<void>;
}

class MockPhoneProvider implements PhoneOtpProvider {
  async sendOtp(phoneE164: string, _code: string): Promise<void> {
    logger.info(
      { phoneE164 },
      'Mock Phone SMS OTP dispatched (dev mode)'
    );
  }
}

class TwilioPhoneProvider implements PhoneOtpProvider {
  async sendOtp(phoneE164: string, code: string): Promise<void> {
    if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_MESSAGING_SERVICE_SID) {
      throw new ServiceUnavailableError(
        'Twilio SMS credentials are not configured',
        'SMS_NOT_CONFIGURED'
      );
    }

    const url = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`;
    const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: phoneE164,
        Body: `Your PurpleFlag verification code is ${code}. It expires in 5 minutes.`,
        MessagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      let providerErrorCode: number | string | undefined;
      let twilioDetail = '';
      if (text) {
        try {
          const parsed = JSON.parse(text) as {
            code?: number;
            message?: string;
          };
          providerErrorCode = parsed.code;
          if (!env.isProduction && parsed.message) {
            twilioDetail = ` (${parsed.code ?? response.status}: ${parsed.message})`;
          }
        } catch {
          // Ignore non-JSON error body
        }
      }
      logger.error(
        {
          status: response.status,
          providerErrorCode,
          providerRequestId: response.headers.get('twilio-request-id') ?? undefined,
        },
        'Twilio SMS delivery failed'
      );

      throw new ServiceUnavailableError(
        `Failed to deliver SMS verification code${twilioDetail}`,
        'SMS_DELIVERY_FAILED'
      );
    }
  }
}

export function getPhoneProvider(): PhoneOtpProvider {
  if (env.hasSms) {
    return new TwilioPhoneProvider();
  }
  if (env.isMockMode) {
    return new MockPhoneProvider();
  }
  return new TwilioPhoneProvider();
}