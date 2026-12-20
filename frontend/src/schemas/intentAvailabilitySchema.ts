export const PRIMARY_INTENTIONS = [
  'Instant',
  'Casual',
  'Chemistry',
  'FWB',
  'Situationship',
  'Friendship',
] as const;

export const EXTENDED_INTENTIONS = [
  'Adventure',
  'Companionship',
  'Romance',
  'Serious relationship',
  'Marriage',
  'Open to possibilities',
] as const;

export const ALL_R1_INTENTIONS = [
  ...PRIMARY_INTENTIONS,
  ...EXTENDED_INTENTIONS,
] as const;

export type R1IntentionOption = (typeof ALL_R1_INTENTIONS)[number];

export const MAX_INTENTIONS_SELECTION = 3;

export const RELATIONSHIP_STRUCTURES = [
  'Monogamous',
  'Non-monogamous',
  'Open to either',
] as const;

export type RelationshipStructureOption =
  (typeof RELATIONSHIP_STRUCTURES)[number];

export const AVAILABILITY_WINDOWS = ['NOW', '15M', '30M', '60M'] as const;

export type AvailabilityWindowOption = (typeof AVAILABILITY_WINDOWS)[number];

export interface AvailabilityChoice {
  value: AvailabilityWindowOption;
  label: string;
  description: string;
}

export const AVAILABILITY_OPTIONS: readonly AvailabilityChoice[] = [
  {
    value: 'NOW',
    label: 'Now',
    description: 'Available immediately',
  },
  {
    value: '15M',
    label: '15 minutes',
    description: 'Available in 15 minutes',
  },
  {
    value: '30M',
    label: '30 minutes',
    description: 'Available in 30 minutes',
  },
  {
    value: '60M',
    label: '60 minutes',
    description: 'Available in one hour',
  },
] as const;

export function formatAvailabilityLabel(
  window?: AvailabilityWindowOption | null
): string {
  switch (window) {
    case 'NOW':
      return 'Available now';
    case '15M':
      return 'Available in 15 min';
    case '30M':
      return 'Available in 30 min';
    case '60M':
      return 'Available in 60 min';
    default:
      return 'Available now';
  }
}
