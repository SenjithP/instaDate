import { model, Schema } from 'mongoose';
import { cache } from '../../config/cache.js';
import { isDatabaseEnabled } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { getStorageService } from '../../services/storage.service.js';
import { aiRepository } from '../ai/ai.repository.js';
import { authRepository } from '../auth/auth.repository.js';
import { getFreeNowCacheKey } from '../discover/discover.service.js';
import { discoveryRepository } from '../discovery/discovery.repository.js';
import { getDiscoveryCacheKey } from '../discovery/discovery.service.js';
import { getProfileCacheKey } from '../profile/profile.service.js';
import { questsRepository } from '../quests/quests.repository.js';
import { UserModel } from '../users/user.model.js';
import { TrustedContactModel } from '../safety/trustedContact.model.js';
import { EmergencyContactModel } from '../emergencyContact/emergencyContact.model.js';
import {
  decodeMediaCleanupEntry,
  userRepository,
} from '../users/user.repository.js';

interface WorkerCursorDoc {
  _id: string;
  lastProcessedId: string | null;
  updatedAt: Date;
}

const workerCursorSchema = new Schema<WorkerCursorDoc>(
  {
    _id: { type: String, required: true },
    lastProcessedId: { type: String, default: null },
  },
  { timestamps: true }
);

const AccountDeletionCursorModel = model<WorkerCursorDoc>(
  'AccountDeletionCursor',
  workerCursorSchema
);

const CURSOR_ID = 'account_deletion_worker';
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 60 * 60_000;

function computeBackoffDate(attempts: number, now: Date): Date {
  const delayMs = Math.min(
    MAX_BACKOFF_MS,
    BASE_BACKOFF_MS * 2 ** Math.min(Math.max(0, attempts - 1), 6)
  );
  return new Date(now.getTime() + delayMs);
}

/**
 * Processes pending media cleanup for soft-deleted accounts and purges
 * accounts past their 30-day PD-021 grace period while preserving safety records.
 * Uses persisted cursor rotation, scheduled retry backoff, and per-account
 * error isolation so prolonged failures never starve later accounts.
 */
