// Cutoff hour (local time) after which "Today evening" is no longer available.
// 18 = 6 PM. After 6 PM, "Today evening" is disabled in UI and rejected in scheduling.
export const TODAY_EVENING_CUTOFF_HOUR = 18;

export function isTodayEveningAvailable(now = new Date()): boolean {
  return now.getHours() < TODAY_EVENING_CUTOFF_HOUR;
}

export function venueHours(
  spot: { weekdayText?: string[]; utcOffsetMinutes?: number; hours?: string },
  label: string, unchangedIso?: string
) {
  if (spot.utcOffsetMinutes === undefined || spot.weekdayText?.length !== 7) return spot.hours;
  try {
    const time = Date.parse(unchangedIso ?? computeScheduledForIso(label));
    const day = new Date(time + spot.utcOffsetMinutes * 60000).getUTCDay();
    return spot.weekdayText[(day + 6) % 7] ?? spot.hours;
  } catch {
    return undefined;
  }
}

export function computeScheduledForIso(label: string, now = new Date()): string {
  const lower = label.toLowerCase();
  if (lower.includes('15 min')) {
    return new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  }
  if (lower.includes('30 min')) {
    return new Date(now.getTime() + 30 * 60 * 1000).toISOString();
  }
  if (lower.includes('1 hour') || lower.includes('60 min')) {
    return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  }
  if (lower.includes('today evening') || lower.includes('tonight')) {
    const target = new Date(now);
    target.setHours(19, 0, 0, 0);
    // Reject if past cutoff (6 PM) OR if 7 PM today has already passed / is within 30 min.
    if (!isTodayEveningAvailable(now) || target.getTime() <= now.getTime() + 30 * 60 * 1000) {
      throw new Error('Today evening is no longer available. Please select another time.');
    }
    return target.toISOString();
  }
  if (lower.includes('tomorrow afternoon')) {
    const target = new Date(now);
    target.setDate(target.getDate() + 1);
    target.setHours(14, 0, 0, 0);
    return target.toISOString();
  }
  if (lower.includes('tomorrow evening')) {
    const target = new Date(now);
    target.setDate(target.getDate() + 1);
    target.setHours(19, 0, 0, 0);
    return target.toISOString();
  }
  if (lower.includes('weekend')) {
    const target = new Date(now);
    const day = target.getDay(); // 0=Sun, 6=Sat
    let daysUntilSat = (6 - day + 7) % 7;
    if (daysUntilSat === 0 && target.getHours() >= 14) {
      daysUntilSat = 1; // Sunday
    }
    target.setDate(target.getDate() + daysUntilSat);
    target.setHours(15, 0, 0, 0);
    if (target.getTime() <= now.getTime() + 60 * 60 * 1000) {
      target.setDate(target.getDate() + 7);
    }
    return target.toISOString();
  }
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
}
