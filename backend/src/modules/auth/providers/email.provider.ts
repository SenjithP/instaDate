import nodemailer from 'nodemailer';
import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { ServiceUnavailableError } from '../../../utils/errors.js';

export interface EmailOtpProvider {
  sendOtp(email: string, code: string): Promise<void>;
  sendPasswordReset(email: string, code: string): Promise<void>;
  sendPasswordResetLink(email: string, resetUrl: string): Promise<void>;
  sendSupportTicketUpdateEmail(input: {
    to: string;
    ticketId: string;
    status: string;
    category: string;
    note?: string;
  }): Promise<void>;
}

export interface LocalTestEmailMessage {
  to: string;
  subject: string;
  resetUrl?: string;
  createdAt: Date;
}

const localTestMailbox: LocalTestEmailMessage[] = [];

export function getLocalTestMailbox(): readonly LocalTestEmailMessage[] {
  if (env.NODE_ENV === 'production') {
    return [];
  }
  return localTestMailbox;
}

export function clearLocalTestMailbox(): void {
  localTestMailbox.length = 0;
}

class MockEmailProvider implements EmailOtpProvider {
  async sendOtp(email: string, _code: string): Promise<void> {
    logger.info(
      { email },
      'Mock Email OTP dispatched (dev mode)'
    );
  }

  async sendPasswordReset(email: string, _code: string): Promise<void> {
    logger.info(
      { email },
      'Mock Password Reset Email dispatched (dev mode)'
    );
  }

  async sendPasswordResetLink(email: string, resetUrl: string): Promise<void> {
    if (env.NODE_ENV !== 'production') {
      localTestMailbox.push({
        to: email,
        subject: 'Reset your PurpleFlag password',
        resetUrl,
        createdAt: new Date(),
      });
    }
    // Never log raw reset token or URL
    logger.info(
      { email },
      'Mock Password Reset Link dispatched (dev mode)'
    );
  }

  async sendSupportTicketUpdateEmail(input: {
    to: string;
    ticketId: string;
    status: string;
    category: string;
    note?: string;
  }): Promise<void> {
    if (env.NODE_ENV !== 'production') {
      localTestMailbox.push({
        to: input.to,
        subject: `Support Ticket #${input.ticketId} updated: ${input.status}`,
        createdAt: new Date(),
      });
    }
    logger.info(
      { email: input.to, ticketId: input.ticketId, status: input.status },
      'Mock Support Ticket Update Email dispatched (dev mode)'
    );
  }
}

function buildOtpEmailText(code: string): string {
  return [
    'PurpleFlag - Meet. Match. Maybe more.',
    '',
    'Hi there,',
    '',
    `Your PurpleFlag verification code is: ${code}`,
    '',
    'Enter this 6-digit code in the PurpleFlag app to sign in. This code expires in 5 minutes.',
    '',
    'If you did not request this code, you can safely ignore this email.',
  ].join('\n');
}

