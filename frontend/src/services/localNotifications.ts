import { requireOptionalNativeModule } from 'expo-modules-core';
import { AppState, Platform } from 'react-native';

type NotificationsModule = typeof import('expo-notifications');

let initialized = false;
let activeChatMatchId: string | null = null;
const notifiedMessageIds = new Set<string>();
const remoteDeliveredKeys = new Set<string>();
const displayedLocalKeys = new Set<string>();
const pendingLocalDeliveries = new Map<string, Promise<boolean>>();
const acceptedRequestIds = new Map<string, string>();
export const LOCAL_DELIVERY_WAIT_TIMEOUT_MS = 1500;

async function waitForPendingLocalWithTimeout(
  pending: Promise<boolean>,
  timeoutMs = LOCAL_DELIVERY_WAIT_TIMEOUT_MS
): Promise<boolean | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export interface LocalQuietHoursConfig {
  enabled: boolean;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  timezone: string;
}

export interface LocalNotificationSettings {
  matches?: boolean;
  invites?: boolean;
  messages?: boolean;
  mutedMatchIds?: string[];
  quietHours?: LocalQuietHoursConfig;
}

export function isWithinLocalQuietHours(
  quietHours: LocalQuietHoursConfig | null | undefined,
  now = new Date()
): boolean {
  if (!quietHours?.enabled) return false;
  let currentMinutes: number;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: quietHours.timezone || 'UTC',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    currentMinutes = (h === 24 ? 0 : h) * 60 + m;
  } catch {
    currentMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  }
  const start = (quietHours.startHour ?? 22) * 60 + (quietHours.startMinute ?? 0);
  const end = (quietHours.endHour ?? 7) * 60 + (quietHours.endMinute ?? 0);
  if (start === end) return false;
  if (start < end) {
    return currentMinutes >= start && currentMinutes < end;
  }
  return currentMinutes >= start || currentMinutes < end;
}

export function shouldDisplayLocalNotification(
  notifications: LocalNotificationSettings | null | undefined,
  category: 'messages' | 'matches' | 'invites',
  options?: { matchId?: string; now?: Date }
): boolean {
  // Fail closed when verified notification preferences are unavailable
  if (!notifications) return false;
  if (category === 'messages' && notifications.messages === false) return false;
  if (category === 'matches' && notifications.matches === false) return false;
  if (category === 'invites' && notifications.invites === false) return false;
  if (options?.matchId && notifications.mutedMatchIds?.includes(options.matchId)) {
    return false;
  }
  if (isWithinLocalQuietHours(notifications.quietHours, options?.now)) {
    return false;
  }
  return true;
}

export function resolveNotificationDedupeKey(
  data?: Record<string, unknown>
): string | null {
  if (!data) return null;
  if (typeof data.notificationId === 'string' && data.notificationId.trim()) {
    return data.notificationId.trim();
  }
  if (typeof data.messageId === 'string' && data.messageId.trim()) {
    return `message:${data.messageId.trim()}`;
  }
  if (
    data.notificationType === 'MATCH_CREATED' &&
    typeof data.matchId === 'string' &&
    data.matchId.trim()
  ) {
    return `match:${data.matchId.trim()}`;
  }
  return null;
}

export function hasNotificationBeenDelivered(data?: Record<string, unknown>): boolean {
  const key = resolveNotificationDedupeKey(data);
  return Boolean(key && (notifiedMessageIds.has(key) || pendingLocalDeliveries.has(key)));
}

export function markNotificationDelivered(
  data?: Record<string, unknown>,
  requestIdentifier?: string,
  source: 'local' | 'remote' = 'remote'
): boolean {
  const key = resolveNotificationDedupeKey(data);
  if (!key) return true;
  if (requestIdentifier && acceptedRequestIds.get(key) === requestIdentifier) {
    return true;
  }
  if (notifiedMessageIds.has(key) || pendingLocalDeliveries.has(key)) return false;
  notifiedMessageIds.add(key);
  if (source === 'remote') {
    remoteDeliveredKeys.add(key);
    if (remoteDeliveredKeys.size > 200) {
      const oldestRemote = remoteDeliveredKeys.values().next().value;
      if (oldestRemote) remoteDeliveredKeys.delete(oldestRemote);
    }
  }
  if (requestIdentifier) {
    acceptedRequestIds.set(key, requestIdentifier);
    if (acceptedRequestIds.size > 200) {
      const oldestReq = acceptedRequestIds.keys().next().value;
      if (oldestReq) acceptedRequestIds.delete(oldestReq);
    }
  }
  if (notifiedMessageIds.size > 200) {
    const oldest = notifiedMessageIds.values().next().value;
    if (oldest) notifiedMessageIds.delete(oldest);
  }
  return true;
}

