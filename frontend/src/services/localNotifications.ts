import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

type NotificationsModule = typeof import('expo-notifications');

let initialized = false;

function getNotificationsModule(): NotificationsModule | null {
  if (
    Platform.OS === 'web' ||
    !requireOptionalNativeModule('ExpoPushTokenManager')
  ) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as NotificationsModule;
  } catch {
    return null;
  }
}

export async function initPhoneNotifications(): Promise<void> {
  if (initialized) return;
  const Notifications = getNotificationsModule();
  if (!Notifications) return;

  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('messages', {
        name: 'Messages & Matches',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 150, 250],
        lightColor: '#6E14B5',
      });
    }
    initialized = true;
  } catch {
    // Ignore when native module isn't linked
  }
}

export async function showPhoneNotification(params: {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}): Promise<void> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return;

  try {
    await initPhoneNotifications();
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        sound: 'default',
        ...(params.data ? { data: params.data } : {}),
      },
      trigger: null,
    });
  } catch {
    // Non-blocking notification helper
  }
}