function buildOtpEmailHtml(code: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Your PurpleFlag Verification Code</title>
</head>
<body style="margin:0;padding:0;background-color:#F5EEFF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#2A104D;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
    Your PurpleFlag verification code is ${code}. It expires in 5 minutes.
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F5EEFF;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background-color:#FFFFFF;border-radius:24px;border:1px solid #E5D4FF;overflow:hidden;">
          <tr>
            <td align="center" style="background:linear-gradient(135deg,#7E36E8 0%,#4B168A 100%);background-color:#5E1CA8;padding:28px 24px;">
              <div style="font-size:28px;font-weight:800;letter-spacing:-0.5px;color:#FFFFFF;">PurpleFlag</div>
              <div style="margin-top:6px;font-size:13px;color:#EAD9FF;">Meet. Match. Maybe more.</div>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 28px 24px 28px;">
              <h1 style="margin:0 0 10px 0;font-size:20px;line-height:26px;font-weight:700;color:#4B168A;text-align:center;">
                Verify your email address
              </h1>
              <p style="margin:0 0 22px 0;font-size:14px;line-height:21px;color:#5A348A;text-align:center;">
                Use the 6-digit verification code below to finish signing in to your PurpleFlag account.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="padding:18px 16px;background-color:#FAF4FF;border:1.5px solid #D9BFFF;border-radius:16px;">
                    <span style="font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#4B168A;">${code}</span>
                  </td>
                </tr>
              </table>
              <p style="margin:20px 0 0 0;font-size:13px;line-height:19px;color:#6E4B9E;text-align:center;">
                This code is valid for <strong>5 minutes</strong>. For your security, please do not share it with anyone.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 24px 28px;border-top:1px solid #F1E6FF;text-align:center;">
              <p style="margin:0;font-size:12px;line-height:18px;color:#8E6EB8;">
                If you didn't request this code, you can safely ignore this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildPasswordResetText(code: string): string {
  return [
    'PurpleFlag - Meet. Match. Maybe more.',
    '',
    'Hi there,',
    '',
    `Your PurpleFlag password reset code is: ${code}`,
    '',
    'Enter this 6-digit code in the PurpleFlag app to reset your password. This code expires in 5 minutes.',
    '',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');
}

function buildPasswordResetHtml(code: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Reset Your PurpleFlag Password</title>
</head>
<body style="margin:0;padding:0;background-color:#F5EEFF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#2A104D;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
    Your PurpleFlag password reset code is ${code}. It expires in 5 minutes.
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F5EEFF;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background-color:#FFFFFF;border-radius:24px;border:1px solid #E5D4FF;overflow:hidden;">
          <tr>
            <td align="center" style="background:linear-gradient(135deg,#7E36E8 0%,#4B168A 100%);background-color:#5E1CA8;padding:28px 24px;">
              <div style="font-size:28px;font-weight:800;letter-spacing:-0.5px;color:#FFFFFF;">PurpleFlag</div>
              <div style="margin-top:6px;font-size:13px;color:#EAD9FF;">Meet. Match. Maybe more.</div>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 28px 24px 28px;">
              <h1 style="margin:0 0 10px 0;font-size:20px;line-height:26px;font-weight:700;color:#4B168A;text-align:center;">
                Reset your password
              </h1>
              <p style="margin:0 0 22px 0;font-size:14px;line-height:21px;color:#5A348A;text-align:center;">
                Use the 6-digit verification code below to set a new password for your PurpleFlag account.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="padding:18px 16px;background-color:#FAF4FF;border:1.5px solid #D9BFFF;border-radius:16px;">
                    <span style="font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:800;letter-spacing:8px;color:#4B168A;">${code}</span>
                  </td>
                </tr>
              </table>
              <p style="margin:20px 0 0 0;font-size:13px;line-height:19px;color:#6E4B9E;text-align:center;">
                This code is valid for <strong>5 minutes</strong>. For your security, please do not share it with anyone.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 24px 28px;border-top:1px solid #F1E6FF;text-align:center;">
              <p style="margin:0;font-size:12px;line-height:18px;color:#8E6EB8;">
                If you didn't request a password reset, you can safely ignore this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

class SmtpEmailProvider implements EmailOtpProvider {
  private readonly transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });

  async sendOtp(email: string, code: string): Promise<void> {
    if (!env.hasSmtp) {
      throw new ServiceUnavailableError(
        'SMTP email delivery is not configured',
        'EMAIL_NOT_CONFIGURED'
      );
    }

    try {
      await this.transporter.sendMail({
        from: env.SMTP_FROM || env.SMTP_USER,
        replyTo: env.SMTP_USER,
        to: email,
        subject: `${code} is your PurpleFlag verification code`,
        text: buildOtpEmailText(code),
        html: buildOtpEmailHtml(code),
      });
    } catch (err) {
      logger.error({ err, email }, 'SMTP email delivery failed');
      throw new ServiceUnavailableError(
        'Failed to send verification email',
        'EMAIL_DELIVERY_FAILED'
      );
    }
  }

  async sendPasswordReset(email: string, code: string): Promise<void> {
    if (!env.hasSmtp) {
      throw new ServiceUnavailableError(
        'SMTP email delivery is not configured',
        'EMAIL_NOT_CONFIGURED'
      );
    }

    try {
      await this.transporter.sendMail({
        from: env.SMTP_FROM || env.SMTP_USER,
        replyTo: env.SMTP_USER,
        to: email,
        subject: `${code} is your PurpleFlag password reset code`,
        text: buildPasswordResetText(code),
        html: buildPasswordResetHtml(code),
      });
    } catch (err) {
      logger.error({ err, email }, 'SMTP password reset email delivery failed');
      throw new ServiceUnavailableError(
        'Failed to send password reset email',
        'EMAIL_DELIVERY_FAILED'
      );
    }
  }

  async sendPasswordResetLink(email: string, resetUrl: string): Promise<void> {
    if (!env.hasSmtp) {
      throw new ServiceUnavailableError(
        'SMTP email delivery is not configured',
        'EMAIL_NOT_CONFIGURED'
      );
    }

    try {
      await this.transporter.sendMail({
        from: env.SMTP_FROM || env.SMTP_USER,
        replyTo: env.SMTP_USER,
        to: email,
        subject: 'Reset your PurpleFlag password',
        text: [
          'PurpleFlag - Meet. Match. Maybe more.',
          '',
          'We received a request to reset your PurpleFlag password.',
          `Open this secure link to set a new password: ${resetUrl}`,
          '',
          'This link expires soon and can only be used once.',
          'If you did not request a password reset, you can safely ignore this email.',
        ].join('\n'),
        html: `<p>We received a request to reset your PurpleFlag password.</p><p><a href="${resetUrl}">Reset your password</a></p><p>This link expires soon and can only be used once.</p>`,
      });
    } catch (err) {
      logger.error({ err, email }, 'SMTP password reset link delivery failed');
      throw new ServiceUnavailableError(
        'Failed to send password reset email',
        'EMAIL_DELIVERY_FAILED'
      );
    }
  }

  async sendSupportTicketUpdateEmail(input: {
    to: string;
    ticketId: string;
    status: string;
    category: string;
    note?: string;
  }): Promise<void> {
    if (!env.hasSmtp) {
      if (env.NODE_ENV !== 'production') {
        localTestMailbox.push({
          to: input.to,
          subject: `Support Ticket #${input.ticketId} updated: ${input.status}`,
          createdAt: new Date(),
        });
        return;
      }
      throw new ServiceUnavailableError(
        'SMTP email delivery is not configured',
        'EMAIL_NOT_CONFIGURED'
      );
    }

    try {
      const noteLine = input.note ? `\nNote from PurpleFlag Support: ${input.note}\n` : '';
      await this.transporter.sendMail({
        from: env.SMTP_FROM || env.SMTP_USER,
        replyTo: env.SMTP_USER,
        to: input.to,
        subject: `Support Ticket #${input.ticketId} updated: ${input.status}`,
        text: `Your PurpleFlag support request (${input.category}) is now ${input.status}.${noteLine}\nYou can view your ticket status anytime in the PurpleFlag app.`,
      });
    } catch (err) {
      logger.error({ err, email: input.to, ticketId: input.ticketId }, 'SMTP support update email failed');
      throw new ServiceUnavailableError(
        'Failed to send support update email',
        'EMAIL_DELIVERY_FAILED'
      );
    }
  }
}

export function getEmailProvider(): EmailOtpProvider {
  if (env.hasSmtp) {
    return new SmtpEmailProvider();
  }
  if (env.isMockMode) {
    return new MockEmailProvider();
  }
  return new SmtpEmailProvider();
}
