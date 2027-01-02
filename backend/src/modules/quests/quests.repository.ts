import { createHash, randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { ConflictError } from '../../utils/errors.js';
import { QuestClueModel } from './questClue.model.js';
import { QuestModel, TreasureHuntModel } from './quests.model.js';
import {
  QuestProgressModel,
  type QuestProgressStatus,
} from './questProgress.model.js';

const mockQuests = new Map<string, any>();
const mockHunts = new Map<string, any>();
const mockClues = new Map<string, any>();
const mockQuestProgress = new Map<
  string,
  {
    questId: string;
    userId: string;
    status: QuestProgressStatus;
    completedCheckpoints: number[];
    rewardsGranted: number;
    grantedCheckpointRewards: number[];
    startedAt: Date;
    completedAt: Date | null;
  }
>();

function mapDoc(doc: any): any {
  if (!doc) return null;
  return {
    id: doc._id ? doc._id.toString() : doc.id,
    title: doc.title,
    description: doc.description,
    category: doc.category,
    rewardType: doc.rewardType,
    rewardAmount: doc.rewardAmount,
    rewardItemId: doc.rewardItemId,
    expiresAt: doc.expiresAt,
    isRepeatable: doc.isRepeatable,
    checkpoints: doc.checkpoints,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const questsRepository = {
  async createQuest(input: {
    title: string;
    description: string;
    category: string;
    rewardType: string;
    rewardAmount: number;
    rewardItemId?: string;
    expiresAt?: Date;
    isRepeatable?: boolean;
    checkpoints?: any[];
    isActive?: boolean;
  }): Promise<any> {
    const now = new Date();

    if (!isDatabaseEnabled()) {
      const record = {
        id: randomUUID(),
        title: input.title,
        description: input.description,
        category: input.category,
        rewardType: input.rewardType,
        rewardAmount: input.rewardAmount,
        rewardItemId: input.rewardItemId,
        expiresAt: input.expiresAt,
        isRepeatable: input.isRepeatable ?? false,
        checkpoints: input.checkpoints ?? [],
        isActive: input.isActive ?? true,
        createdAt: now,
        updatedAt: now,
      };
      mockQuests.set(record.id, record);
      return record;
    }

    const created = await QuestModel.create({
      title: input.title,
      description: input.description,
      category: input.category as any,
      rewardType: input.rewardType as any,
      rewardAmount: input.rewardAmount,
      rewardItemId: input.rewardItemId as any,
      expiresAt: input.expiresAt as any,
      isRepeatable: input.isRepeatable ?? false,
      checkpoints: input.checkpoints ?? [],
      isActive: input.isActive ?? true,
    });

    return mapDoc(created);
  },

  async getQuest(id: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      return mockQuests.get(id) || null;
    }
    const doc = await QuestModel.findById(id).lean();
    return doc ? mapDoc(doc) : null;
  },

  async getActiveQuestByCategory(category: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      for (const [, quest] of mockQuests.entries()) {
        if (quest.category === category && quest.isActive) {
          return quest;
        }
      }
      return null;
    }
    const doc = await QuestModel.findOne({ category: category as any, isActive: true }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async updateQuest(id: string, updates: any): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockQuests.get(id);
      if (!existing) return null;
      const updated = { ...existing, ...updates, updatedAt: new Date() };
      mockQuests.set(id, updated);
      return updated;
    }

    const updated = await QuestModel.findByIdAndUpdate(
      id,
      { ...updates, updatedAt: new Date() },
      { new: true }
    ).lean();

    return updated ? mapDoc(updated) : null;
  },

  async getUserProgress(questId: string, userId: string) {
    if (!isDatabaseEnabled()) {
      return mockQuestProgress.get(`${questId}:${userId}`) ?? null;
    }
    const doc = await QuestProgressModel.findOne({ questId, userId }).lean();
    if (!doc) return null;
    return {
      questId: doc.questId,
      userId: doc.userId,
      status: doc.status as QuestProgressStatus,
      completedCheckpoints: doc.completedCheckpoints ?? [],
      startedAt: doc.startedAt,
      completedAt: doc.completedAt ?? null,
    };
  },

  async completeCheckpoint(
    id: string,
    userId: string,
    checkpointIndex: number
  ): Promise<any | null> {
    const quest = await this.getQuest(id);
    if (
      !quest ||
      !Array.isArray(quest.checkpoints) ||
      checkpointIndex < 0 ||
      checkpointIndex >= quest.checkpoints.length
    ) {
      return null;
    }

    const now = new Date();
    const totalCheckpoints = quest.checkpoints.length;
    const cpReward = Number(quest.checkpoints[checkpointIndex]?.rewardAmount ?? 0);

    if (!isDatabaseEnabled()) {
      const key = `${id}:${userId}`;
      const existing = mockQuestProgress.get(key) ?? {
        questId: id,
        userId,
        status: 'IN_PROGRESS' as QuestProgressStatus,
        completedCheckpoints: [],
        rewardsGranted: 0,
        grantedCheckpointRewards: [],
        startedAt: now,
        completedAt: null,
      };
      if (
        checkpointIndex > 0 &&
        !existing.completedCheckpoints.includes(checkpointIndex - 1)
      ) {
        throw new ConflictError(
          'Previous checkpoint must be completed before unlocking this checkpoint',
          'CHECKPOINT_LOCKED'
        );
      }
      const alreadyCompleted = existing.completedCheckpoints.includes(checkpointIndex);
      if (!alreadyCompleted) {
        existing.completedCheckpoints = [
          ...existing.completedCheckpoints,
          checkpointIndex,
        ].sort((a, b) => a - b);
      }
      if (!existing.grantedCheckpointRewards.includes(checkpointIndex)) {
        existing.grantedCheckpointRewards.push(checkpointIndex);
        existing.rewardsGranted += cpReward;
      }
      if (existing.completedCheckpoints.length >= totalCheckpoints) {
        if (existing.status !== 'COMPLETED') {
          existing.rewardsGranted += Number(quest.rewardAmount ?? 0);
        }
        existing.status = 'COMPLETED';
        existing.completedAt = existing.completedAt ?? now;
      }
      mockQuestProgress.set(key, existing);
      return { quest, progress: existing, duplicate: alreadyCompleted };
    }

    const existingDoc = await QuestProgressModel.findOne({
      questId: id,
      userId,
    }).lean();
    const existingCompleted = existingDoc?.completedCheckpoints ?? [];
    if (
      checkpointIndex > 0 &&
      !existingCompleted.includes(checkpointIndex - 1)
    ) {
      throw new ConflictError(
        'Previous checkpoint must be completed before unlocking this checkpoint',
        'CHECKPOINT_LOCKED'
      );
    }

    const wasAlreadyCompleted = existingCompleted.includes(checkpointIndex);
    const updated = await QuestProgressModel.findOneAndUpdate(
      { questId: id, userId },
      {
        $setOnInsert: { questId: id, userId, startedAt: now },
        $addToSet: { completedCheckpoints: checkpointIndex },
      },
      { upsert: true, new: true }
    ).lean();

    // Atomic idempotent checkpoint reward grant
    const rewardGrantedDoc = await QuestProgressModel.findOneAndUpdate(
      {
        questId: id,
        userId,
        grantedCheckpointRewards: { $ne: checkpointIndex },
      },
      {
        $addToSet: { grantedCheckpointRewards: checkpointIndex },
        $inc: { rewardsGranted: cpReward },
      },
      { new: true }
    ).lean();

    let finalProgress =
      rewardGrantedDoc ??
      (await QuestProgressModel.findOne({ questId: id, userId }).lean()) ??
      updated;
    const completedSet = finalProgress?.completedCheckpoints ?? [checkpointIndex];
    if (
      completedSet.length >= totalCheckpoints &&
      finalProgress?.status !== 'COMPLETED'
    ) {
      const completedDoc = await QuestProgressModel.findOneAndUpdate(
        { questId: id, userId, status: { $ne: 'COMPLETED' } },
        {
          $set: { status: 'COMPLETED', completedAt: now },
          $inc: { rewardsGranted: Number(quest.rewardAmount ?? 0) },
        },
        { new: true }
      ).lean();
      if (completedDoc) {
        finalProgress = completedDoc;
      }
    }

    return {
      quest,
      duplicate: wasAlreadyCompleted,
      progress: {
        questId: finalProgress!.questId,
        userId: finalProgress!.userId,
        status: finalProgress!.status as QuestProgressStatus,
        completedCheckpoints: finalProgress!.completedCheckpoints ?? [],
        rewardsGranted: Number(finalProgress!.rewardsGranted ?? 0),
        grantedCheckpointRewards: finalProgress!.grantedCheckpointRewards ?? [],
        startedAt: finalProgress!.startedAt,
        completedAt: finalProgress!.completedAt ?? null,
      },
    };
  },

  async deleteUserQuestProgress(userId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      for (const [key, item] of mockQuestProgress.entries()) {
        if (item.userId === userId) {
          mockQuestProgress.delete(key);
        }
      }
      return;
    }
    await QuestProgressModel.deleteMany({ userId });
  },

  async deleteUserTreasureHuntsAndClues(
    userId: string
  ): Promise<{ pendingMediaCleanup: string[] }> {
    const now = new Date();
    const pendingMediaCleanup: string[] = [];
    const anonymizedId = `deleted:${createHash('sha256')
      .update(userId)
      .digest('hex')
      .slice(0, 16)}`;
    if (!isDatabaseEnabled()) {
      for (const h of mockHunts.values()) {
        if (h.initiatorId === userId || h.peerId === userId) {
          h.status = 'ABANDONED';
          h.endedReason = 'ACCOUNT_DELETED';
          if (h.initiatorId === userId) h.initiatorId = anonymizedId;
          if (h.peerId === userId) h.peerId = anonymizedId;
          if (h.areaProposal?.proposedBy === userId) {
            h.areaProposal.proposedBy = anonymizedId;
          }
          if (h.areaProposal?.approvals) delete h.areaProposal.approvals[userId];
          if (h.finalMeetingPoint?.consentByUser) {
            delete h.finalMeetingPoint.consentByUser[userId];
          }
          if (h.roles) delete h.roles[userId];
          h.updatedAt = now;
        }
      }
      for (const [cid, c] of mockClues.entries()) {
        if (c.authorId === userId) {
          mockClues.delete(cid);
        } else if (c.completedBy === userId) {
          c.completedBy = anonymizedId;
        }
      }
      return { pendingMediaCleanup };
    }

    const authoredClues = await QuestClueModel.find({
      authorId: userId,
      photoUrl: { $ne: null },
    }).lean();
    if (authoredClues.length > 0) {
      const { getStorageService } = await import(
        '../../services/storage.service.js'
      );
      const storage = getStorageService();
      for (const clue of authoredClues) {
        const url = clue.photoUrl;
        if (typeof url === 'string' && url.includes('/upload/')) {
          const afterUpload = url.split('/upload/')[1] ?? '';
          const publicId = afterUpload
            .replace(/^v\d+\//, '')
            .replace(/\.[^.]+$/, '');
          if (publicId) {
            try {
              const res = await storage.deleteAsset(publicId, 'image');
              if (res.status !== 'deleted' && res.status !== 'not_found') {
                pendingMediaCleanup.push(`image:${publicId}`);
              }
            } catch {
              pendingMediaCleanup.push(`image:${publicId}`);
            }
          }
        }
      }
    }

    // Step 1: Abandon active hunts, unset user-keyed maps, and clean up clues while participant IDs still match
    await Promise.all([
      TreasureHuntModel.updateMany(
        {
          $or: [{ initiatorId: userId }, { peerId: userId }],
          status: {
            $in: [
              'INVITED',
              'AREA_AGREEMENT',
              'CLUE_EDITING',
              'CLUE_REVIEW',
              'IN_PROGRESS',
              'FINAL_MEETING',
            ] as any,
          },
        },
        {
          $set: {
            status: 'ABANDONED',
            endedReason: 'ACCOUNT_DELETED',
            updatedAt: now,
          },
        }
      ),
      TreasureHuntModel.updateMany(
        { $or: [{ initiatorId: userId }, { peerId: userId }] },
        {
          $unset: {
            [`areaProposal.approvals.${userId}`]: '',
            [`finalMeetingPoint.consentByUser.${userId}`]: '',
            [`roles.${userId}`]: '',
          },
        }
      ),
      QuestClueModel.deleteMany({ authorId: userId }),
      QuestClueModel.updateMany(
        { completedBy: userId },
        { $set: { completedBy: anonymizedId, updatedAt: now } }
      ),
    ]);

    // Step 2: Anonymize participant identifiers only after Step 1 queries finish
    await Promise.all([
      TreasureHuntModel.updateMany(
        { initiatorId: userId },
        { $set: { initiatorId: anonymizedId, updatedAt: now } }
      ),
      TreasureHuntModel.updateMany(
        { peerId: userId },
        { $set: { peerId: anonymizedId, updatedAt: now } }
      ),
      TreasureHuntModel.updateMany(
        { 'areaProposal.proposedBy': userId },
        { $set: { 'areaProposal.proposedBy': anonymizedId, updatedAt: now } }
      ),
    ]);

    return { pendingMediaCleanup };
  },

  // --- Treasure Hunt (2.021 - 2.028) ---
  async createHunt(input: {
    matchId: string;
    initiatorId: string;
    peerId: string;
    roles: Record<string, 'EXPLORER' | 'TREASURE'>;
    areaProposal: {
      venueName: string;
      boundaryDescription: string;
      scheduledWindow: string;
      proposedBy: string;
      approvals: Record<string, boolean>;
    };
    expiresAt: Date;
  }): Promise<any> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const record = {
        id: randomUUID(),
        matchId: input.matchId,
        initiatorId: input.initiatorId,
        peerId: input.peerId,
        roles: input.roles,
        status: 'INVITED',
        areaProposal: { ...input.areaProposal, updatedAt: now },
        finalMeetingPoint: {
          venueName: '',
          notes: '',
          consentByUser: {},
          revealed: false,
          revealedAt: null,
        },
        accessibleMode: false,
        expiresAt: input.expiresAt,
        completedAt: null,
        endedReason: null,
        createdAt: now,
        updatedAt: now,
      };
      mockHunts.set(record.id, record);
      return record;
    }
    const created = await TreasureHuntModel.create({
      ...input,
      status: 'INVITED',
      areaProposal: { ...input.areaProposal, updatedAt: now },
    });
    return {
      ...created.toObject(),
      id: created._id.toString(),
    };
  },

  async getHunt(huntId: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      return mockHunts.get(huntId) ?? null;
    }
    const doc = await TreasureHuntModel.findById(huntId).lean();
    return doc ? { ...doc, id: doc._id.toString() } : null;
  },

  async listActiveHuntsForUser(userId: string): Promise<any[]> {
    const activeStatuses = [
      'INVITED',
      'AREA_AGREEMENT',
      'CLUE_EDITING',
      'CLUE_REVIEW',
      'IN_PROGRESS',
      'FINAL_MEETING',
    ];
    if (!isDatabaseEnabled()) {
      return [...mockHunts.values()].filter(
        (h) =>
          (h.initiatorId === userId || h.peerId === userId) &&
          activeStatuses.includes(h.status)
      );
    }
    const docs = await TreasureHuntModel.find({
      $or: [{ initiatorId: userId }, { peerId: userId }],
      status: { $in: activeStatuses as any },
    })
      .sort({ updatedAt: -1 })
      .lean();
    return docs.map((d) => ({ ...d, id: d._id.toString() }));
  },

  async updateHunt(huntId: string, $set: Record<string, any>): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockHunts.get(huntId);
      if (!existing) return null;
      const next = { ...existing, updatedAt: new Date() };
      for (const [k, v] of Object.entries($set)) {
        if (k.includes('.')) {
          const [root, sub] = k.split('.');
          if (root && sub) {
            next[root] = { ...(next[root] ?? {}), [sub]: v };
          }
        } else {
          next[k] = v;
        }
      }
      mockHunts.set(huntId, next);
      return next;
    }
    const updated = await TreasureHuntModel.findByIdAndUpdate(
      huntId,
      { $set: { ...$set, updatedAt: new Date() } },
      { new: true }
    ).lean();
    return updated ? { ...updated, id: updated._id.toString() } : null;
  },

  async proposeHuntAreaAtomic(
    huntId: string,
    expectedRevision: number,
    data: {
      expiresAt: Date;
      venueName: string;
      boundaryDescription: string;
      scheduledWindow: string;
      proposedBy: string;
      approvals: Record<string, boolean>;
    }
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockHunts.get(huntId);
      if (!existing) return null;
      if (!['AREA_AGREEMENT', 'CLUE_EDITING'].includes(existing.status)) {
        return null;
      }
      const currentRevision = Number(existing.areaProposal?.revision ?? 1);
      if (currentRevision !== expectedRevision) {
        return null;
      }
      existing.status = 'AREA_AGREEMENT';
      existing.expiresAt = data.expiresAt;
      existing.areaProposal = {
        venueName: data.venueName,
        boundaryDescription: data.boundaryDescription,
        scheduledWindow: data.scheduledWindow,
        proposedBy: data.proposedBy,
        revision: currentRevision + 1,
        updatedAt: now,
        approvals: data.approvals,
      };
      existing.updatedAt = now;
      return existing;
    }

    const updated = await TreasureHuntModel.findOneAndUpdate(
      {
        _id: huntId,
        status: { $in: ['AREA_AGREEMENT', 'CLUE_EDITING'] },
        'areaProposal.revision': expectedRevision,
      } as any,
      {
        $set: {
          status: 'AREA_AGREEMENT',
          expiresAt: data.expiresAt,
          'areaProposal.venueName': data.venueName,
          'areaProposal.boundaryDescription': data.boundaryDescription,
          'areaProposal.scheduledWindow': data.scheduledWindow,
          'areaProposal.proposedBy': data.proposedBy,
          'areaProposal.updatedAt': now,
          'areaProposal.approvals': data.approvals,
          updatedAt: now,
        },
        $inc: {
          'areaProposal.revision': 1,
        },
      },
      { new: true }
    ).lean();
    return updated ? { ...updated, id: updated._id.toString() } : null;
  },

  async recordAreaApprovalAtomic(
    huntId: string,
    userId: string,
    approve: boolean,
    expectedRevision: number
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockHunts.get(huntId);
      if (!existing) return null;
      if (Number(existing.areaProposal?.revision ?? 1) !== expectedRevision) {
        return null;
      }
      if (existing.status === 'CLUE_EDITING') {
        return existing.areaProposal?.approvals?.[userId] === approve
          ? existing
          : null;
      }
      if (existing.status !== 'AREA_AGREEMENT') {
        return null;
      }
      const approvals = { ...(existing.areaProposal?.approvals ?? {}), [userId]: approve };
      const both =
        approvals[existing.initiatorId] === true &&
        approvals[existing.peerId] === true;
      existing.areaProposal = { ...existing.areaProposal, approvals };
      if (both) {
        existing.status = 'CLUE_EDITING';
        existing.finalMeetingPoint = {
          ...(existing.finalMeetingPoint ?? {}),
          venueName: existing.areaProposal.venueName,
          notes: `${existing.areaProposal.boundaryDescription} (${existing.areaProposal.scheduledWindow})`,
        };
      }
      existing.updatedAt = now;
      return existing;
    }

    const afterVote = await TreasureHuntModel.findOneAndUpdate(
      {
        _id: huntId,
        status: 'AREA_AGREEMENT',
        'areaProposal.revision': expectedRevision,
      },
      {
        $set: {
          [`areaProposal.approvals.${userId}`]: approve,
          updatedAt: now,
        },
      },
      { new: true }
    ).lean();
    if (!afterVote) {
      const latest = await TreasureHuntModel.findById(huntId).lean();
      if (
        latest &&
        latest.status === 'CLUE_EDITING' &&
        Number(latest.areaProposal?.revision ?? 1) === expectedRevision &&
        latest.areaProposal?.approvals?.[userId] === approve
      ) {
        return { ...latest, id: latest._id.toString() };
      }
      return null;
    }

    const revision = Number(afterVote.areaProposal?.revision ?? 1);
    const promoted = await TreasureHuntModel.findOneAndUpdate(
      {
        _id: huntId,
        status: 'AREA_AGREEMENT',
        'areaProposal.revision': revision,
        [`areaProposal.approvals.${afterVote.initiatorId}`]: true,
        [`areaProposal.approvals.${afterVote.peerId}`]: true,
      } as any,
      {
        $set: {
          status: 'CLUE_EDITING',
          'finalMeetingPoint.venueName': afterVote.areaProposal.venueName,
          'finalMeetingPoint.notes': `${afterVote.areaProposal.boundaryDescription} (${afterVote.areaProposal.scheduledWindow})`,
          updatedAt: now,
        },
      },
      { new: true }
    ).lean();
    const finalDoc = promoted ?? afterVote;
    return { ...finalDoc, id: finalDoc._id.toString() };
  },

  async recordFinalConsentAtomic(
    huntId: string,
    userId: string,
    consent: boolean
  ): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockHunts.get(huntId);
      if (!existing) return null;
      const consentByUser = {
        ...(existing.finalMeetingPoint?.consentByUser ?? {}),
        [userId]: consent,
      };
      const both =
        consentByUser[existing.initiatorId] === true &&
        consentByUser[existing.peerId] === true;
      existing.finalMeetingPoint = {
        ...(existing.finalMeetingPoint ?? {}),
        consentByUser,
        revealed: both,
        ...(both ? { revealedAt: now } : {}),
      };
      existing.updatedAt = now;
      return existing;
    }

    const afterVote = await TreasureHuntModel.findOneAndUpdate(
      { _id: huntId, status: { $in: ['FINAL_MEETING', 'COMPLETED'] } },
      {
        $set: {
          [`finalMeetingPoint.consentByUser.${userId}`]: consent,
          ...(consent ? {} : { 'finalMeetingPoint.revealed': false }),
          updatedAt: now,
        },
      },
      { new: true }
    ).lean();
    if (!afterVote) return null;

    if (!consent) {
      return { ...afterVote, id: afterVote._id.toString() };
    }

    const revealedDoc = await TreasureHuntModel.findOneAndUpdate(
      {
        _id: huntId,
        [`finalMeetingPoint.consentByUser.${afterVote.initiatorId}`]: true,
        [`finalMeetingPoint.consentByUser.${afterVote.peerId}`]: true,
      } as any,
      {
        $set: {
          'finalMeetingPoint.revealed': true,
          'finalMeetingPoint.revealedAt': now,
          updatedAt: now,
        },
      },
      { new: true }
    ).lean();
    const finalDoc = revealedDoc ?? afterVote;
    return { ...finalDoc, id: finalDoc._id.toString() };
  },

  async expireOverdueHunts(now = new Date()): Promise<any[]> {
    const activeStatuses = [
      'INVITED',
      'AREA_AGREEMENT',
      'CLUE_EDITING',
      'CLUE_REVIEW',
      'IN_PROGRESS',
      'FINAL_MEETING',
    ];
    if (!isDatabaseEnabled()) {
      const expired: any[] = [];
      for (const h of mockHunts.values()) {
        if (activeStatuses.includes(h.status) && new Date(h.expiresAt) <= now) {
          h.status = 'EXPIRED';
          h.endedReason = 'EXPIRED';
          h.updatedAt = now;
          expired.push(h);
        }
      }
      return expired;
    }
    const overdue = await TreasureHuntModel.find({
      status: { $in: activeStatuses as any },
      expiresAt: { $lte: now },
    }).lean();
    if (overdue.length === 0) return [];
    await TreasureHuntModel.updateMany(
      { _id: { $in: overdue.map((h) => h._id) }, status: { $in: activeStatuses as any } },
      { $set: { status: 'EXPIRED', endedReason: 'EXPIRED', updatedAt: now } }
    );
    return overdue.map((d) => ({ ...d, id: d._id.toString(), status: 'EXPIRED' }));
  },

  async terminateHuntsForUsers(
    userA: string,
    userB: string,
    reason: string
  ): Promise<any[]> {
    const activeStatuses = [
      'INVITED',
      'AREA_AGREEMENT',
      'CLUE_EDITING',
      'CLUE_REVIEW',
      'IN_PROGRESS',
      'FINAL_MEETING',
    ];
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const terminated: any[] = [];
      for (const h of mockHunts.values()) {
        const pairMatch =
          (h.initiatorId === userA && h.peerId === userB) ||
          (h.initiatorId === userB && h.peerId === userA);
        if (pairMatch && activeStatuses.includes(h.status)) {
          h.status = 'ABANDONED';
          h.endedReason = reason;
          h.updatedAt = now;
          terminated.push(h);
        }
      }
      return terminated;
    }
    const active = await TreasureHuntModel.find({
      $or: [
        { initiatorId: userA, peerId: userB },
        { initiatorId: userB, peerId: userA },
      ],
      status: { $in: activeStatuses as any },
    }).lean();
    if (active.length === 0) return [];
    await TreasureHuntModel.updateMany(
      { _id: { $in: active.map((h) => h._id) } },
      { $set: { status: 'ABANDONED', endedReason: reason, updatedAt: now } }
    );
    return active.map((d) => ({ ...d, id: d._id.toString(), status: 'ABANDONED' }));
  },

  async createClue(input: {
    huntId: string;
    authorId: string;
    order: number;
    type: 'TEXT' | 'PHOTO';
    clueText: string;
    photoUrl: string | null;
    hint: string;
    publicLandmark: string;
    moderationStatus: string;
    moderationFlags: string[];
    rejectionReason: string | null;
    checkpointTokenHash: string;
    accessibleCodeHash: string;
    isUnlocked: boolean;
  }): Promise<any> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const record = {
        ...input,
        id: randomUUID(),
        isCompleted: false,
        completedBy: null,
        completedAt: null,
        verificationMethod: null,
        createdAt: now,
        updatedAt: now,
      };
      mockClues.set(record.id, record);
      return record;
    }
    const created = await QuestClueModel.create(input as any);
    return { ...(created as any).toObject(), id: (created as any)._id.toString() };
  },

  async getClue(clueId: string): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      return mockClues.get(clueId) ?? null;
    }
    const doc = await QuestClueModel.findById(clueId).lean();
    return doc ? { ...doc, id: doc._id.toString() } : null;
  },

  async listCluesByHunt(huntId: string): Promise<any[]> {
    if (!isDatabaseEnabled()) {
      return [...mockClues.values()]
        .filter((c) => c.huntId === huntId)
        .sort((a, b) => a.order - b.order);
    }
    const docs = await QuestClueModel.find({ huntId }).sort({ order: 1 }).lean();
    return docs.map((d) => ({ ...d, id: d._id.toString() }));
  },

  async updateClue(clueId: string, updates: Record<string, any>): Promise<any | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockClues.get(clueId);
      if (!existing) return null;
      const updated = { ...existing, ...updates, updatedAt: new Date() };
      mockClues.set(clueId, updated);
      return updated;
    }
    const updated = await QuestClueModel.findByIdAndUpdate(
      clueId,
      { $set: { ...updates, updatedAt: new Date() } },
      { new: true }
    ).lean();
    return updated ? { ...updated, id: updated._id.toString() } : null;
  },

  async completeClueAtomically(
    huntId: string,
    clueId: string,
    userId: string,
    method: 'QR' | 'MANUAL_ACCESSIBLE'
  ): Promise<{ clue: any; transitioned: boolean }> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockClues.get(clueId);
      if (!existing || existing.huntId !== huntId) {
        return { clue: null, transitioned: false };
      }
      if (existing.isCompleted) {
        return { clue: existing, transitioned: false };
      }
      if (existing.moderationStatus !== 'PUBLISHED' || !existing.isUnlocked) {
        return { clue: existing, transitioned: false };
      }
      existing.isCompleted = true;
      existing.completedBy = userId;
      existing.completedAt = now;
      existing.verificationMethod = method;
      existing.updatedAt = now;
      return { clue: existing, transitioned: true };
    }

    const updated = await QuestClueModel.findOneAndUpdate(
      {
        _id: clueId,
        huntId,
        moderationStatus: 'PUBLISHED',
        isUnlocked: true,
        isCompleted: false,
      },
      {
        $set: {
          isCompleted: true,
          completedBy: userId,
          completedAt: now,
          verificationMethod: method,
          updatedAt: now,
        },
      },
      { new: true }
    ).lean();

    if (updated) {
      return {
        clue: { ...updated, id: updated._id.toString() },
        transitioned: true,
      };
    }

    const existing = await this.getClue(clueId);
    return { clue: existing, transitioned: false };
  },

  async advanceHuntToFinalMeetingAtomically(huntId: string): Promise<any | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockHunts.get(huntId);
      if (!existing) return null;
      if (existing.status === 'IN_PROGRESS') {
        existing.status = 'FINAL_MEETING';
        existing.updatedAt = now;
      }
      return existing;
    }
    const updated = await TreasureHuntModel.findOneAndUpdate(
      { _id: huntId, status: 'IN_PROGRESS' },
      { $set: { status: 'FINAL_MEETING', updatedAt: now } },
      { new: true }
    ).lean();
    if (updated) return { ...updated, id: updated._id.toString() };
    return await this.getHunt(huntId);
  },
};