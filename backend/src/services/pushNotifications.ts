import { logger } from '../config/logger.js';

export type ExpoPushParams = {
  pushToken?: string | undefined;
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

let testPushSender: ((params: ExpoPushParams) => Promise<boolean | void>) | null = null;

export function setExpoPushSenderForTests(
  fn: ((params: ExpoPushParams) => Promise<boolean | void>) | null
): void {
  testPushSender = fn;
}

function isExpoPushTicketAccepted(ticket: unknown): boolean {
  if (!ticket || typeof ticket !== 'object') return false;
  const record = ticket as { status?: unknown; id?: unknown };
  return (
    record.status === 'ok' &&
    typeof record.id === 'string' &&
    record.id.trim().length > 0
  );
}

export function isExpoPushResponseAccepted(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const record = payload as { errors?: unknown; data?: unknown };
  if (Array.isArray(record.errors) && record.errors.length > 0) {
    return false;
  }
  const data = record.data;
  if (Array.isArray(data)) {
    return data.length > 0 && data.every(isExpoPushTicketAccepted);
  }
  return isExpoPushTicketAccepted(data);
}

export async function sendExpoPushNotification(params: ExpoPushParams): Promise<boolean> {
  const token = params.pushToken?.trim();
  if (
    !token ||
    (!token.startsWith('ExponentPushToken[') &&
      !token.startsWith('ExpoPushToken['))
  ) {
    return false;
  }

  if (testPushSender) {
    try {
      const result = await testPushSender(params);
      return result !== false;
    } catch (err) {
      logger.warn({ err }, 'Expo push notification test delivery failed');
      return false;
    }
  }

  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: token,
        sound: 'default',
        title: params.title,
        body: params.body,
        ...(params.data ? { data: params.data } : {}),
      }),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, 'Expo push notification HTTP request failed');
      return false;
    }
    const payload = await res.json().catch(() => null);
    if (!isExpoPushResponseAccepted(payload)) {
      logger.warn({ payload }, 'Expo push notification ticket rejected or malformed');
      return false;
    }
    return true;
  } catch (err) {
    logger.warn({ err }, 'Expo push notification delivery failed');
    return false;
  }
}
