import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { gamesRepository } from '../games/games.repository.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { safetyRepository } from '../safety/safety.repository.js';
import { questsRepository } from './quests.repository.js';

const UNSAFE_CLUE_PATTERNS: Array<{ code: string; pattern: RegExp }> = [
  { code: 'PERSON_TRACKING', pattern: /\b(follow|track|stalk|home address|apartment|where (she|he|they) live)\b/i },
  { code: 'PRIVATE_ISOLATED_LOCATION', pattern: /\b(alley|basement|locked room|my car|hotel room|secluded)\b/i },
  { code: 'PII_EXPOSURE', pattern: /(\+?\d[\d\s\-()]{7,}\d|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i },
];

async function resolvePeerContext(input: {
  userId: string;
  sessionId?: string;
  matchId?: string;
  targetUserId?: string;
}): Promise<{ reportedUserId: string; matchId?: string; session?: any }> {
  let resolvedMatchId = input.matchId;
  let session: any = null;

  if (input.sessionId) {
    session = await gamesRepository.getSession(input.sessionId);
    if (!session) {
      throw new NotFoundError('Game session not found', 'GAME_SESSION_NOT_FOUND');
    }
    resolvedMatchId = session.matchId;
  }

  if (resolvedMatchId) {
    const match = await matchesRepository.findById(resolvedMatchId);
    if (!match) {
      throw new NotFoundError('Match not found', 'MATCH_NOT_FOUND');
    }
    if (!match.users.includes(input.userId)) {
      throw new ForbiddenError(
        'Not authorized for this match',
        'FORBIDDEN_MATCH_ACCESS'
      );
    }
    const peerId = match.users.find((u) => u !== input.userId);
    if (!peerId) {
      throw new BadRequestError(
        'Unable to resolve target participant',
        'TARGET_REQUIRED'
      );
    }
    return { reportedUserId: peerId, matchId: match.id, session };
  }

  if (input.targetUserId && input.targetUserId !== input.userId) {
    return { reportedUserId: input.targetUserId };
  }

  throw new BadRequestError(
    'A valid sessionId, matchId, or targetUserId is required to report an unsafe clue',
    'TARGET_REQUIRED'
  );
}

import { resolveScheduledWindowDates } from './quests.schemas.js';

function computeHuntExpiry(
  scheduledWindow: string,
  scheduledEndAt?: Date,
  expiresInMinutes?: number,
  timezoneOffsetMinutes?: number
): Date {
  if (scheduledEndAt && !Number.isNaN(scheduledEndAt.getTime())) {
    return new Date(scheduledEndAt.getTime() + 30 * 60_000);
  }
  const resolved = resolveScheduledWindowDates(
    scheduledWindow,
    new Date(),
    timezoneOffsetMinutes
  );
  if (resolved) {
    return new Date(resolved.endDate.getTime() + 30 * 60_000);
  }
  return new Date(Date.now() + (expiresInMinutes ?? 120) * 60_000);
}

export const questsService = {
  validateClueSafety(clueText: string): {
    safe: boolean;
    flags: string[];
    recoveryActions: Array<'REPORT' | 'REPLACE' | 'STOP_GAME' | 'ACCESSIBLE_ALTERNATIVE'>;
  } {
    const trimmed = clueText.trim();
    const flags = UNSAFE_CLUE_PATTERNS.filter((p) => p.pattern.test(trimmed)).map(
      (p) => p.code
    );
    return {
      safe: flags.length === 0,
      flags,
      recoveryActions: ['REPORT', 'REPLACE', 'STOP_GAME', 'ACCESSIBLE_ALTERNATIVE'],
    };
  },

  async reportUnsafeClue(input: {
    reporterUserId: string;
    targetUserId?: string;
    questId?: string;
    sessionId?: string;
    matchId?: string;
    clueText: string;
    reason?: string;
  }) {
    const check = this.validateClueSafety(input.clueText);
    const context = await resolvePeerContext({
      userId: input.reporterUserId,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      ...(input.matchId ? { matchId: input.matchId } : {}),
      ...(input.targetUserId ? { targetUserId: input.targetUserId } : {}),
    });

    const report = await safetyRepository.createSafetyReport({
      reporterUserId: input.reporterUserId,
      reportedUserId: context.reportedUserId,
      ...(context.matchId ? { matchId: context.matchId } : {}),
      reason: 'UNSAFE_CLUE',
      details: `${input.reason ?? 'Unsafe clue reported'}: ${input.clueText.slice(0, 200)}${check.flags.length ? ` [${check.flags.join(',')}]` : ''}`,
    });

    if (!report?.id) {
      throw new ConflictError(
        'Unable to persist unsafe clue report',
        'REPORT_FAILED'
      );
    }

    return {
      reported: true,
      reportId: report.id,
      blocked: true,
      flags: check.flags,
      recoveryActions: check.recoveryActions,
    };
  },

  async recoverUnsafeClue(input: {
    userId: string;
    sessionId?: string;
    matchId?: string;
    questId?: string;
    action: 'REPLACE' | 'ACCESSIBLE_ALTERNATIVE' | 'WITHDRAW' | 'STOP_GAME';
    replacementClue?: string;
  }) {
    const { assertSessionAuthorized, gamesService } = await import(
      '../games/games.service.js'
    );
    const { gamesRepository } = await import(
      '../games/games.repository.js'
    );

    if (input.action === 'WITHDRAW' || input.action === 'STOP_GAME') {
      if (input.sessionId) {
        const res = await gamesService.leaveGameSession(
          input.sessionId,
          input.userId
        );
        if (
          !res.session ||
          !['ABANDONED', 'COMPLETED'].includes(res.session.status)
        ) {
          throw new ConflictError(
            'Unable to stop game session',
            'STOP_GAME_FAILED'
          );
        }
        return {
          action: input.action,
          recovered: true,
          session: res.session,
        };
      }
      if (input.matchId) {
        await resolvePeerContext({
          userId: input.userId,
          matchId: input.matchId,
        });
        const { sessions } = await gamesRepository.listActiveForUser(
          input.userId
        );
        const matchSessions = sessions.filter(
          (s) =>
            s.matchId === input.matchId &&
            ['WAITING', 'ACTIVE', 'PAUSED'].includes(s.status)
        );
        if (matchSessions.length === 0) {
          throw new NotFoundError(
            'No active game session found for this match',
            'GAME_SESSION_NOT_FOUND'
          );
        }
        let stoppedSession: any = null;
        for (const s of matchSessions) {
          const res = await gamesService.leaveGameSession(s.id, input.userId);
          if (
            !res.session ||
            !['ABANDONED', 'COMPLETED'].includes(res.session.status)
          ) {
            throw new ConflictError(
              'Unable to stop active game session',
              'STOP_GAME_FAILED'
            );
          }
          stoppedSession = res.session;
        }
        return {
          action: input.action,
          recovered: true,
          session: stoppedSession,
        };
      }
      throw new BadRequestError(
        'A valid sessionId or matchId is required to withdraw or stop the game',
        'SESSION_REQUIRED'
      );
    }

    if (!input.sessionId) {
      throw new BadRequestError(
        'A valid sessionId is required for clue recovery',
        'SESSION_REQUIRED'
      );
    }

    const { session } = await assertSessionAuthorized(input.sessionId, input.userId);
    if (!['WAITING', 'ACTIVE', 'PAUSED'].includes(session.status)) {
      throw new ConflictError(
        `Cannot modify clue for a ${session.status} session`,
        'GAME_SESSION_NOT_JOINABLE'
      );
    }

    if (input.action === 'ACCESSIBLE_ALTERNATIVE') {
      const accessibleClue =
        'Describe a well-lit public landmark or cafe nearby without sharing personal routes.';
      const updated = await gamesRepository.updateSession(input.sessionId, {
        'stateData.publicState.accessibleMode': true,
        'stateData.publicState.activeClue': accessibleClue,
      });
      if (!updated) {
        throw new ConflictError(
          'Unable to persist accessible alternative clue',
          'RECOVERY_FAILED'
        );
      }
      return {
        action: input.action,
        recovered: true,
        accessibleMode: true,
        clueText: accessibleClue,
      };
    }

    const replacement = input.replacementClue?.trim() ?? '';
    if (!replacement) {
      throw new BadRequestError(
        'replacementClue is required when replacing a clue',
        'VALIDATION_ERROR'
      );
    }
    const safety = this.validateClueSafety(replacement);
    if (!safety.safe) {
      throw new BadRequestError(
        `Replacement clue failed safety check: ${safety.flags.join(', ')}`,
        'UNSAFE_CLUE'
      );
    }
    const updated = await gamesRepository.updateSession(input.sessionId, {
      'stateData.publicState.activeClue': replacement,
    });
    if (!updated) {
      throw new ConflictError(
        'Unable to persist replacement clue',
        'RECOVERY_FAILED'
      );
    }
    return {
      action: input.action,
      recovered: true,
      clueText: replacement,
    };
  },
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
    return await questsRepository.createQuest(input);
  },

  async getQuest(id: string, userId?: string): Promise<any | null> {
    const quest = await questsRepository.getQuest(id);
    if (!quest) return null;
    if (!userId) return quest;
    const progress = await questsRepository.getUserProgress(id, userId);
    return {
      ...quest,
      userProgress: progress ?? {
        questId: id,
        userId,
        status: 'AVAILABLE',
        completedCheckpoints: [],
        startedAt: null,
        completedAt: null,
      },
    };
  },

  async getActiveQuestByCategory(category: string): Promise<any | null> {
    return await questsRepository.getActiveQuestByCategory(category);
  },

  async completeCheckpoint(
    questId: string,
    userId: string,
    checkpointIndex: number
  ): Promise<any | null> {
    const quest = await questsRepository.getQuest(questId);
    if (!quest) {
      throw new NotFoundError('Quest not found', 'QUEST_NOT_FOUND');
    }
    if (
      !quest.isActive ||
      (quest.expiresAt && new Date(quest.expiresAt) <= new Date())
    ) {
      throw new ConflictError('Quest is expired or inactive', 'QUEST_EXPIRED');
    }
    if (
      !Number.isInteger(checkpointIndex) ||
      checkpointIndex < 0 ||
      !quest.checkpoints ||
      checkpointIndex >= quest.checkpoints.length
    ) {
      throw new BadRequestError('Checkpoint not found', 'CHECKPOINT_NOT_FOUND');
    }
    return await questsRepository.completeCheckpoint(
      questId,
      userId,
      checkpointIndex
    );
  },

  // --- Treasure Hunt (2.021 - 2.028) ---
  async assertHuntAuthorized(huntId: string, userId: string) {
    const hunt = await questsRepository.getHunt(huntId);
    if (!hunt) {
      throw new NotFoundError('Treasure Hunt not found', 'QUEST_NOT_FOUND');
    }
    if (hunt.initiatorId !== userId && hunt.peerId !== userId) {
      throw new ForbiddenError(
        'Not authorized for this Treasure Hunt',
        'FORBIDDEN_MATCH_ACCESS'
      );
    }
    const { assertMatchParticipant } = await import(
      '../games/games.service.js'
    );
    const { peerId } = await assertMatchParticipant(hunt.matchId, userId);
    const activeStatuses = [
      'INVITED',
      'AREA_AGREEMENT',
      'CLUE_EDITING',
      'CLUE_REVIEW',
      'IN_PROGRESS',
      'FINAL_MEETING',
    ];
    if (
      activeStatuses.includes(hunt.status) &&
      hunt.expiresAt &&
      new Date(hunt.expiresAt) <= new Date()
    ) {
      await questsRepository.updateHunt(hunt.id, {
        status: 'EXPIRED',
        endedReason: 'EXPIRED',
      });
      throw new ConflictError('Treasure Hunt has expired', 'QUEST_EXPIRED');
    }
    return { hunt, peerId };
  },

  projectHunt(hunt: any, clues: any[], userId?: string) {
    const myRole = userId ? hunt.roles?.[userId] ?? null : null;
    const isExplorer = myRole === 'EXPLORER';
    const safeClues = clues
      .filter(
        (c) =>
          !isExplorer ||
          c.moderationStatus === 'PUBLISHED' ||
          c.moderationStatus === 'PENDING_REVIEW'
      )
      .map((c) => {
        const {
          checkpointTokenHash: _h,
          accessibleCodeHash: _a,
          ...rest
        } = c;
        if (isExplorer && rest.moderationStatus === 'PENDING_REVIEW') {
          return {
            ...rest,
            clueText: 'Photo safety review — clue details stay hidden until unlocked.',
            hint: '',
            publicLandmark: 'Hidden until unlocked',
          };
        }
        if (
          isExplorer &&
          rest.moderationStatus === 'PUBLISHED' &&
          !rest.isUnlocked &&
          !rest.isCompleted
        ) {
          return {
            ...rest,
            clueText: 'Locked — verify the previous checkpoint to unlock.',
            hint: '',
            photoUrl: null,
            publicLandmark: 'Locked landmark',
          };
        }
        return rest;
      });
    const revealed = Boolean(hunt.finalMeetingPoint?.revealed);
    return {
      ...hunt,
      myRole,
      finalMeetingPoint: {
        venueName: revealed ? hunt.finalMeetingPoint?.venueName ?? '' : '',
        notes: revealed ? hunt.finalMeetingPoint?.notes ?? '' : '',
        consentByUser: hunt.finalMeetingPoint?.consentByUser ?? {},
        revealed,
        revealedAt: hunt.finalMeetingPoint?.revealedAt ?? null,
      },
      clues: safeClues,
    };
  },

  async emitHuntSync(hunt: any, event = 'quest:updated') {
    const { emitToUser } = await import('../../realtime/socket.js');
    const clues = await questsRepository.listCluesByHunt(hunt.id);
    emitToUser(hunt.initiatorId, event, {
      hunt: this.projectHunt(hunt, clues, hunt.initiatorId),
    });
    emitToUser(hunt.peerId, event, {
      hunt: this.projectHunt(hunt, clues, hunt.peerId),
    });
  },

  async createTreasureHunt(
    userId: string,
    input: {
      matchId: string;
      role: 'EXPLORER' | 'TREASURE';
      venueName: string;
      boundaryDescription: string;
      scheduledWindow: string;
      scheduledEndAt?: Date;
      timezoneOffsetMinutes?: number;
      expiresInMinutes?: number;
    }
  ) {
    const { assertMatchParticipant } = await import(
      '../games/games.service.js'
    );
    const { peerId } = await assertMatchParticipant(input.matchId, userId);
    const peerRole = input.role === 'EXPLORER' ? 'TREASURE' : 'EXPLORER';
    const expiresAt = computeHuntExpiry(
      input.scheduledWindow,
      input.scheduledEndAt,
      input.expiresInMinutes,
      input.timezoneOffsetMinutes
    );
    const hunt = await questsRepository.createHunt({
      matchId: input.matchId,
      initiatorId: userId,
      peerId,
      roles: { [userId]: input.role, [peerId]: peerRole },
      areaProposal: {
        venueName: input.venueName.trim(),
        boundaryDescription: input.boundaryDescription.trim(),
        scheduledWindow: input.scheduledWindow.trim(),
        proposedBy: userId,
        approvals: { [userId]: true, [peerId]: false },
      },
      expiresAt,
    });
    await this.emitHuntSync(hunt, 'quest:updated');
    return { hunt: this.projectHunt(hunt, [], userId) };
  },

  async listActiveTreasureHunts(userId: string) {
    await questsRepository.expireOverdueHunts(new Date());
    const hunts = await questsRepository.listActiveHuntsForUser(userId);
    const { assertMatchParticipant } = await import(
      '../games/games.service.js'
    );
    const eligibleHunts: any[] = [];
    for (const h of hunts) {
      if (h.expiresAt && new Date(h.expiresAt) <= new Date()) {
        continue;
      }
      try {
        await assertMatchParticipant(h.matchId, userId);
        const clues = await questsRepository.listCluesByHunt(h.id);
        eligibleHunts.push(this.projectHunt(h, clues, userId));
      } catch {
        // Immediately exclude blocked, unmatched, or ineligible hunts
      }
    }
    return { hunts: eligibleHunts };
  },

  async getTreasureHunt(huntId: string, userId: string) {
    const { hunt } = await this.assertHuntAuthorized(huntId, userId);
    const clues = await questsRepository.listCluesByHunt(huntId);
    return { hunt: this.projectHunt(hunt, clues, userId) };
  },

  async respondTreasureHunt(
    huntId: string,
    userId: string,
    action: 'ACCEPT' | 'DECLINE'
  ) {
    const { hunt } = await this.assertHuntAuthorized(huntId, userId);
    if (hunt.status !== 'INVITED') {
      throw new ConflictError(
        `Hunt invitation is no longer pending (status: ${hunt.status})`,
        'INVALID_HUNT_STATE'
      );
    }
    if (hunt.peerId !== userId) {
      throw new ForbiddenError(
        'Only the invited match can accept or decline this Treasure Hunt',
        'FORBIDDEN_INVITEE_ONLY'
      );
    }
    const nextStatus = action === 'ACCEPT' ? 'AREA_AGREEMENT' : 'WITHDRAWN';
    const updated = await questsRepository.updateHunt(huntId, {
      status: nextStatus,
      ...(action === 'DECLINE' ? { endedReason: 'INVITE_DECLINED' } : {}),
    });
    await this.emitHuntSync(
      updated,
      action === 'ACCEPT' ? 'quest:updated' : 'quest:ended'
    );
    const clues = await questsRepository.listCluesByHunt(huntId);
    return { hunt: this.projectHunt(updated, clues, userId) };
  },

  async proposeHuntArea(
    huntId: string,
    userId: string,
    input: {
      venueName: string;
      boundaryDescription: string;
      scheduledWindow: string;
      scheduledEndAt?: Date;
      timezoneOffsetMinutes?: number;
      expectedRevision: number;
    }
  ) {
    const { hunt, peerId } = await this.assertHuntAuthorized(huntId, userId);
    if (!['AREA_AGREEMENT', 'CLUE_EDITING'].includes(hunt.status)) {
      throw new ConflictError(
        `Area agreement requires accepting the invitation first (current: ${hunt.status})`,
        'INVALID_HUNT_STATE'
      );
    }
    if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 1) {
      throw new ConflictError(
        'Area proposal edit requires a valid expectedRevision',
        'STALE_AREA_REVISION'
      );
    }
    const currentRevision = Number(hunt.areaProposal?.revision ?? 1);
    if (input.expectedRevision !== currentRevision) {
      throw new ConflictError(
        'Area proposal was updated concurrently. Please review the latest details and try again.',
        'STALE_AREA_REVISION'
      );
    }
    const nextExpiresAt = computeHuntExpiry(
      input.scheduledWindow,
      input.scheduledEndAt,
      undefined,
      input.timezoneOffsetMinutes
    );
    // Atomically invalidate previous approvals and increment revision on matching currentRevision
    const updated = await questsRepository.proposeHuntAreaAtomic(
      huntId,
      currentRevision,
      {
        expiresAt: nextExpiresAt,
        venueName: input.venueName.trim(),
        boundaryDescription: input.boundaryDescription.trim(),
        scheduledWindow: input.scheduledWindow.trim(),
        proposedBy: userId,
        approvals: { [userId]: true, [peerId]: false },
      }
    );
    if (!updated) {
      throw new ConflictError(
        'Area proposal was updated concurrently. Please review the latest details and try again.',
        'STALE_AREA_REVISION'
      );
    }
    await this.emitHuntSync(updated, 'quest:updated');
    const clues = await questsRepository.listCluesByHunt(huntId);
    return { hunt: this.projectHunt(updated, clues, userId) };
  },

  async approveHuntArea(
    huntId: string,
    userId: string,
    approve: boolean,
    expectedRevision: number
  ) {
    const { hunt, peerId } = await this.assertHuntAuthorized(huntId, userId);
    if (!Number.isInteger(expectedRevision) || expectedRevision < 1) {
      throw new ConflictError(
        'Area approval requires a valid expectedRevision',
        'STALE_AREA_REVISION'
      );
    }
    if (Number(hunt.areaProposal?.revision ?? 1) !== expectedRevision) {
      throw new ConflictError(
        'Area proposal has changed since you last viewed it. Please review the updated details.',
        'STALE_AREA_REVISION'
      );
    }
    if (
      hunt.status === 'CLUE_EDITING' &&
      hunt.areaProposal?.approvals?.[userId] === approve
    ) {
      const clues = await questsRepository.listCluesByHunt(huntId);
      return { hunt: this.projectHunt(hunt, clues, userId), peerId };
    }
    if (hunt.status !== 'AREA_AGREEMENT') {
      throw new ConflictError(
        `Area approval requires an accepted invitation in AREA_AGREEMENT (current: ${hunt.status})`,
        'INVALID_HUNT_STATE'
      );
    }
    const updated = await questsRepository.recordAreaApprovalAtomic(
      huntId,
      userId,
      approve,
      expectedRevision
    );
    if (!updated) {
      throw new ConflictError(
        'Area proposal has changed since you last viewed it. Please review the updated details.',
        'STALE_AREA_REVISION'
      );
    }
    await this.emitHuntSync(updated, 'quest:updated');
    const clues = await questsRepository.listCluesByHunt(huntId);
    return { hunt: this.projectHunt(updated, clues, userId), peerId };
  },

  async createHuntClue(
    huntId: string,
    userId: string,
    input: {
      order?: number;
      type: 'TEXT' | 'PHOTO';
      clueText: string;
      photoUrl?: string;
      hint?: string;
      publicLandmark: string;
    }
  ) {
    const { hunt } = await this.assertHuntAuthorized(huntId, userId);
    if (!['CLUE_EDITING', 'CLUE_REVIEW', 'IN_PROGRESS'].includes(hunt.status)) {
      throw new ConflictError(
        `Clues can only be authored after area agreement (current: ${hunt.status})`,
        'INVALID_HUNT_STATE'
      );
    }
    if (hunt.roles?.[userId] !== 'TREASURE') {
      throw new ForbiddenError(
        'Only the Treasure role can author clues',
        'FORBIDDEN_ROLE'
      );
    }
    const { questClueService } = await import('./questClue.service.js');
    const created = await questClueService.createClue({
      huntId,
      authorId: userId,
      ...input,
    });
    const updated =
      hunt.status === 'IN_PROGRESS'
        ? hunt
        : await questsRepository.updateHunt(huntId, {
            status: 'CLUE_REVIEW',
          });
    await this.emitHuntSync(updated, 'quest:updated');
    const { checkpointTokenHash: _h, accessibleCodeHash: _a, ...safeClue } = created.clue;
    return {
      clue: safeClue,
      qrToken: created.qrToken,
      accessibleCode: created.accessibleCode,
      safety: created.safety,
      hunt: this.projectHunt(
        updated,
        await questsRepository.listCluesByHunt(huntId),
        userId
      ),
    };
  },

  async reviewHuntClue(
    huntId: string,
    clueId: string,
    userId: string,
    input: {
      action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'PUBLISH' | 'EDIT_RESUBMIT';
      clueText?: string;
      hint?: string;
      publicLandmark?: string;
      photoUrl?: string;
      clearPhoto?: boolean;
      reason?: string;
    }
  ) {
    const { hunt } = await this.assertHuntAuthorized(huntId, userId);
    if (!['CLUE_EDITING', 'CLUE_REVIEW', 'IN_PROGRESS'].includes(hunt.status)) {
      throw new ConflictError(
        `Clue review not available in ${hunt.status} state`,
        'INVALID_HUNT_STATE'
      );
    }
    const { questClueService } = await import('./questClue.service.js');
    const res = await questClueService.reviewOrPublishClue({
      huntId,
      clueId,
      actorId: userId,
      actorRole: hunt.roles?.[userId] ?? null,
      ...input,
    });
    let nextHunt = hunt;
    if (input.action === 'PUBLISH') {
      if (res.clue.order === 0 && hunt.status !== 'IN_PROGRESS') {
        nextHunt = await questsRepository.updateHunt(huntId, {
          status: 'IN_PROGRESS',
        });
      }
    }
    await this.emitHuntSync(nextHunt, 'quest:updated');
    const clues = await questsRepository.listCluesByHunt(huntId);
    // Return only clues visible to this participant after the review.
    const projected = this.projectHunt(nextHunt, clues, userId);
    return {
      clue: projected.clues.find((item: { id: string }) => item.id === clueId) ?? null,
      hunt: projected,
    };
  },

  async getOrRegenerateClueCredentials(
    huntId: string,
    clueId: string,
    userId: string
  ) {
    const { hunt } = await this.assertHuntAuthorized(huntId, userId);
    if (hunt.roles?.[userId] !== 'TREASURE') {
      throw new ForbiddenError(
        'Only the Treasure author can retrieve checkpoint credentials',
        'FORBIDDEN_ROLE'
      );
    }
    const clue = await questsRepository.getClue(clueId);
    if (!clue || clue.huntId !== huntId) {
      throw new NotFoundError('Clue not found for this hunt', 'CLUE_NOT_FOUND');
    }
    if (clue.isCompleted) {
      throw new ConflictError(
        'Completed checkpoints do not issue new credentials',
        'CLUE_ALREADY_COMPLETED'
      );
    }
    const { checkpointVerificationService } = await import(
      './checkpointVerification.service.js'
    );
    const { randomBytes } = await import('node:crypto');
    const { token } = checkpointVerificationService.issueSignedQrToken(
      huntId,
      clue.order
    );
    const accessibleCode = randomBytes(3).toString('hex').toUpperCase();
    const accessibleCodeHash =
      checkpointVerificationService.hashValue(accessibleCode);
    await questsRepository.updateClue(clueId, { accessibleCodeHash });
    return { clueId, qrToken: token, accessibleCode };
  },

  async verifyHuntCheckpoint(
    huntId: string,
    clueId: string,
    userId: string,
    input: {
      method: 'QR' | 'MANUAL_ACCESSIBLE';
      qrToken?: string;
      manualConfirmationCode?: string;
    }
  ) {
    const { hunt } = await this.assertHuntAuthorized(huntId, userId);
    if (hunt.roles?.[userId] !== 'EXPLORER') {
      throw new ForbiddenError(
        'Only the Explorer role can verify checkpoints',
        'FORBIDDEN_ROLE'
      );
    }
    const clues = await questsRepository.listCluesByHunt(huntId);
    const publishedClues = clues.filter(
      (c) => c.moderationStatus === 'PUBLISHED'
    );
    const target = publishedClues.find((c) => c.id === clueId);
    if (!target) {
      throw new NotFoundError('Published checkpoint clue not found', 'CLUE_NOT_FOUND');
    }
    // Idempotent retry even after final checkpoint advanced hunt to FINAL_MEETING / COMPLETED;
    // also repairs any interrupted next-clue unlock or FINAL_MEETING transition.
    if (target.isCompleted) {
      const nextClue = publishedClues.find((c) => c.order > target.order);
      if (nextClue && !nextClue.isUnlocked) {
        await questsRepository.updateClue(nextClue.id, { isUnlocked: true });
      }
      const repairedClues = await questsRepository.listCluesByHunt(huntId);
      const allDone =
        repairedClues.length > 0 &&
        repairedClues.every(
          (c) => c.moderationStatus === 'PUBLISHED' && c.isCompleted
        );
      let finalHunt = hunt;
      if (allDone && hunt.status === 'IN_PROGRESS') {
        finalHunt =
          (await questsRepository.advanceHuntToFinalMeetingAtomically(huntId)) ??
          hunt;
        await this.emitHuntSync(finalHunt, 'quest:updated');
      }
      return {
        verified: true,
        duplicate: true,
        hunt: this.projectHunt(finalHunt, repairedClues, userId),
      };
    }
    if (hunt.status !== 'IN_PROGRESS') {
      throw new ConflictError(
        `Checkpoints can only be verified while hunt is IN_PROGRESS (current: ${hunt.status})`,
        'INVALID_HUNT_STATE'
      );
    }
    const priorIncomplete = publishedClues.some(
      (c) => c.order < target.order && !c.isCompleted
    );
    if (!target.isUnlocked || priorIncomplete) {
      throw new ConflictError(
        'Previous checkpoints must be verified before unlocking this checkpoint',
        'CHECKPOINT_LOCKED'
      );
    }

    const { checkpointVerificationService } = await import(
      './checkpointVerification.service.js'
    );
    const proof = checkpointVerificationService.verifyProof({
      huntId,
      order: target.order,
      expectedTokenHash: target.checkpointTokenHash,
      expectedAccessibleCodeHash: target.accessibleCodeHash,
      method: input.method,
      ...(input.qrToken ? { qrToken: input.qrToken } : {}),
      ...(input.manualConfirmationCode
        ? { manualConfirmationCode: input.manualConfirmationCode }
        : {}),
    });

    const { transitioned } = await questsRepository.completeClueAtomically(
      huntId,
      target.id,
      userId,
      proof.method
    );

    const nextClue = publishedClues.find((c) => c.order > target.order);
    if (nextClue && !nextClue.isUnlocked) {
      await questsRepository.updateClue(nextClue.id, { isUnlocked: true });
    }

    const updatedClues = await questsRepository.listCluesByHunt(huntId);
    const allCluesPublishedAndDone =
      updatedClues.length > 0 &&
      updatedClues.every(
        (c) => c.moderationStatus === 'PUBLISHED' && c.isCompleted
      );

    let updatedHunt = hunt;
    if (allCluesPublishedAndDone) {
      updatedHunt =
        (await questsRepository.advanceHuntToFinalMeetingAtomically(huntId)) ??
        hunt;
    }
    if (transitioned || updatedHunt.status !== hunt.status) {
      await this.emitHuntSync(updatedHunt, 'quest:updated');
    }
    return {
      verified: true,
      duplicate: !transitioned,
      method: proof.method,
      hunt: this.projectHunt(updatedHunt, updatedClues, userId),
    };
  },

  async consentFinalMeetingReveal(
    huntId: string,
    userId: string,
    consent: boolean
  ) {
    const { hunt } = await this.assertHuntAuthorized(huntId, userId);
    if (!['FINAL_MEETING', 'COMPLETED'].includes(hunt.status)) {
      throw new ConflictError(
        `Final meeting point reveal requires completing hunt checkpoints first (current: ${hunt.status})`,
        'INVALID_HUNT_STATE'
      );
    }
    const updated = await questsRepository.recordFinalConsentAtomic(
      huntId,
      userId,
      consent
    );
    if (!updated) {
      throw new ConflictError(
        'Consent could not be recorded in the current state',
        'INVALID_HUNT_STATE'
      );
    }
    await this.emitHuntSync(updated, 'quest:updated');
    const clues = await questsRepository.listCluesByHunt(huntId);
    return {
      revealed: Boolean(updated.finalMeetingPoint?.revealed),
      hunt: this.projectHunt(updated, clues, userId),
    };
  },

  async completeTreasureHunt(
    huntId: string,
    userId: string,
    action: 'COMPLETE' | 'MEET_NORMALLY' | 'END_SAFELY'
  ) {
    const { hunt } = await this.assertHuntAuthorized(huntId, userId);
    if (hunt.status === 'COMPLETED') {
      const clues = await questsRepository.listCluesByHunt(huntId);
      return { hunt: this.projectHunt(hunt, clues, userId) };
    }
    if (action === 'END_SAFELY') {
      return await this.withdrawTreasureHunt(huntId, userId, 'ENDED_SAFELY');
    }
    if (
      hunt.status !== 'FINAL_MEETING' ||
      !hunt.finalMeetingPoint?.revealed
    ) {
      throw new ConflictError(
        'All checkpoints and mutual meeting point reveal must be completed before finishing',
        'INVALID_HUNT_STATE'
      );
    }
    const updated = await questsRepository.updateHunt(huntId, {
      status: 'COMPLETED',
      completedAt: new Date(),
      endedReason: action,
    });
    await this.emitHuntSync(updated, 'quest:ended');
    const clues = await questsRepository.listCluesByHunt(huntId);
    return { hunt: this.projectHunt(updated, clues, userId) };
  },

  async withdrawTreasureHunt(huntId: string, userId: string, reason?: string) {
    const { hunt } = await this.assertHuntAuthorized(huntId, userId);
    if (['COMPLETED', 'WITHDRAWN', 'EXPIRED', 'ABANDONED'].includes(hunt.status)) {
      const clues = await questsRepository.listCluesByHunt(huntId);
      return { hunt: this.projectHunt(hunt, clues, userId) };
    }
    const updated = await questsRepository.updateHunt(huntId, {
      status: 'WITHDRAWN',
      endedReason: reason ?? 'USER_WITHDRAWN',
    });
    await this.emitHuntSync(updated, 'quest:ended');
    const clues = await questsRepository.listCluesByHunt(huntId);
    return { hunt: this.projectHunt(updated, clues, userId) };
  },

  async terminateHuntsForUsers(
    userA: string,
    userB: string,
    reason: string
  ): Promise<number> {
    const terminated = await questsRepository.terminateHuntsForUsers(
      userA,
      userB,
      reason
    );
    for (const h of terminated) {
      await this.emitHuntSync(h, 'quest:ended');
    }
    return terminated.length;
  },
};
