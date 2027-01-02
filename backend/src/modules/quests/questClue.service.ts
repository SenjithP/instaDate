import { randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} from '../../utils/errors.js';
import { checkpointVerificationService } from './checkpointVerification.service.js';
import { questsRepository } from './quests.repository.js';

const UNSAFE_PATTERNS: Array<{ flag: string; regex: RegExp }> = [
  {
    flag: 'PERSON_TRACKING',
    regex:
      /\b(follow (him|her|them)|track (him|her|them)|stalk|live location|gps pin|share.*location)\b/i,
  },
  {
    flag: 'PRIVATE_ADDRESS',
    regex:
      /\b(home|home address|my apartment|apartment|my house|flat number|room number|dorm room|private residence|my place)\b/i,
  },
  {
    flag: 'COERCIVE_OR_UNSAFE',
    regex:
      /\b(alone at night|isolated alley|dark basement|don't tell anyone|secretly meet)\b/i,
  },
];

export function evaluateClueSafety(text: string): {
  safe: boolean;
  flags: string[];
} {
  const flags: string[] = [];
  for (const rule of UNSAFE_PATTERNS) {
    if (rule.regex.test(text)) {
      flags.push(rule.flag);
    }
  }
  return { safe: flags.length === 0, flags };
}

function extractOwnedCloudinaryPublicId(url: string): string | null {
  if (!url.includes('/upload/')) return null;
  const afterUpload = url.split('/upload/')[1] ?? '';
  return afterUpload.replace(/^v\d+\//, '').replace(/\.[^.]+$/, '') || null;
}

export function evaluateFullClueSafety(params: {
  authorId?: string;
  clueText: string;
  hint?: string;
  publicLandmark: string;
  photoUrl?: string | null;
}): { safe: boolean; flags: string[] } {
  const combined = [
    params.clueText,
    params.hint ?? '',
    params.publicLandmark,
    params.photoUrl ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  const res = evaluateClueSafety(combined);
  if (params.photoUrl) {
    if (!/^https:\/\//i.test(params.photoUrl)) {
      res.flags.push('UNTRUSTED_PHOTO_URL');
    } else if (env.CLOUDINARY_CLOUD_NAME) {
      const expectedPrefix = `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/`;
      if (!params.photoUrl.startsWith(expectedPrefix)) {
        res.flags.push('UNTRUSTED_PHOTO_HOST');
      } else if (params.authorId) {
        const publicId = extractOwnedCloudinaryPublicId(params.photoUrl);
        if (
          !publicId ||
          (!publicId.startsWith(`users/${params.authorId}/`) &&
            !publicId.startsWith(`meetnow/quests/${params.authorId}/`))
        ) {
          res.flags.push('UNOWNED_PHOTO_ASSET');
        }
      }
    }
  }
  return {
    safe: res.flags.length === 0,
    flags: Array.from(new Set(res.flags)),
  };
}

export const questClueService = {
  async createClue(params: {
    huntId: string;
    authorId: string;
    order?: number;
    type: 'TEXT' | 'PHOTO';
    clueText: string;
    photoUrl?: string;
    hint?: string;
    publicLandmark: string;
  }) {
    const existing = await questsRepository.listCluesByHunt(params.huntId);
    const order =
      typeof params.order === 'number' ? params.order : existing.length;
    const safety = evaluateFullClueSafety({
      authorId: params.authorId,
      clueText: params.clueText,
      ...(params.hint ? { hint: params.hint } : {}),
      publicLandmark: params.publicLandmark,
      photoUrl: params.photoUrl ?? null,
    });
    const { token, tokenHash } =
      checkpointVerificationService.issueSignedQrToken(params.huntId, order);
    const accessibleCode = randomBytes(3).toString('hex').toUpperCase();
    const accessibleCodeHash =
      checkpointVerificationService.hashValue(accessibleCode);

    // Any clue containing a photo must be treated as PHOTO and require explicit peer approval
    const hasPhoto = Boolean(params.photoUrl?.trim());
    const effectiveType: 'TEXT' | 'PHOTO' = hasPhoto ? 'PHOTO' : params.type;
    const moderationStatus = !safety.safe
      ? 'REJECTED'
      : effectiveType === 'PHOTO' || hasPhoto
        ? 'PENDING_REVIEW'
        : 'APPROVED';

    const clue = await questsRepository.createClue({
      huntId: params.huntId,
      authorId: params.authorId,
      order,
      type: effectiveType,
      clueText: params.clueText.trim(),
      photoUrl: params.photoUrl ?? null,
      hint: params.hint?.trim() ?? '',
      publicLandmark: params.publicLandmark.trim(),
      moderationStatus,
      moderationFlags: safety.flags,
      rejectionReason: safety.safe
        ? null
        : `Blocked by safety check: ${safety.flags.join(', ')}`,
      checkpointTokenHash: tokenHash,
      accessibleCodeHash,
      isUnlocked: false,
    });

    return {
      clue,
      qrToken: token,
      accessibleCode,
      safety,
    };
  },

  async reviewOrPublishClue(params: {
    huntId: string;
    clueId: string;
    actorId: string;
    actorRole: 'EXPLORER' | 'TREASURE' | null;
    action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'PUBLISH' | 'EDIT_RESUBMIT';
    clueText?: string;
    hint?: string;
    publicLandmark?: string;
    photoUrl?: string;
    clearPhoto?: boolean;
    reason?: string;
  }) {
    const clue = await questsRepository.getClue(params.clueId);
    if (!clue || clue.huntId !== params.huntId) {
      throw new BadRequestError('Clue not found for this hunt', 'CLUE_NOT_FOUND');
    }

    if (clue.moderationStatus === 'PUBLISHED' || clue.isCompleted) {
      throw new ConflictError('This clue has already been published', 'CLUE_ALREADY_PUBLISHED');
    }
    if (
      (params.action === 'APPROVE' || params.action === 'REJECT') &&
      params.actorId !== clue.authorId &&
      (params.actorRole !== 'EXPLORER' || clue.moderationStatus !== 'PENDING_REVIEW')
    ) {
      throw new ConflictError('This clue is not awaiting review', 'CLUE_NOT_PENDING');
    }

    if (params.action === 'EDIT_RESUBMIT' || params.action === 'SUBMIT') {
      if (clue.authorId !== params.actorId || params.actorRole !== 'TREASURE') {
        throw new ForbiddenError(
          'Only the Treasure author can edit or submit clues',
          'FORBIDDEN_ROLE'
        );
      }
      const nextText = params.clueText?.trim() ?? clue.clueText;
      const nextHint =
        params.hint !== undefined ? params.hint.trim() : clue.hint ?? '';
      const nextLandmark =
        params.publicLandmark?.trim() ?? clue.publicLandmark;
      const nextPhotoUrl = params.clearPhoto
        ? null
        : params.photoUrl !== undefined
          ? params.photoUrl.trim()
          : clue.photoUrl ?? null;
      const nextType: 'TEXT' | 'PHOTO' = nextPhotoUrl ? 'PHOTO' : 'TEXT';
      const safety = evaluateFullClueSafety({
        authorId: clue.authorId,
        clueText: nextText,
        hint: nextHint,
        publicLandmark: nextLandmark,
        photoUrl: nextPhotoUrl,
      });
      const nextModerationStatus = !safety.safe
        ? 'REJECTED'
        : nextType === 'PHOTO' || Boolean(nextPhotoUrl)
          ? 'PENDING_REVIEW'
          : 'APPROVED';
      const updated = await questsRepository.updateClue(clue.id, {
        type: nextType,
        clueText: nextText,
        hint: nextHint,
        publicLandmark: nextLandmark,
        photoUrl: nextPhotoUrl,
        moderationStatus: nextModerationStatus,
        moderationFlags: safety.flags,
        rejectionReason: safety.safe
          ? null
          : `Blocked by safety check: ${safety.flags.join(', ')}`,
      });
      return { clue: updated, safety };
    }

    if (params.action === 'REJECT') {
      if (params.actorId === clue.authorId) {
        throw new ForbiddenError(
          'Clue author cannot reject their own clue; edit instead',
          'FORBIDDEN_ROLE'
        );
      }
      const updated = await questsRepository.updateClue(clue.id, {
        moderationStatus: 'REJECTED',
        rejectionReason:
          params.reason?.trim() || 'Rejected during clue review',
      });
      return { clue: updated };
    }

    if (params.action === 'APPROVE') {
      if (params.actorId === clue.authorId) {
        throw new ForbiddenError(
          'Clue author cannot self-approve a clue',
          'FORBIDDEN_ROLE'
        );
      }
      const safety = evaluateFullClueSafety({
        authorId: clue.authorId,
        clueText: clue.clueText,
        hint: clue.hint ?? '',
        publicLandmark: clue.publicLandmark,
        photoUrl: clue.photoUrl ?? null,
      });
      if (!safety.safe) {
        await questsRepository.updateClue(clue.id, {
          moderationStatus: 'REJECTED',
          moderationFlags: safety.flags,
          rejectionReason: `Blocked by safety check: ${safety.flags.join(', ')}`,
        });
        throw new BadRequestError(
          `Clue failed safety check: ${safety.flags.join(', ')}`,
          'UNSAFE_CLUE'
        );
      }
      const updated = await questsRepository.updateClue(clue.id, {
        moderationStatus: 'APPROVED',
        moderationFlags: [],
        rejectionReason: null,
      });
      return { clue: updated };
    }

    // PUBLISH: only Treasure author can publish, and only APPROVED clues in order
    if (clue.authorId !== params.actorId || params.actorRole !== 'TREASURE') {
      throw new ForbiddenError(
        'Only the Treasure author can publish approved clues',
        'FORBIDDEN_ROLE'
      );
    }
    if (clue.moderationStatus !== 'APPROVED') {
      throw new ConflictError(
        `Only APPROVED clues can be published (current: ${clue.moderationStatus})`,
        'CLUE_NOT_APPROVED'
      );
    }

    const allClues = await questsRepository.listCluesByHunt(params.huntId);
    const priorUnpublished = allClues.some(
      (c) => c.order < clue.order && c.moderationStatus !== 'PUBLISHED'
    );
    if (priorUnpublished) {
      throw new ConflictError(
        'Previous clues must be published in order before publishing this clue',
        'CLUE_SEQUENCE_ERROR'
      );
    }

    const allPriorCompleted = allClues
      .filter((c) => c.order < clue.order)
      .every((c) => c.isCompleted);

    const updated = await questsRepository.updateClue(clue.id, {
      moderationStatus: 'PUBLISHED',
      isUnlocked: clue.order === 0 || allPriorCompleted,
    });
    return { clue: updated };
  },
};
