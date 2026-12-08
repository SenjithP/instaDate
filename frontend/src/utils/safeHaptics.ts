type HapticsModule = typeof import('expo-haptics');

function getHaptics(): HapticsModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-haptics') as HapticsModule;
  } catch {
    return null;
  }
}

export async function safeImpact(
  style: 'light' | 'medium' | 'heavy' = 'medium'
): Promise<void> {
  try {
    const Haptics = getHaptics();
    if (!Haptics?.impactAsync) return;
    const mapped =
      style === 'light'
        ? Haptics.ImpactFeedbackStyle.Light
        : style === 'heavy'
          ? Haptics.ImpactFeedbackStyle.Heavy
          : Haptics.ImpactFeedbackStyle.Medium;
    await Haptics.impactAsync(mapped);
  } catch {
    // Ignore when native Haptics module is not linked in current dev binary
  }
}

export async function safeNotification(
  type: 'success' | 'warning' | 'error' = 'error'
): Promise<void> {
  try {
    const Haptics = getHaptics();
    if (!Haptics?.notificationAsync) return;
    const mapped =
      type === 'success'
        ? Haptics.NotificationFeedbackType.Success
        : type === 'warning'
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Error;
    await Haptics.notificationAsync(mapped);
  } catch {
    // Ignore when native Haptics module is not linked in current dev binary
  }
}