export function clearNotifiedMessageIdsForTests(): void {
  notifiedMessageIds.clear();
  remoteDeliveredKeys.clear();
  displayedLocalKeys.clear();
  pendingLocalDeliveries.clear();
  acceptedRequestIds.clear();
  initialized = false;
}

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
          | Record<string, unknown>
          | undefined;
        const matchId = typeof data?.matchId === 'string' ? data.matchId : undefined;
        const isViewingThisChat =
          AppState.currentState === 'active' &&
          Boolean(matchId) &&
          matchId === activeChatMatchId;
        const isLocalScheduled = data?.__localScheduled === true;
        const key = resolveNotificationDedupeKey(data);
        let isDuplicate = false;
        if (isLocalScheduled) {
          if (key && (remoteDeliveredKeys.has(key) || displayedLocalKeys.has(key))) {
            isDuplicate = true;
          } else if (key && !isViewingThisChat) {
            displayedLocalKeys.add(key);
            if (displayedLocalKeys.size > 200) {
              const oldestLocal = displayedLocalKeys.values().next().value;
              if (oldestLocal) displayedLocalKeys.delete(oldestLocal);
            }
          }
        } else if (key && displayedLocalKeys.has(key)) {
          isDuplicate = true;
        } else {
          const pendingLocal = key ? pendingLocalDeliveries.get(key) : undefined;
          if (pendingLocal) {
            const outcome = await waitForPendingLocalWithTimeout(pendingLocal);
            if (outcome === 'timeout' && key) {
              pendingLocalDeliveries.delete(key);
            }
            if (outcome === true || (key && displayedLocalKeys.has(key))) {
              if (key) {
                notifiedMessageIds.add(key);
              }
              isDuplicate = true;
            } else {
              isDuplicate = !markNotificationDelivered(data, notification.request.identifier);
            }
          } else {
            isDuplicate = !markNotificationDelivered(data, notification.request.identifier);
          }
        }

        return {
          shouldShowBanner: !isViewingThisChat && !isDuplicate,
          shouldShowList: !isViewingThisChat && !isDuplicate,
          shouldPlaySound: !isViewingThisChat && !isDuplicate,
          shouldSetBadge: !isViewingThisChat && !isDuplicate,
        };
      },
    });

    if (typeof Notifications.addNotificationReceivedListener === 'function') {
      Notifications.addNotificationReceivedListener((notification) => {
        const data = notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        if (data?.__localScheduled === true) return;
        markNotificationDelivered(data, notification.request.identifier);
      });
    }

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
  if (hasNotificationBeenDelivered(params.data)) {
    return;
  }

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

  const dedupeKey = resolveNotificationDedupeKey(params.data);
  let resolvePending: (delivered: boolean) => void = () => undefined;
  if (dedupeKey) {
    const pendingPromise = new Promise<boolean>((resolve) => {
      resolvePending = resolve;
    });
    pendingLocalDeliveries.set(dedupeKey, pendingPromise);
  }

  let delivered = false;
  try {
    await initPhoneNotifications();
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return;
    if (dedupeKey && notifiedMessageIds.has(dedupeKey)) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: params.title,
        body: params.body,
        sound: 'default',
        data: { ...(params.data ?? {}), __localScheduled: true },
      },
      trigger: null,
    });
    if (dedupeKey) {
      pendingLocalDeliveries.delete(dedupeKey);
    }
    markNotificationDelivered(params.data, undefined, 'local');
    delivered = true;
  } catch {
    // Non-blocking notification helper
  } finally {
    if (dedupeKey) {
      pendingLocalDeliveries.delete(dedupeKey);
    }
    resolvePending(delivered);
  }
}
