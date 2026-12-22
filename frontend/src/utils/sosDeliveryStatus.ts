export function isInactiveSosError(error: unknown): boolean {
  return typeof error === 'object' && error !== null &&
    'code' in error && error.code === 'SOS_INACTIVE';
}

export type SosDeliveryStatus =
  | 'PENDING'
  | 'SENT'
  | 'PARTIAL'
  | 'DEV_LOGGED'
  | 'PROVIDER_UNCONFIGURED'
  | 'NO_CONTACTS'
  | 'PROVIDER_FAILED';

export interface SosDeliveryFeedback {
  title: string;
  body: string;
  contactNotified: boolean;
}

export interface SosFailedRecipientRef {
  id?: string | null;
  name?: string | null;
  phone: string;
}

export function selectFallbackRecipientPhones(params: {
  confirmedContacts: { id?: string; phone: string }[];
  failedRecipients?: SosFailedRecipientRef[] | null;
  restrictToFailed: boolean;
}): string[] {
  const { confirmedContacts, failedRecipients, restrictToFailed } = params;
  if (!restrictToFailed) {
    return confirmedContacts.map((c) => c.phone).filter(Boolean);
  }
  const failed = Array.isArray(failedRecipients) ? failedRecipients : [];
  if (failed.length === 0) {
    return [];
  }
  const failedIds = new Set(failed.map((r) => r.id).filter((id): id is string => Boolean(id)));
  const failedPhones = new Set(failed.map((r) => r.phone).filter(Boolean));
  const matched = confirmedContacts
    .filter((c) => (c.id && failedIds.has(c.id)) || failedPhones.has(c.phone))
    .map((c) => c.phone)
    .filter(Boolean);
  return matched;
}

export const EMERGENCY_NUMBERS_BY_REGION: Readonly<Record<string, string>> = {
  US: '911',
  CA: '911',
  MX: '911',
  GB: '999',
  UK: '999',
  IE: '999',
  AU: '000',
  JP: '110',
  IN: '112',
  DE: '112',
  FR: '112',
  ES: '112',
  IT: '112',
  NL: '112',
  SE: '112',
  CH: '112',
  AT: '112',
  BE: '112',
  DK: '112',
  NO: '112',
  FI: '112',
  PT: '112',
  PL: '112',
  SG: '999',
  MY: '999',
  HK: '999',
  AE: '999',
  NZ: '111',
  KR: '112',
  BR: '190',
};

export function detectDeviceRegionCode(): string | null {
  try {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Localization = require('expo-localization') as {
        getLocales?: () => { regionCode?: string | null }[];
      };
      const region = Localization.getLocales?.()?.[0]?.regionCode;
      if (region && /^[A-Za-z]{2}$/.test(region.trim())) {
        return region.trim().toUpperCase();
      }
    } catch {
      // Fall through to Intl locale detection
    }
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    const match = locale.match(/[-_]([A-Za-z]{2})\b/);
    return match?.[1] ? match[1].toUpperCase() : null;
  } catch {
    return null;
  }
}

export function resolveEmergencyNumber(
  regionOrPhone?: string | null,
  fallbackRegion?: string | null
): string | null {
  const detectedRegion = detectDeviceRegionCode();
  const candidates = [
    regionOrPhone && /^[A-Za-z]{2}$/.test(regionOrPhone.trim()) ? regionOrPhone : null,
    fallbackRegion && /^[A-Za-z]{2}$/.test(fallbackRegion.trim()) ? fallbackRegion : null,
    detectedRegion,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const upper = raw.trim().toUpperCase();
    if (EMERGENCY_NUMBERS_BY_REGION[upper]) {
      return EMERGENCY_NUMBERS_BY_REGION[upper]!;
    }
    if (/^[A-Za-z]{2}$/.test(upper)) {
      return null;
    }
  }
  return null;
}

export function formatSosDeliveryFeedback(params: {
  deliveryStatus: SosDeliveryStatus;
  alertDispatched: boolean;
  locationUnavailable: boolean;
  dispatchedCount?: number;
  failedCount?: number;
  alertedNames?: string[];
  ackAt?: string | null;
  emergencyNumber?: string | null;
}): SosDeliveryFeedback {
  const {
    deliveryStatus,
    alertDispatched,
    locationUnavailable,
    dispatchedCount,
    failedCount,
    alertedNames,
    ackAt,
    emergencyNumber,
  } = params;
  const callLabel = emergencyNumber ?? 'local emergency services';
  const namesSuffix =
    alertedNames && alertedNames.length > 0
      ? ` Submitted to: ${alertedNames.join(', ')}.`
      : '';
  const ackSuffix = ackAt
    ? ` Provider ACK: ${new Date(ackAt).toLocaleTimeString()}.`
    : '';

  if (deliveryStatus === 'PENDING') {
    return {
      title: 'SOS Alert Pending',
      body: `Delivery is unconfirmed. Call ${callLabel} directly if you need immediate help. Retry to check the alert.`,
      contactNotified: false,
    };
  }

  if (deliveryStatus === 'PARTIAL' && alertDispatched) {
    return {
      title: 'SOS Recorded — Partial Alert Submission',
      body: `Emergency alert submitted to ${dispatchedCount ?? 1} contact(s), while ${failedCount ?? 1} failed.${namesSuffix}${ackSuffix} Call ${callLabel} if you need immediate help.`,
      contactNotified: true,
    };
  }

  if (deliveryStatus === 'SENT' && alertDispatched) {
    return {
      title: locationUnavailable
        ? 'SOS Alert Submitted (Location Unavailable)'
        : 'SOS Alert Submitted',
      body: locationUnavailable
        ? `An emergency alert has been submitted to your contact.${namesSuffix}${ackSuffix} Live GPS location was unavailable.`
        : `An emergency alert has been submitted to your contact with your live tracking link.${namesSuffix}${ackSuffix} Updates are sent every 30 seconds.`,
      contactNotified: true,
    };
  }

  if (deliveryStatus === 'DEV_LOGGED') {
    return {
      title: 'SOS Recorded (Development Mode)',
      body: locationUnavailable
        ? 'SOS event recorded and logged in development mode (location unavailable). No real alert was dispatched.'
        : 'SOS event recorded and logged in development mode. No real SMS or emergency alert was dispatched.',
      contactNotified: false,
    };
  }

  if (deliveryStatus === 'NO_CONTACTS') {
    return {
      title: 'SOS Recorded — No Confirmed Contact',
      body: `Your SOS event is recorded, but no confirmed trusted contact is configured. Call ${emergencyNumber} directly if you need immediate help.`,
      contactNotified: false,
    };
  }

  return {
    title: 'SOS Recorded — Contact Not Notified',
    body: `Your SOS event is recorded, but automated notification failed or is unavailable. Please call ${emergencyNumber} or retry sending the alert.`,
    contactNotified: false,
  };
}
