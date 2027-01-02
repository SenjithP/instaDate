import {
  connectDatabase,
  disconnectDatabase,
  isDatabaseEnabled,
} from '../config/database.js';
import { logger } from '../config/logger.js';
import { GameModel } from '../modules/games/game.model.js';
import type { GameCatalogId } from '../modules/games/games.schemas.js';

export type GameCategory =
  | 'ICEBREAKER'
  | 'TRIVIA'
  | 'PSYCHOLOGY'
  | 'ADVENTURE'
  | 'CREATIVE'
  | 'COOP';

export interface R2CatalogEntry {
  gameId: GameCatalogId;
  title: string;
  category: GameCategory;
  description: string;
  minParticipants: number;
  maxParticipants: number;
  estimatedDurationMinutes: number;
  isActive: boolean;
  config: {
    kind: 'GAME' | 'EXPERIENCE';
    syncMode: 'REALTIME' | 'TURN_BASED' | 'ASYNC';
    storyRange: string;
  };
}

export const R2_CATALOG_ENTRIES: readonly R2CatalogEntry[] = [
  {
    gameId: 'G63',
    title: 'Neon Air Hockey',
    category: 'ICEBREAKER',
    description:
      'Real-time air hockey with warm-up practice and first-to-5 goals win condition.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 5,
    isActive: true,
    config: { kind: 'GAME', syncMode: 'REALTIME', storyRange: '2.133-2.135' },
  },
  {
    gameId: 'G64',
    title: 'Co-op Tower Stack',
    category: 'COOP',
    description:
      'Alternating turns dropping blocks onto a shared tower; overhanging parts fall away.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 5,
    isActive: true,
    config: { kind: 'GAME', syncMode: 'REALTIME', storyRange: '2.136-2.138' },
  },
  {
    gameId: 'G65',
    title: 'Reaction Duel',
    category: 'ICEBREAKER',
    description:
      'Best-of-5 reflex duel on a shared GO cue; tapping early loses the round.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 3,
    isActive: true,
    config: { kind: 'GAME', syncMode: 'REALTIME', storyRange: '2.139-2.141' },
  },
  {
    gameId: 'G66',
    title: 'Speed Draw & Guess',
    category: 'CREATIVE',
    description:
      '20-second live turn-based drawing and guessing where each player gets a turn.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 5,
    isActive: true,
    config: { kind: 'GAME', syncMode: 'TURN_BASED', storyRange: '2.142-2.144' },
  },
  {
    gameId: 'G67',
    title: 'Pass-the-Canvas',
    category: 'CREATIVE',
    description:
      'Collaborative two-half drawing connected by two joining neck marks before Big Reveal.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 10,
    isActive: true,
    config: { kind: 'GAME', syncMode: 'ASYNC', storyRange: '2.145-2.147' },
  },
  {
    gameId: 'G68',
    title: 'Four in a Row',
    category: 'ICEBREAKER',
    description:
      '7x6 strategy grid with a single-use pre-match power choice (remove piece or block column).',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 6,
    isActive: true,
    config: { kind: 'GAME', syncMode: 'TURN_BASED', storyRange: '2.148-2.150' },
  },
  {
    gameId: 'G69',
    title: 'Hidden Treasure Grid',
    category: 'ADVENTURE',
    description:
      'Hide 3 coffee cups on a private grid and take turns searching until one player finds all 3.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 8,
    isActive: true,
    config: { kind: 'GAME', syncMode: 'ASYNC', storyRange: '2.151-2.153' },
  },
  {
    gameId: 'G70',
    title: "Liar's Dice",
    category: 'PSYCHOLOGY',
    description:
      'Turn-based bluffing with 3 private dice each, raising bids or challenging to lift the cups.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 8,
    isActive: true,
    config: { kind: 'GAME', syncMode: 'TURN_BASED', storyRange: '2.154-2.156' },
  },
  {
    gameId: 'G71',
    title: 'Beat Battle',
    category: 'TRIVIA',
    description:
      'Best-of-5 audio trivia with cleared 3-second clips and 4 title choices after sound check.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 5,
    isActive: true,
    config: { kind: 'GAME', syncMode: 'REALTIME', storyRange: '2.157-2.159' },
  },
  {
    gameId: 'G72',
    title: 'Escape the Room',
    category: 'COOP',
    description:
      'Asymmetric Clue Finder and Lock Operator roles solving a puzzle within a 5-minute timer.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 5,
    isActive: true,
    config: { kind: 'GAME', syncMode: 'REALTIME', storyRange: '2.160-2.162' },
  },
  {
    gameId: 'G22',
    title: 'Dream Date Builder',
    category: 'CREATIVE',
    description:
      'Shared dating experience to collaboratively pick vibe, food, activity, and plan a date.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 10,
    isActive: true,
    config: {
      kind: 'EXPERIENCE',
      syncMode: 'ASYNC',
      storyRange: '2.081-2.083',
    },
  },
  {
    gameId: 'G28',
    title: 'Treasure Hunt',
    category: 'ADVENTURE',
    description:
      'Shared public-venue clue hunt with mutual area approval, QR/accessible checkpoints, and meeting point.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 20,
    isActive: true,
    config: {
      kind: 'EXPERIENCE',
      syncMode: 'ASYNC',
      storyRange: '2.096-2.098',
    },
  },
  {
    gameId: 'G43',
    title: 'Second Spark',
    category: 'PSYCHOLOGY',
    description:
      'Private post-date reflection where mutual Yes reveals a match and non-mutual choices stay private.',
    minParticipants: 2,
    maxParticipants: 2,
    estimatedDurationMinutes: 5,
    isActive: true,
    config: {
      kind: 'EXPERIENCE',
      syncMode: 'ASYNC',
      storyRange: '2.114-2.116',
    },
  },
];

export interface SeedR2CatalogResult {
  totalCatalogEntries: number;
  upsertedCount: number;
  matchedCount: number;
  modifiedCount: number;
}

/**
 * Idempotently seeds all 10 R2 games (G63-G72) and 3 shared dating experiences
 * (G22, G28, G43) by unique `gameId` without creating duplicates.
 */
export async function seedR2Catalog(): Promise<SeedR2CatalogResult> {
  if (!isDatabaseEnabled()) {
    throw new Error('Cannot seed R2 catalog: database is not connected');
  }

  const operations = R2_CATALOG_ENTRIES.map((entry) => ({
    updateOne: {
      filter: { gameId: entry.gameId },
      update: { $set: entry },
      upsert: true,
    },
  }));

  const bulkResult = await GameModel.bulkWrite(operations, { ordered: true });
  return {
    totalCatalogEntries: R2_CATALOG_ENTRIES.length,
    upsertedCount: bulkResult.upsertedCount,
    matchedCount: bulkResult.matchedCount,
    modifiedCount: bulkResult.modifiedCount,
  };
}

async function runCli(): Promise<void> {
  await connectDatabase();
  try {
    const result = await seedR2Catalog();
    logger.info(result, 'R2 game and experience catalog seeded');
  } finally {
    await disconnectDatabase();
  }
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  (process.argv[1]!.endsWith('seedR2Catalog.ts') ||
    process.argv[1]!.endsWith('seedR2Catalog.js'));

if (isEntrypoint) {
  runCli().catch((err) => {
    logger.error({ err }, 'Failed to seed R2 catalog');
    process.exit(1);
  });
}
