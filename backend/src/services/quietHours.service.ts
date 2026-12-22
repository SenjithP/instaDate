export interface QuietHoursConfig {
  enabled: boolean;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  timezone: string;
}

export const DEFAULT_QUIET_HOURS: QuietHoursConfig = {
  enabled: false,
  startHour: 22,
  startMinute: 0,
  endHour: 7,
  endMinute: 0,
  timezone: 'UTC',
};

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function getLocalMinutesOfDay(date: Date, timeZone: string): number {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);

  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const minStr = parts.find((p) => p.type === 'minute')?.value ?? '0';
  const hour = Number(hourStr) === 24 ? 0 : Number(hourStr);
  const minute = Number(minStr);
  return hour * 60 + minute;
}

/**
 * Evaluates whether `now` falls inside the configured quiet-hours window
 * in the user's local timezone, supporting both same-day and overnight
 * (e.g. 22:00 -> 07:00) schedules as well as DST transitions.
 */
export function isWithinQuietHours(
  config?: Partial<QuietHoursConfig> | null,
  now: Date = new Date()
): boolean {
  if (!config || !config.enabled) return false;

  const startHour = config.startHour ?? 22;
  const startMinute = config.startMinute ?? 0;
  const endHour = config.endHour ?? 7;
  const endMinute = config.endMinute ?? 0;
  const timezone = config.timezone ?? 'UTC';

  const startTotal = startHour * 60 + startMinute;
  const endTotal = endHour * 60 + endMinute;
  if (startTotal === endTotal) return false;

  const currentTotal = getLocalMinutesOfDay(now, timezone);

  if (startTotal < endTotal) {
    return currentTotal >= startTotal && currentTotal < endTotal;
  }

  // Overnight window (e.g. 22:00 -> 07:00)
  return currentTotal >= startTotal || currentTotal < endTotal;
}
