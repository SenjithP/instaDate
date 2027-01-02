import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase, isDatabaseEnabled } from '../config/database.js';
import { logger } from '../config/logger.js';
import { detectDuplicateActiveMeetups, migrateHistoricalInterests } from './migrateR1Collections.js';
import { AuthChallengeModel, OtpIssuanceModel } from '../modules/auth/authChallenge.model.js';
import { RefreshSessionModel } from '../modules/auth/refreshSession.model.js';
import { DateInviteModel } from '../modules/dates/dateInvite.model.js';
import { DateModeSessionModel } from '../modules/dates/dateModeSession.model.js';
import { DatePlanModel } from '../modules/dates/datePlan.model.js';
import { PendingOperationModel } from '../modules/dates/pendingOperation.model.js';
import { InterestModel } from '../modules/interests/interest.model.js';
import { VerificationRecordModel } from '../modules/kyc/verificationRecord.model.js';
import { MatchModel } from '../modules/matches/match.model.js';
import { MeetupModel } from '../modules/meetups/meetup.model.js';
import { BlockModel } from '../modules/safety/block.model.js';
import { ModerationAppealModel } from '../modules/safety/moderationAppeal.model.js';
import { SafetyReportModel } from '../modules/safety/safetyReport.model.js';
import { SharedDateLinkModel } from '../modules/safety/sharedDateLink.model.js';
import { TrustedContactModel } from '../modules/safety/trustedContact.model.js';
import { MessageModel } from '../modules/chat/message.model.js';
import { DateFeedbackModel } from '../modules/dates/dateFeedback.model.js';
import { SwipeModel } from '../modules/discover/swipe.model.js';
import {
  AreaNotifyModel,
  DiscoverySessionModel,
} from '../modules/discovery/discoverySession.model.js';
import { EmergencyContactModel } from '../modules/emergencyContact/emergencyContact.model.js';
import { DataExportRequestModel } from '../modules/exports/export.model.js';
import { KycVerificationModel } from '../modules/kyc/kyc.model.js';
import { UserLiveLocationModel } from '../modules/radar/radar.model.js';
import { SosDispatchReceiptModel, SosEventModel } from '../modules/sos/sosEvent.model.js';
import { SupportTicketModel } from '../modules/support/supportTicket.model.js';
import { UserModel } from '../modules/users/user.model.js';
import { AiInteractionModel } from '../modules/ai/ai.model.js';
import { AiConsentModel } from '../modules/ai/aiConsent.model.js';
import { AiTwinProfileModel } from '../modules/ai/aiTwinProfile.model.js';
import { BillingTransactionModel } from '../modules/billing/billing.model.js';
import { GameModel } from '../modules/games/game.model.js';
import { GameInvitationModel } from '../modules/games/gameInvitation.model.js';
import { GameParticipantModel } from '../modules/games/gameParticipant.model.js';
import { GameSessionModel } from '../modules/games/gameSession.model.js';
import { TowerBestModel } from '../modules/games/tower/towerBest.model.js';
import { QuestModel, TreasureHuntModel } from '../modules/quests/quests.model.js';
import { QuestClueModel } from '../modules/quests/questClue.model.js';
import { QuestProgressModel } from '../modules/quests/questProgress.model.js';

export interface SyncIndexesVerificationResult {
  duplicateActiveMeetups: number;
  duplicatePendingKeys: number;
  meetupPartialUniqueIndexVerified: boolean;
  pendingOperationKeyUniqueIndexVerified: boolean;
  sosDispatchReceiptUniqueIndexVerified: boolean;
  r2IndexesVerified: boolean;
}

const REQUIRED_ACTIVE_STATUSES = [
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'DATE_MODE_ACTIVE',
];

async function detectDuplicatePendingOperationKeys(): Promise<
  Array<{ operationKey: string; count: number }>
