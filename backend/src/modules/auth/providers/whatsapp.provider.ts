import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { ServiceUnavailableError } from '../../../utils/errors.js';

export interface WhatsAppOtpProvider {
  sendOtp(phoneE164: string, code: string): Promise<void>;
}

class MockWhatsAppProvider implements WhatsAppOtpProvider {
  async sendOtp(phoneE164: string, _code: string): Promise<void> {
    logger.info(
      { phoneE164 },
      'Mock WhatsApp OTP dispatched (dev mode)'
    );
  }
}

class MetaCloudWhatsAppProvider implements WhatsAppOtpProvider {
  async sendOtp(phoneE164: string, code: string): Promise<void> {
    if (!env.WHATSAPP_API_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
      throw new ServiceUnavailableError(
        'WhatsApp Cloud API credentials are not configured',
        'WHATSAPP_NOT_CONFIGURED'
      );
    }

    const url = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: phoneE164.replace(/^\+/, ''),
        type: 'template',
        template: {
          name: env.WHATSAPP_OTP_TEMPLATE_NAME,
          language: { code: env.WHATSAPP_OTP_TEMPLATE_LANG },
          ...(env.WHATSAPP_OTP_TEMPLATE_NAME !== 'hello_world'
            ? {
                components: [
                  {
                    type: 'body',
                    parameters: [
                      { type: 'text', text: code },
                      { type: 'text', text: 'PurpleFlag' },
                    ],
                  },
                  ...(env.WHATSAPP_OTP_HAS_COPY_BUTTON
                    ? [
                        {
                          type: 'button',
                          sub_type: 'url',
                          index: '0',
                          parameters: [{ type: 'text', text: code }],
                        },
                      ]
                    : []),
                ],
              }
            : {}),
        },
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      let providerErrorCode: number | undefined;
      let providerErrorSubcode: number | undefined;
      let fbTraceId: string | undefined;
      let metaDetail = '';
      if (text) {
        try {
          const parsed = JSON.parse(text) as {
            error?: { code?: number; error_subcode?: number; fbtrace_id?: string; message?: string };
          };
          providerErrorCode = parsed.error?.code;
          providerErrorSubcode = parsed.error?.error_subcode;
          fbTraceId = parsed.error?.fbtrace_id;
          if (!env.isProduction && parsed.error?.message) {
            metaDetail = ` (${parsed.error.code ?? response.status}: ${parsed.error.message})`;
          }
        } catch {
          // Ignore non-JSON error body
        }
      }
      logger.error(
        {
          status: response.status,
          providerErrorCode,
          providerErrorSubcode,
          providerRequestId: response.headers.get('x-fb-request-id') ?? fbTraceId,
        },
        'WhatsApp Cloud API delivery failed'
      );

      throw new ServiceUnavailableError(
        `Failed to deliver WhatsApp verification code${metaDetail}`,
        'WHATSAPP_DELIVERY_FAILED'
      );
    }
  }
}

export function getWhatsAppProvider(): WhatsAppOtpProvider {
  if (env.hasWhatsApp) {
    return new MetaCloudWhatsAppProvider();
  }
  if (env.isMockMode) {
    return new MockWhatsAppProvider();
  }
  return new MetaCloudWhatsAppProvider();
}
