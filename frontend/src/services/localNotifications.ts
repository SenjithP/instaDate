import { requireOptionalNativeModule } from 'expo-modules-core';
import { AppState, Platform } from 'react-native';

type NotificationsModule = typeof import('expo-notifications');

let initialized = false;
let activeChatMatchId: string | null = null;

export function setActiveChatMatchId(matchId: string | null): void {
  activeChatMatchId = matchId;
}

export function getActiveChatMatchId(): string | null {
  return activeChatMatchId;
}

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
      handleNotification: async (notification) => {
        const data = notification.request.content.data as
          | { matchId?: string }
          | undefined;
        const isViewingThisChat =
          AppState.currentState === 'active' &&
          Boolean(data?.matchId) &&
          data?.matchId === activeChatMatchId;

        return {
          shouldShowBanner: !isViewingThisChat,
          shouldShowList: !isViewingThisChat,
          shouldPlaySound: !isViewingThisChat,
          shouldSetBadge: !isViewingThisChat,
        };
      },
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

  const targetMatchId = params.data?.matchId;
  if (
    AppState.currentState === 'active' &&
    typeof targetMatchId === 'string' &&
    targetMatchId === activeChatMatchId
  ) {
    return;
  }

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
