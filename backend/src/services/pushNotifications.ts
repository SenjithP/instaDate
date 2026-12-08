import { logger } from '../config/logger.js';

export async function sendExpoPushNotification(params: {
  pushToken?: string | undefined;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}): Promise<void> {
  const token = params.pushToken?.trim();
  if (
    !token ||
    (!token.startsWith('ExponentPushToken[') &&
      !token.startsWith('ExpoPushToken['))
  ) {
    return;
  }

  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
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
  } catch (err) {
    logger.warn({ err }, 'Expo push notification delivery failed');
  }
}
