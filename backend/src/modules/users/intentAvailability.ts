export const PRIMARY_R1_INTENTIONS = [
  'Instant',
  'Casual',
  'Chemistry',
  'FWB',
  'Situationship',
  'Friendship',
] as const;

export const EXTENDED_R1_INTENTIONS = [
  'Adventure',
  'Companionship',
  'Romance',
  'Serious relationship',
  'Marriage',
  'Open to possibilities',
] as const;

export const ALL_R1_INTENTIONS = [
  ...PRIMARY_R1_INTENTIONS,
  ...EXTENDED_R1_INTENTIONS,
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

export interface RelationshipPreferenceComparable {
  relationshipStructure?: RelationshipStructureOption;
  reciprocalPreferences?: RelationshipStructureOption[];
}

function acceptsStructure(
  viewer: RelationshipPreferenceComparable,
  target: RelationshipPreferenceComparable
): boolean {
  if (!viewer.reciprocalPreferences?.length || !target.relationshipStructure) {
    return true;
  }
  if (viewer.reciprocalPreferences.includes('Open to either')) {
    return true;
  }
  if (target.relationshipStructure === 'Open to either') {
    return true;
  }
  return viewer.reciprocalPreferences.includes(target.relationshipStructure);
}

/**
 * Enforces mutual relationship-structure compatibility between two users.
 * Backward-compatible when either user has not yet configured Phase 6 preferences.
 */
export function isMutualRelationshipPreferenceMatch(
  userA: RelationshipPreferenceComparable,
  userB: RelationshipPreferenceComparable
): boolean {
  return acceptsStructure(userA, userB) && acceptsStructure(userB, userA);
}

/**
 * Optional intention filtering: when filterIntentions is empty/undefined, all
 * candidates pass. Otherwise the candidate must share at least one selected intention.
 */
export function matchesOptionalIntentionsFilter(
  candidateIntentions: readonly string[] | undefined,
  filterIntentions: readonly string[] | undefined
): boolean {
  if (!filterIntentions || filterIntentions.length === 0) {
    return true;
  }
  if (!candidateIntentions || candidateIntentions.length === 0) {
    return false;
  }
  const candSet = new Set(candidateIntentions);
  return filterIntentions.some((item) => candSet.has(item));
}