export async function processPendingAccountDeletions(
  now: Date = new Date(),
  options: { batchSize?: number; maxBatches?: number } = {}
): Promise<{
  processed: number;
  purged: number;
  failed: number;
}> {
  if (!isDatabaseEnabled()) {
    return { processed: 0, purged: 0, failed: 0 };
  }

  const batchSize = options.batchSize ?? 50;
  const maxBatches = options.maxBatches ?? 10;
  let processed = 0;
  let purged = 0;
  let failed = 0;

  const cursorDoc = await AccountDeletionCursorModel.findById(CURSOR_ID).lean();
  let lastId: string | null = cursorDoc?.lastProcessedId ?? null;
  let wrapped = false;
  const storage = getStorageService();

  const eligibilityClause: Record<string, unknown> = {
    $and: [
      {
        $or: [
          { 'accountDeletion.status': 'PENDING_DELETION' },
          { 'accountDeletion.status': 'PURGED', 'accountDeletion.personalDataClearedAt': { $exists: false } },
        ],
      },
      {
        $or: [
          { 'accountDeletion.pendingMediaCleanup.0': { $exists: true } },
          { 'accountDeletion.pendingCleanupTasks.0': { $exists: true } },
          { 'accountDeletion.purgeAfterAt': { $lte: now } },
          { 'accountDeletion.status': 'PURGED' },
        ],
      },
      {
        $or: [
          { 'accountDeletion.nextCleanupAttemptAt': { $exists: false } },
          { 'accountDeletion.nextCleanupAttemptAt': null },
          { 'accountDeletion.nextCleanupAttemptAt': { $lte: now } },
        ],
      },
    ],
  };

  for (let batch = 0; batch < maxBatches; batch += 1) {
    const query: Record<string, unknown> = { ...eligibilityClause };
    if (lastId) {
      query._id = { $gt: lastId };
    }

    let pendingUsers = await UserModel.find(query)
      .sort({ _id: 1 })
      .select('_id accountDeletion')
      .limit(batchSize)
      .lean();

    if (pendingUsers.length === 0 && lastId && !wrapped) {
      // Wrap around from the beginning of the collection
      lastId = null;
      wrapped = true;
      pendingUsers = await UserModel.find(eligibilityClause)
        .sort({ _id: 1 })
        .select('_id accountDeletion')
        .limit(batchSize)
        .lean();
    }

    if (pendingUsers.length === 0) {
      await AccountDeletionCursorModel.findByIdAndUpdate(
        CURSOR_ID,
        { $set: { lastProcessedId: null } },
        { upsert: true }
      );
      break;
    }

    lastId = pendingUsers[pendingUsers.length - 1]!._id.toString();
    await AccountDeletionCursorModel.findByIdAndUpdate(
      CURSOR_ID,
      { $set: { lastProcessedId: lastId } },
      { upsert: true }
    );

    for (const doc of pendingUsers) {
      const userId = doc._id.toString();
      const prevAttempts =
        ((doc.accountDeletion as unknown as { cleanupAttempts?: number })
          ?.cleanupAttempts ?? 0);
      try {
        processed += 1;
        const pendingTasks =
          ((doc.accountDeletion as unknown as { pendingCleanupTasks?: string[] })
            ?.pendingCleanupTasks ?? []);
        const remainingTasks: string[] = [];
        if (pendingTasks.length > 0) {
          for (const task of pendingTasks) {
            try {
              if (task === 'REVOKE_SESSIONS') {
                await authRepository.revokeAllUserSessions(userId);
              } else if (task === 'STOP_DISCOVERY') {
                await discoveryRepository.stopActiveSessions(userId);
              } else if (task === 'CLEAR_CACHE') {
                await Promise.all([
                  cache.delStrict(getProfileCacheKey(userId)),
                  cache.delStrict(getFreeNowCacheKey(userId)),
                  cache.delStrict(getDiscoveryCacheKey(userId)),
                ]);
              } else if (task === 'CLEANUP_R2_DATA') {
                const [, , huntCleanup] = await Promise.all([
                  aiRepository.deleteUserAiData(userId),
                  questsRepository.deleteUserQuestProgress(userId),
                  questsRepository.deleteUserTreasureHuntsAndClues(userId),
                ]);
                if (huntCleanup.pendingMediaCleanup.length > 0) {
                  await UserModel.updateOne(
                    { _id: userId },
                    {
                      $addToSet: {
                        'accountDeletion.pendingMediaCleanup': {
                          $each: huntCleanup.pendingMediaCleanup,
                        },
                      },
                    }
                  );
                }
              }
            } catch {
              remainingTasks.push(task);
            }
          }
          await UserModel.updateOne(
            { _id: userId },
            { $set: { 'accountDeletion.pendingCleanupTasks': remainingTasks } }
          );
        }

        const freshMediaDoc = await UserModel.findById(userId)
          .select('accountDeletion.pendingMediaCleanup')
          .lean();
        const pendingMedia =
          (
            freshMediaDoc?.accountDeletion as unknown as {
              pendingMediaCleanup?: string[];
            }
          )?.pendingMediaCleanup ??
          doc.accountDeletion?.pendingMediaCleanup ??
          [];
        const remaining: string[] = [];
        const succeeded: string[] = [];

        if (pendingMedia.length > 0) {
          for (const entry of pendingMedia) {
            const { publicId, resourceType } = decodeMediaCleanupEntry(entry);
            try {
              const res = await storage.deleteAsset(publicId, resourceType);
              if (res.status !== 'deleted' && res.status !== 'not_found') {
                remaining.push(entry);
              } else {
                succeeded.push(entry);
              }
            } catch {
              remaining.push(entry);
            }
          }
          await userRepository.removePendingMediaCleanup(userId, succeeded);
        }

        if (remaining.length > 0 || remainingTasks.length > 0) {
          const nextAttempts = prevAttempts + 1;
          await UserModel.updateOne(
            { _id: userId },
            {
              $set: {
                'accountDeletion.cleanupAttempts': nextAttempts,
                'accountDeletion.nextCleanupAttemptAt': computeBackoffDate(
                  nextAttempts,
                  now
                ),
              },
            }
          );
        }

        const purgeAfterAt = doc.accountDeletion?.purgeAfterAt;
        if (
          (doc.accountDeletion?.status === 'PURGED' || (purgeAfterAt && purgeAfterAt <= now)) &&
          remaining.length === 0 &&
          remainingTasks.length === 0
        ) {
          // Repeat safely after partial failure. Do not touch reports or SOS evidence.
          await TrustedContactModel.deleteMany({ userId });
          await EmergencyContactModel.deleteMany({ userId });
          const didPurge = await userRepository.purgeExpiredDeletedAccount(userId);
          if (didPurge) {
            purged += 1;
          }
        }
      } catch (err) {
        failed += 1;
        const nextAttempts = prevAttempts + 1;
        await UserModel.updateOne(
          { _id: userId },
          {
            $set: {
              'accountDeletion.cleanupAttempts': nextAttempts,
              'accountDeletion.nextCleanupAttemptAt': computeBackoffDate(
                nextAttempts,
                now
              ),
            },
          }
        ).catch(() => {});
        logger.warn(
          { userId, err },
          'Account deletion worker failed for user; scheduled backoff and continuing batch'
        );
      }
    }

    if (pendingUsers.length < batchSize) {
      break;
    }
  }

  return { processed, purged, failed };
}