> {
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB connection is not active');
  const exists = await db.listCollections({ name: 'pendingoperations' }).hasNext();
  if (!exists) return [];
  const rows = await db
    .collection('pendingoperations')
    .aggregate([
      { $group: { _id: '$operationKey', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray();
  return rows.map((r) => ({
    operationKey: String(r._id),
    count: Number(r.count),
  }));
}

export async function syncAllPhase1Indexes(
  options: { runInterestMigration?: boolean } = {}
): Promise<SyncIndexesVerificationResult> {
  // 1. Safe preflight: refuse unsafe unique-index creation if duplicate active meetups exist
  const duplicateActiveMeetups = await detectDuplicateActiveMeetups();
  if (duplicateActiveMeetups.length > 0) {
    logger.error(
      { count: duplicateActiveMeetups.length, duplicates: duplicateActiveMeetups },
      'Refusing index synchronization: duplicate active meetups exist'
    );
    throw new Error(
      `DUPLICATE_ACTIVE_MEETUPS_DETECTED: ${duplicateActiveMeetups.length} match(es) contain multiple active meetups`
    );
  }

  // 2. Safe preflight: refuse if duplicate pending operation keys exist
  const duplicatePendingKeys = await detectDuplicatePendingOperationKeys();
  if (duplicatePendingKeys.length > 0) {
    logger.error(
      { count: duplicatePendingKeys.length },
      'Refusing index synchronization: duplicate pending operation keys exist'
    );
    throw new Error(
      `DUPLICATE_PENDING_KEYS_DETECTED: ${duplicatePendingKeys.length} duplicate operationKey value(s)`
    );
  }

  // 3. Preserve historical interests preflight reconciliation
  if (options.runInterestMigration !== false) {
    const interestMigration = await migrateHistoricalInterests({ dryRun: false });
    logger.info({ interestMigration }, 'Historical interests preflight reconciliation completed');
  }

  // 4. Strictly additive index creation across all required Phase 1 models.
  //    NEVER call Model.syncIndexes() or drop any existing index (including matchId_1,
  //    custom collation, hidden, or unrelated operational indexes).
  await Promise.all([
    UserModel.createIndexes(),
    RefreshSessionModel.createIndexes(),
    AuthChallengeModel.createIndexes(),
    OtpIssuanceModel.createIndexes(),
    MatchModel.createIndexes(),
    DateInviteModel.createIndexes(),
    DatePlanModel.createIndexes(),
    DateModeSessionModel.createIndexes(),
    MeetupModel.createIndexes(),
    PendingOperationModel.createIndexes(),
    TrustedContactModel.createIndexes(),
    SafetyReportModel.createIndexes(),
    SharedDateLinkModel.createIndexes(),
    BlockModel.createIndexes(),
    ModerationAppealModel.createIndexes(),
    VerificationRecordModel.createIndexes(),
    KycVerificationModel.createIndexes(),
    InterestModel.createIndexes(),
    MessageModel.createIndexes(),
    DateFeedbackModel.createIndexes(),
    SwipeModel.createIndexes(),
    DiscoverySessionModel.createIndexes(),
    AreaNotifyModel.createIndexes(),
    EmergencyContactModel.createIndexes(),
    DataExportRequestModel.createIndexes(),
    UserLiveLocationModel.createIndexes(),
    SosEventModel.createIndexes(),
    SosDispatchReceiptModel.createIndexes(),
    SupportTicketModel.createIndexes(),
    AiInteractionModel.createIndexes(),
    AiConsentModel.createIndexes(),
    AiTwinProfileModel.createIndexes(),
    BillingTransactionModel.createIndexes(),
    GameModel.createIndexes(),
    GameInvitationModel.createIndexes(),
    GameParticipantModel.createIndexes(),
    GameSessionModel.createIndexes(),
    TowerBestModel.createIndexes(),
    QuestModel.createIndexes(),
    QuestProgressModel.createIndexes(),
    TreasureHuntModel.createIndexes(),
    QuestClueModel.createIndexes(),
  ]);

  // 5. Direct post-sync MongoDB index verification
  const meetupIndexes = await MeetupModel.collection.indexes();
  const activeMeetupIdx = meetupIndexes.find(
    (idx) =>
      idx.name === 'uniq_active_meetup_per_match' &&
      idx.unique === true &&
      idx.key?.matchId === 1
  );
  const partialIn = (activeMeetupIdx?.partialFilterExpression as any)?.status?.$in;
  const meetupPartialUniqueIndexVerified =
    Boolean(activeMeetupIdx) &&
    Array.isArray(partialIn) &&
    REQUIRED_ACTIVE_STATUSES.every((s) => partialIn.includes(s));

  if (!meetupPartialUniqueIndexVerified) {
    throw new Error(
      'INDEX_VERIFICATION_FAILED: uniq_active_meetup_per_match partial unique index is missing or misconfigured'
    );
  }

  const pendingIndexes = await PendingOperationModel.collection.indexes();
  const pendingKeyIdx = pendingIndexes.find(
    (idx) => idx.unique === true && idx.key?.operationKey === 1
  );
  const pendingOperationKeyUniqueIndexVerified = Boolean(pendingKeyIdx);

  if (!pendingOperationKeyUniqueIndexVerified) {
    throw new Error(
      'INDEX_VERIFICATION_FAILED: PendingOperation unique operationKey index is missing'
    );
  }

  const sosReceiptIndexes = await SosDispatchReceiptModel.collection.indexes();
  const sosReceiptUniqueIdx = sosReceiptIndexes.find(
    (idx) =>
      idx.unique === true &&
      idx.key?.sosEventId === 1 &&
      idx.key?.recipientKey === 1
  );
  const sosDispatchReceiptUniqueIndexVerified = Boolean(sosReceiptUniqueIdx);

  if (!sosDispatchReceiptUniqueIndexVerified) {
    throw new Error(
      'INDEX_VERIFICATION_FAILED: SosDispatchReceipt unique (sosEventId, recipientKey) index is missing'
    );
  }

  const [
    aiInteractionIndexes,
    aiConsentIndexes,
    aiTwinIndexes,
    gameIndexes,
    gameParticipantIndexes,
    questProgressIndexes,
    treasureHuntIndexes,
    questClueIndexes,
  ] = await Promise.all([
    AiInteractionModel.collection.indexes(),
    AiConsentModel.collection.indexes(),
    AiTwinProfileModel.collection.indexes(),
    GameModel.collection.indexes(),
    GameParticipantModel.collection.indexes(),
    QuestProgressModel.collection.indexes(),
    TreasureHuntModel.collection.indexes(),
    QuestClueModel.collection.indexes(),
  ]);

  const r2IndexesVerified =
    aiInteractionIndexes.some(
      (idx) => idx.key?.expiresAt === 1 && idx.expireAfterSeconds === 0
    ) &&
    aiTwinIndexes.some(
      (idx) => idx.key?.expiresAt === 1 && idx.expireAfterSeconds === 0
    ) &&
    aiConsentIndexes.some((idx) => idx.unique === true && idx.key?.userId === 1) &&
    gameIndexes.some((idx) => idx.unique === true && idx.key?.gameId === 1) &&
    gameParticipantIndexes.some(
      (idx) =>
        idx.unique === true &&
        idx.key?.sessionId === 1 &&
        idx.key?.userId === 1
    ) &&
    questProgressIndexes.some(
      (idx) =>
        idx.unique === true &&
        idx.key?.questId === 1 &&
        idx.key?.userId === 1
    ) &&
    treasureHuntIndexes.some((idx) => idx.key?.expiresAt === 1) &&
    questClueIndexes.some(
      (idx) =>
        idx.unique === true && idx.key?.huntId === 1 && idx.key?.order === 1
    );

  if (!r2IndexesVerified) {
    throw new Error(
      'INDEX_VERIFICATION_FAILED: One or more required R2 unique or TTL indexes are missing'
    );
  }

  logger.info(
    {
      meetupPartialUniqueIndexVerified,
      pendingOperationKeyUniqueIndexVerified,
      sosDispatchReceiptUniqueIndexVerified,
      r2IndexesVerified,
    },
    'MongoDB indexes synchronized and verified successfully'
  );

  return {
    duplicateActiveMeetups: 0,
    duplicatePendingKeys: 0,
    meetupPartialUniqueIndexVerified,
    pendingOperationKeyUniqueIndexVerified,
    sosDispatchReceiptUniqueIndexVerified,
    r2IndexesVerified,
  };
}

export async function runDatabasePreflightChecks() {
  const [duplicateActiveMeetups, duplicatePendingKeys, interestDryRun] =
    await Promise.all([
      detectDuplicateActiveMeetups(),
      detectDuplicatePendingOperationKeys(),
      migrateHistoricalInterests({ dryRun: true }),
    ]);

  return {
    duplicateActiveMeetups,
    duplicatePendingKeys,
    interestDryRun,
    ok:
      duplicateActiveMeetups.length === 0 &&
      duplicatePendingKeys.length === 0,
  };
}

async function runCli(): Promise<void> {
  if (!isDatabaseEnabled()) {
    throw new Error('MONGODB_URI is required for index preflight or synchronization');
  }
  const isPreflightOnly = process.argv.includes('--preflight-only');
  await connectDatabase({ readOnly: isPreflightOnly });
  try {
    if (isPreflightOnly) {
      const preflight = await runDatabasePreflightChecks();
      logger.info(
        {
          duplicateActiveMeetupsCount: preflight.duplicateActiveMeetups.length,
          duplicatePendingKeysCount: preflight.duplicatePendingKeys.length,
          interestDryRun: preflight.interestDryRun,
        },
        'Read-only database preflight complete'
      );
      if (!preflight.ok) process.exitCode = 1;
      return;
    }
    await syncAllPhase1Indexes({ runInterestMigration: true });
  } finally {
    await disconnectDatabase();
  }
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  (process.argv[1]!.endsWith('syncIndexes.ts') ||
    process.argv[1]!.endsWith('syncIndexes.js'));

if (isDirectExecution) {
  runCli().catch((err) => {
    logger.error({ err }, 'Failed to synchronize MongoDB indexes');
    process.exit(1);
  });
}
