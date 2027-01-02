import {
  emitToGameRoom,
  emitToUser,
  evictUsersFromGameRoom,
} from '../../realtime/socket.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors.js';
import { randomUUID } from 'node:crypto';
import { matchesRepository } from '../matches/matches.repository.js';
import { safetyRepository } from '../safety/safety.repository.js';
import {
  ASYNC_GAME_IDS,
  GAME_CATALOG_IDS,
  hockeyPaddleMoveDataSchema,
  towerDropMoveDataSchema,
  duelTapMoveDataSchema,
  duelCueAckMoveDataSchema,
  duelInterruptedMoveDataSchema,
  drawStrokeBatchMoveDataSchema,
  drawGuessMoveDataSchema,
  drawSwitchRolesMoveDataSchema,
  drawReportMoveDataSchema,
  canvasSubmitTopMoveDataSchema,
  canvasSubmitBottomMoveDataSchema,
  canvasSaveDecisionMoveDataSchema,
  canvasReportMoveDataSchema,
  fourPowerSchema,
  fourDropMoveDataSchema,
  fourRemoveMoveDataSchema,
  fourBlockMoveDataSchema,
  treasureLockGridMoveDataSchema,
  treasureSearchMoveDataSchema,
  diceBidMoveDataSchema,
  type AnswerQuestionInput,
  type CompleteGameSessionInput,
  type CreateGameSessionInput,
  type CreateInvitationInput,
  type GameCatalogId,
  type HighlightConsentInput,
  type MakeMoveInput,
} from './games.schemas.js';
import {
  createInitialHockeyState,
  stepHockeyPhysics,
  validateAndNormalizePaddleMove,
  type HockeyState,
} from './hockey/hockey.engine.js';
import { startHockeyLoop, stopHockeyLoop } from './hockey/hockey.worker.js';
import {
  createInitialTowerState,
  resolveTowerDrop,
  type TowerState,
} from './tower/tower.engine.js';
import { startTowerLoop, stopTowerLoop } from './tower/tower.worker.js';
import {
  createInitialDuelState,
  generateDuelDelayMs,
  recordDuelCueAck,
  resolveDuelTap,
  resolveDuelVoid,
  type DuelState,
} from './duel/duel.engine.js';
import {
  cancelDuelTimers,
  scheduleDuelGo,
  scheduleDuelNextRound,
} from './duel/duel.worker.js';
import {
  DRAW_TURN_DURATION_MS,
  appendDrawStrokes,
  createInitialDrawState,
  prepareNextDrawTurn,
  submitDrawGuess,
  type DrawPrivateState,
  type DrawPublicState,
} from './draw/draw.engine.js';
import {
  broadcastDrawSync,
  cancelDrawTimers,
  scheduleDrawNextTurn,
  scheduleDrawTimeout,
} from './draw/draw.worker.js';
import {
  CANVAS_INACTIVITY_TTL_MS,
  createInitialCanvasState,
  discardCanvas,
  recordCanvasSaveDecision,
  reportCanvasPrivately,
  revealCanvas,
  submitCanvasBottom,
  submitCanvasTop,
  type CanvasPrivateState,
  type CanvasPublicState,
} from './canvas/canvas.engine.js';
import {
  applyFourBlockColumn,
  applyFourDrop,
  applyFourRemovePiece,
  createInitialFourState,
  type FourPower,
  type FourState,
} from './four/four.engine.js';
import {
  applyTreasureSearch,
  buildTreasurePrivateByUser,
  createInitialTreasureState,
  lockTreasureGrid,
  type TreasurePrivateState,
  type TreasurePublicState,
} from './treasure/treasure.engine.js';
import {
  applyDiceChallenge,
  applyDiceRaiseBid,
  applyDiceRoll,
  buildDicePrivateByUser,
  createInitialDiceState,
  type DicePrivateState,
  type DicePublicState,
} from './dice/dice.engine.js';
import { chatRepository } from '../chat/chat.repository.js';
import { gamesRepository } from './games.repository.js';
import { userRepository } from '../users/user.repository.js';
import { R2_CATALOG_ENTRIES } from '../../scripts/seedR2Catalog.js';

const LIVE_INVITE_TTL_MS = 120 * 1000;
const ASYNC_INVITE_TTL_MS = 15 * 60 * 1000;
const ASYNC_INACTIVITY_TTL_MS = 24 * 60 * 60 * 1000;
const LIVE_DISCONNECT_GRACE_MS = 30 * 1000;

function getGameMode(gameId: GameCatalogId): 'LIVE' | 'ASYNC' {
  return ASYNC_GAME_IDS.has(gameId) ? 'ASYNC' : 'LIVE';
}

function getSessionExpiryForMode(mode: 'LIVE' | 'ASYNC'): Date | null {
  return mode === 'ASYNC'
    ? new Date(Date.now() + ASYNC_INACTIVITY_TTL_MS)
    : null;
}

const VALID_GAME_CATALOG_IDS = new Set<string>(GAME_CATALOG_IDS);

/**
 * Verifies that `userId` is one of the two users in an active, unblocked match.
 */
export async function assertMatchParticipant(matchId: string, userId: string) {
  const match = await matchesRepository.findById(matchId);
  if (!match) {
    throw new NotFoundError('Match not found', 'MATCH_NOT_FOUND');
  }
  if (!match.users.includes(userId)) {
    throw new ForbiddenError(
      'You are not a participant in this match',
      'FORBIDDEN_MATCH_ACCESS'
    );
  }
  if (match.status === 'UNMATCHED' || match.status === 'EXPIRED') {
    throw new ForbiddenError(
      'Match is no longer active',
      'MATCH_UNAVAILABLE'
    );
  }
  const [blockedPeers, caller, peer] = await Promise.all([
    safetyRepository.getAllBlockedPeerIds(match.users[0]),
    userRepository.findById(userId),
    userRepository.findById(
      match.users[0] === userId ? match.users[1] : match.users[0]
    ),
  ]);
  if (blockedPeers.includes(match.users[1])) {
    throw new ForbiddenError(
      'Match is unavailable due to a safety block',
      'MATCH_BLOCKED'
    );
  }
  const isEligibleUser = (u: Awaited<ReturnType<typeof userRepository.findById>>) =>
    Boolean(u) &&
    !u!.deletedAt &&
    !u!.isUnderageBlocked &&
    u!.isActive !== false;
  if (!isEligibleUser(caller) || !isEligibleUser(peer)) {
    throw new ForbiddenError(
      'One or both match participants are no longer eligible',
      'USER_INELIGIBLE'
    );
  }
  const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
  return { match, peerId };
}

/**
 * Loads a game session and ensures `userId` is an eligible participant of its match.
 */
export async function assertSessionAuthorized(sessionId: string, userId: string) {
  const session = await gamesRepository.getSession(sessionId);
  if (!session) {
    throw new NotFoundError(
      'Game session not found',
      'GAME_SESSION_NOT_FOUND'
    );
  }
  const auth = await assertMatchParticipant(session.matchId, userId);
  return { session, ...auth };
}

const GAME_ROUND_LIMITS: Record<
  GameCatalogId,
  { defaultRounds: number; minRounds: number; maxRounds: number }
> = {
  G63: { defaultRounds: 5, minRounds: 5, maxRounds: 5 },
  G64: { defaultRounds: 1, minRounds: 1, maxRounds: 1 },
  G65: { defaultRounds: 5, minRounds: 5, maxRounds: 5 },
  G66: { defaultRounds: 4, minRounds: 2, maxRounds: 6 },
  G67: { defaultRounds: 1, minRounds: 1, maxRounds: 1 },
  G68: { defaultRounds: 1, minRounds: 1, maxRounds: 3 },
  G69: { defaultRounds: 1, minRounds: 1, maxRounds: 1 },
  G70: { defaultRounds: 1, minRounds: 1, maxRounds: 1 },
  G71: { defaultRounds: 5, minRounds: 3, maxRounds: 9 },
  G72: { defaultRounds: 1, minRounds: 1, maxRounds: 1 },
  G22: { defaultRounds: 1, minRounds: 1, maxRounds: 1 },
  G28: { defaultRounds: 1, minRounds: 1, maxRounds: 1 },
  G43: { defaultRounds: 1, minRounds: 1, maxRounds: 1 },
};

const RESERVED_MOVE_KEYS = new Set([
  'lastMoveBy',
  'lastMoveType',
  'seq',
  'privateByUser',
  'answerKey',
  'processedActions',
  'gameOver',
  'ended',
  'serverEnded',
  'completedByServer',
  'serverResult',
  'gameplayActionCount',
  'completedRounds',
  'hockey',
  'hockeySnapshot',
  'tower',
  'towerSnapshot',
  'height',
  'turnVersion',
  'previousBest',
  'isNewRecord',
  'blocks',
  'movingBlock',
  'lastOverhang',
  'duel',
  'duelSnapshot',
  'privateDuel',
  'scheduledGoAtMs',
  'reactionMs',
  'cueIssuedAt',
  'cueIssuedAtMs',
  'draw',
  'drawSnapshot',
  'privateDraw',
  'secretWord',
  'revealedWord',
  'canvas',
  'canvasSnapshot',
  'privateCanvas',
  'four',
  'fourSnapshot',
  'fourSelectedPowers',
  'board',
  'colors',
  'powers',
  'powerUsed',
  'blockedColumn',
  'winningCells',
  'drawReason',
  'currentTurnUserId',
  'treasure',
  'treasureSnapshot',
  'privateTreasure',
  'cupsByUser',
  'myCups',
  'searchesByUser',
  'cupsFoundByUser',
  'lockedByUser',
  'dice',
  'diceSnapshot',
  'privateDice',
  'rollsByUser',
  'myDice',
  'currentBid',
  'bidHistory',
  'revealedRollsByUser',
  'matchingCount',
  'postMatchReactions',
  'scores',
  'winnerId',
  'finalSummary',
  'lastScorerId',
  'lastGoalSeq',
  'processedGoalIds',
  'lastPhysicsAt',
]);

const ALLOWED_G63_MOVE_TYPES = new Set([
  'HOCKEY_PADDLE',
  'HOCKEY_STEP',
  'REACTION',
  'ROUND_PING',
  'MOVE',
  'PADDLE_UPDATE',
]);

const ALLOWED_G64_MOVE_TYPES = new Set([
  'TOWER_DROP',
  'REACTION',
  'ROUND_PING',
]);

const ALLOWED_G65_MOVE_TYPES = new Set([
  'DUEL_TAP',
  'DUEL_CUE_ACK',
  'DUEL_INTERRUPTED',
  'REACTION',
  'ROUND_PING',
]);

const ALLOWED_G66_MOVE_TYPES = new Set([
  'STROKE_BATCH',
  'GUESS',
  'SWITCH_ROLES',
  'DRAW_REPORT',
  'REACTION',
  'ROUND_PING',
]);

const ALLOWED_G67_MOVE_TYPES = new Set([
  'SUBMIT_TOP',
  'SUBMIT_BOTTOM',
  'REVEAL',
  'SAVE_DECISION',
  'DISCARD',
  'CANVAS_REPORT',
  'REACTION',
  'ROUND_PING',
]);

const ALLOWED_G68_MOVE_TYPES = new Set([
  'DROP_PIECE',
  'REMOVE_PIECE',
  'BLOCK_COLUMN',
  'REACTION',
  'ROUND_PING',
]);

const ALLOWED_G69_MOVE_TYPES = new Set([
  'LOCK_GRID',
  'SEARCH',
  'REACTION',
  'ROUND_PING',
]);

const ALLOWED_G70_MOVE_TYPES = new Set([
  'ROLL',
  'RAISE_BID',
  'CHALLENGE',
  'REACTION',
  'ROUND_PING',
]);

function broadcastDiceSync(session: any, userIds: string[]): void {
  const projected = projectPublicSession(session);
  const rawState = (session.stateData ?? {}) as Record<string, unknown>;
  const privateByUser = (rawState.privateByUser ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  const sent = new Set<string>();
  for (const uid of userIds) {
    if (!uid || sent.has(uid)) continue;
    sent.add(uid);
    emitToUser(uid, 'game:state_sync', {
      sessionId: session.id,
      session: projected,
      seq: projected?.seq ?? 0,
      publicState: projected?.publicState ?? {},
      privateState: privateByUser[uid] ?? {},
    });
  }
}

function broadcastTreasureSync(session: any, userIds: string[]): void {
  const projected = projectPublicSession(session);
  const rawState = (session.stateData ?? {}) as Record<string, unknown>;
  const privateByUser = (rawState.privateByUser ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  const sent = new Set<string>();
  for (const uid of userIds) {
    if (!uid || sent.has(uid)) continue;
    sent.add(uid);
    emitToUser(uid, 'game:state_sync', {
      sessionId: session.id,
      session: projected,
      seq: projected?.seq ?? 0,
      publicState: projected?.publicState ?? {},
      privateState: privateByUser[uid] ?? {},
    });
  }
}

function broadcastFourSync(session: any, userIds: string[]): void {
  const projected = projectPublicSession(session);
  const sent = new Set<string>();
  for (const uid of userIds) {
    if (!uid || sent.has(uid)) continue;
    sent.add(uid);
    emitToUser(uid, 'game:state_sync', {
      sessionId: session.id,
      session: projected,
      seq: projected?.seq ?? 0,
      publicState: projected?.publicState ?? {},
      privateState: {},
    });
  }
}

function buildCanvasPrivateByUser(
  canvas: CanvasPublicState,
  privateCanvas: CanvasPrivateState
): Record<string, Record<string, unknown>> {
  return {
    [canvas.topArtistId]: {
      myRole: 'TOP',
      myTopStrokes: privateCanvas.topStrokes ?? null,
    },
    ...(canvas.bottomArtistId !== canvas.topArtistId
      ? {
          [canvas.bottomArtistId]: {
            myRole: 'BOTTOM',
            myBottomStrokes: privateCanvas.bottomStrokes ?? null,
          },
        }
      : {}),
  };
}

function broadcastCanvasSync(session: any, userIds: string[]): void {
  const projected = projectPublicSession(session);
  const rawState = (session.stateData ?? {}) as Record<string, unknown>;
  const privateByUser = (rawState.privateByUser ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  const sent = new Set<string>();
  for (const uid of userIds) {
    if (!uid || sent.has(uid)) continue;
    sent.add(uid);
    emitToUser(uid, 'game:state_sync', {
      sessionId: session.id,
      session: projected,
      seq: projected?.seq ?? 0,
      publicState: projected?.publicState ?? {},
      privateState: privateByUser[uid] ?? {},
    });
  }
}

// Both the live board and the results page finish the same durable save.
async function publishCanvas(session: any): Promise<any> {
  const canvas = session.stateData.publicState.canvas as CanvasPublicState;
  if (canvas.artworkPublished && canvas.savedMessageId) return session;
  if (!canvas.savedMessageId) {
    const id = await saveCombinedCanvasToChatOnce(session, canvas);
    const bound = await gamesRepository.persistCanvasTransition(session.id, {
      expectedPhase: 'SAVED_TO_CHAT',
      expectedSeq: session.stateData.seq,
      nextCanvas: { ...canvas, savedMessageId: id, artworkPublished: false },
    });
    if (!bound) return gamesRepository.getSession(session.id);
    return publishCanvas(bound);
  }
  try {
    await chatRepository.publishMessageById(canvas.savedMessageId);
  } catch {
    // Keep the committed ID for a safe retry. A simultaneous report may have won.
    return gamesRepository.getSession(session.id);
  }
  const saved = await gamesRepository.persistCanvasTransition(session.id, {
    expectedPhase: 'SAVED_TO_CHAT',
    expectedSeq: session.stateData.seq,
    nextCanvas: { ...canvas, artworkPublished: true },
  });
  return saved ?? gamesRepository.getSession(session.id);
}

async function saveCombinedCanvasToChatOnce(
  session: any,
  canvas: CanvasPublicState
): Promise<string> {
  const clientMessageId = `g67-canvas-${session.id}`;
  const text = 'Pass-the-Canvas masterpiece saved!';
  const { message } = await chatRepository.createMessage({
    matchId: session.matchId,
    senderId: session.hostId,
    text,
    clientMessageId,
    hidden: true,
    canvasArtwork: {
      sessionId: session.id,
      topStrokes: canvas.revealedTopStrokes ?? [],
      bottomStrokes: canvas.revealedBottomStrokes ?? [],
    },
  });
  return message.id;
}

const ALLOWED_GENERIC_MOVE_KEYS = new Set([
  'reactionId',
  'label',
  'note',
  'timestamp',
  'clientTime',
  'x',
  'y',
]);

function sanitizeClientMoveData(
  moveData?: Record<string, unknown>
): Record<string, unknown> {
  if (!moveData) return {};
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(moveData)) {
    if (
      ALLOWED_GENERIC_MOVE_KEYS.has(key) &&
      !RESERVED_MOVE_KEYS.has(key) &&
      (typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean')
    ) {
      sanitized[key] = typeof value === 'string' ? value.slice(0, 120) : value;
    }
  }
  return sanitized;
}

async function reconcileCompletedTowerBest(session: any): Promise<any> {
  if (
    !session ||
    session.gameId !== 'G64' ||
    session.status !== 'COMPLETED' ||
    session.finalSummary?.endReason !== 'MISS' ||
    session.finalSummary?.bestSynced === true
  ) {
    return session;
  }
  const tower = session.stateData?.publicState?.tower as TowerState | undefined;
  const height = Number(session.finalSummary.height ?? tower?.height ?? 0);
  const confirmedPreviousBest = Math.max(
    0,
    Number(session.finalSummary.previousBest ?? tower?.previousBest ?? 0)
  );
  const participantIds = [tower?.hostId, tower?.guestId].filter(
    (v): v is string => typeof v === 'string' && v.length > 0
  );
  try {
    const bestOutcome = await gamesRepository.recordTowerBestIfHigher(
      session.matchId,
      height,
      session.id,
      participantIds,
      { confirmedPreviousBest }
    );
    const effectiveBest = Math.max(bestOutcome.bestHeight, confirmedPreviousBest);
    const isNewRecord = bestOutcome.isNewRecord && height > confirmedPreviousBest;
    const scores = (session.finalSummary.scores ?? {}) as Record<string, number>;
    if (Object.keys(scores).length > 0) {
      await gamesRepository.syncParticipantScores(session.id, scores);
    }
    return (
      (await gamesRepository.markTowerBestSynced(session.id, {
        bestHeight: effectiveBest,
        isNewRecord,
      })) ?? session
    );
  } catch {
    return session;
  }
}

function projectPublicSession(session: any) {
  if (!session) return null;
  const rawState = (session.stateData ?? {}) as Record<string, unknown>;
  const {
    privateByUser: _p,
    answerKey: _k,
    processedActions: _a,
    privateDuel: _d,
    privateDraw: _dr,
    privateCanvas: _cv,
    privateTreasure: _tr,
    privateDice: _dc,
    ...safeState
  } = rawState;
  return {
    id: session.id,
    gameId: session.gameId,
    matchId: session.matchId,
    hostId: session.hostId,
    invitationId: session.invitationId ?? null,
    mode: session.mode ?? 'LIVE',
    status: session.status,
    currentRound: session.currentRound,
    maxRounds: session.maxRounds,
    seq: Number(rawState.seq ?? 0),
    publicState: (rawState.publicState as Record<string, unknown>) ?? safeState,
    disconnectedUserId: session.disconnectedUserId ?? null,
    graceEndsAt: session.graceEndsAt ?? null,
    winnerId: session.winnerId ?? null,
    finalSummary: session.finalSummary ?? null,
    rematchSessionId: session.rematchSessionId ?? null,
    rematchVotes: session.rematchVotes ?? {},
    sharedHighlight: session.sharedHighlight ?? null,
    highlightConsentByUser: session.highlightConsentByUser ?? {},
    ...(session.gameId === 'G68'
      ? {
          fourSelectedPowers: (rawState.fourSelectedPowers as Record<string, string>) ?? {},
        }
      : {}),
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    expiresAt: session.expiresAt,
  };
}

async function reconcileTwoPlayerSession(params: {
  sessionId: string;
  hostId: string;
  userIds: readonly string[];
  invitationId?: string;
  rematchFromSessionId?: string;
}): Promise<void> {
  const existing = await gamesRepository.getSessionParticipants(params.sessionId);
  const existingUserIds = new Set(existing.map((p) => p.userId));
  await Promise.all([
    ...Array.from(new Set(params.userIds))
      .filter((uid) => Boolean(uid) && !existingUserIds.has(uid))
      .map((uid) =>
        gamesRepository.addParticipant({
          sessionId: params.sessionId,
          userId: uid,
          role: uid === params.hostId ? 'HOST' : 'PLAYER',
          status: 'JOINED',
        })
      ),
    params.invitationId
      ? gamesRepository.setInvitationSessionId(params.invitationId, params.sessionId)
      : Promise.resolve(),
    params.rematchFromSessionId
      ? gamesRepository.setRematchSessionIdIfUnset(
          params.rematchFromSessionId,
          params.sessionId
        )
      : Promise.resolve(),
  ]);
}

function emitSessionStateSync(session: any, userIds: readonly string[]): void {
  if (!session) return;
  const publicSession = projectPublicSession(session);
  const rawState = (session.stateData ?? {}) as Record<string, any>;
  const publicState = (rawState.publicState ?? {}) as Record<string, unknown>;
  const privateByUser = (rawState.privateByUser ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  for (const uid of new Set(userIds.filter(Boolean))) {
    emitToUser(uid, 'game:state_sync', {
      session: publicSession,
      publicState,
      privateState: privateByUser[uid] ?? {},
    });
  }
}

export const gamesService = {
  async listCatalog(): Promise<{ games: any[] }> {
    const dbGames = await gamesRepository.listCatalogGames();
    if (dbGames.length > 0) {
      return { games: dbGames };
    }
    return {
      games: R2_CATALOG_ENTRIES.map((g) => ({
        ...g,
        id: g.gameId,
      })),
    };
  },

  async getCatalogGame(gameId: string): Promise<{ game: any }> {
    if (!VALID_GAME_CATALOG_IDS.has(gameId)) {
      throw new NotFoundError('Game not found in catalog', 'INVALID_GAME_ID');
    }
    const dbGame = await gamesRepository.getCatalogGameById(gameId);
    if (dbGame) {
      return { game: dbGame };
    }
    const fallback = R2_CATALOG_ENTRIES.find((g) => g.gameId === gameId);
    if (!fallback) {
      throw new NotFoundError('Game not found in catalog', 'INVALID_GAME_ID');
    }
    return { game: { ...fallback, id: fallback.gameId } };
  },

  async getActiveRecovery(userId: string): Promise<{
    sessions: any[];
    invitations: any[];
  }> {
    const { sessions, invitations } =
      await gamesRepository.listActiveForUser(userId);
    return {
      sessions: sessions.map((s) => projectPublicSession(s)),
      invitations,
    };
  },

  async createInvitation(
    userId: string,
    input: CreateInvitationInput
  ): Promise<{ invitation: any; created: boolean }> {
    if (!VALID_GAME_CATALOG_IDS.has(input.gameId)) {
      throw new BadRequestError(
        `Unsupported game or experience catalog ID: ${String(input.gameId)}`,
        'INVALID_GAME_ID'
      );
    }
    const matchAuth = await assertMatchParticipant(input.matchId, userId);
    const mode = getGameMode(input.gameId);
    const ttlMs = mode === 'ASYNC' ? ASYNC_INVITE_TTL_MS : LIVE_INVITE_TTL_MS;
    const expiresAt = new Date(Date.now() + ttlMs);

    const { invitation, created } =
      await gamesRepository.createOrGetPendingInvitation({
        gameId: input.gameId,
        matchId: matchAuth.match.id,
        inviterId: userId,
        inviteeId: matchAuth.peerId,
        mode,
        expiresAt,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      });

    if (created) {
      emitToUser(matchAuth.peerId, 'game:invite', { invitation });
      emitToUser(userId, 'game:invite', { invitation });
    }

    return { invitation, created };
  },

  async getInvitation(
    invitationId: string,
    userId: string
  ): Promise<{ invitation: any }> {
    const invitation = await gamesRepository.getInvitation(invitationId);
    if (!invitation) {
      throw new NotFoundError('Game invitation not found', 'NOT_FOUND');
    }
    await assertMatchParticipant(invitation.matchId, userId);
    return { invitation };
  },

  async respondInvitation(
    invitationId: string,
    userId: string,
    action: 'ACCEPT' | 'DECLINE' | 'CANCEL'
  ): Promise<{ invitation: any; session?: any }> {
    const existing = await gamesRepository.getInvitation(invitationId);
    if (!existing) {
      throw new NotFoundError('Game invitation not found', 'NOT_FOUND');
    }
    const matchAuth = await assertMatchParticipant(existing.matchId, userId);

    if (action === 'CANCEL') {
      if (existing.inviterId !== userId) {
        throw new ForbiddenError(
          'Only the inviter can cancel this invitation',
          'FORBIDDEN'
        );
      }
    } else if (existing.inviteeId !== userId) {
      throw new ForbiddenError(
        'Only the invitee can accept or decline this invitation',
        'FORBIDDEN'
      );
    }

    const targetStatus =
      action === 'ACCEPT'
        ? 'ACCEPTED'
        : action === 'DECLINE'
          ? 'DECLINED'
          : 'CANCELLED';

    const { invitation: updatedInv, transitioned } =
      await gamesRepository.respondInvitationAtomically(
        invitationId,
        targetStatus
      );

    let session: any | undefined;
    if (targetStatus === 'ACCEPTED') {
      const gameId = updatedInv.gameId as GameCatalogId;
      const roundRules = GAME_ROUND_LIMITS[gameId];
      const mode = getGameMode(gameId);
      const { session: initialSession } =
        await gamesRepository.createOrGetInitialSessionForInvitation({
          gameId,
          matchId: updatedInv.matchId,
          hostId: updatedInv.inviterId,
          invitationId: updatedInv.id,
          mode,
          currentRound: 1,
          maxRounds: roundRules.defaultRounds,
          stateData: {
            seq: 0,
            publicState: {},
            privateByUser: {},
            processedActions: {},
          },
          expiresAt: getSessionExpiryForMode(mode),
        });

      await reconcileTwoPlayerSession({
        sessionId: initialSession.id,
        hostId: updatedInv.inviterId,
        userIds: [updatedInv.inviterId, updatedInv.inviteeId],
        invitationId: updatedInv.id,
      });
      updatedInv.sessionId = initialSession.id;
      session = projectPublicSession(initialSession);
    }

    if (transitioned) {
      const payload = { invitation: updatedInv, ...(session ? { session } : {}) };
      emitToUser(updatedInv.inviterId, 'game:invite_updated', payload);
      emitToUser(updatedInv.inviteeId, 'game:invite_updated', payload);
      if (
        matchAuth.peerId !== updatedInv.inviterId &&
        matchAuth.peerId !== updatedInv.inviteeId
      ) {
        emitToUser(matchAuth.peerId, 'game:invite_updated', payload);
      }
    }

    return {
      invitation: updatedInv,
      ...(session ? { session } : {}),
    };
  },

  async createGameSession(
    fromUserId: string,
    input: CreateGameSessionInput
  ): Promise<any> {
    if (!VALID_GAME_CATALOG_IDS.has(input.gameId)) {
      throw new BadRequestError(
        `Unsupported game or experience catalog ID: ${String(input.gameId)}`,
        'INVALID_GAME_ID'
      );
    }

    const [user, matchAuth] = await Promise.all([
      userRepository.findById(fromUserId),
      assertMatchParticipant(input.matchId, fromUserId),
    ]);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    if (!input.invitationId) {
      throw new ForbiddenError(
        'An accepted game invitation is required before starting a session',
        'INVITATION_REQUIRED'
      );
    }
    const invitation = await gamesRepository.getInvitation(input.invitationId);
    if (
      !invitation ||
      invitation.status !== 'ACCEPTED' ||
      invitation.matchId !== matchAuth.match.id ||
      invitation.gameId !== input.gameId
    ) {
      throw new ForbiddenError(
        'Valid accepted game invitation is required',
        'INVITATION_REQUIRED'
      );
    }
    const existingForInvite =
      await gamesRepository.getSessionByInvitationId(invitation.id);
    if (existingForInvite) {
      return { session: projectPublicSession(existingForInvite) };
    }

    const gameId: GameCatalogId = input.gameId;
    const roundRules = GAME_ROUND_LIMITS[gameId];
    const maxRounds = input.maxRounds ?? roundRules.defaultRounds;
    if (
      maxRounds < roundRules.minRounds ||
      maxRounds > roundRules.maxRounds ||
      (gameId === 'G66' && maxRounds % 2 !== 0)
    ) {
      throw new BadRequestError(
        `Invalid maxRounds (${maxRounds}) for ${gameId}; allowed ${gameId === 'G66' ? 'even counts 2, 4, 6' : `${roundRules.minRounds}..${roundRules.maxRounds}`}`,
        'INVALID_ROUND_CONFIG'
      );
    }

    const mode = getGameMode(gameId);
    const session = await gamesRepository.createSession({
      gameId,
      matchId: matchAuth.match.id,
      hostId: fromUserId,
      invitationId: invitation.id,
      mode,
      status: 'WAITING',
      currentRound: 1,
      maxRounds,
      stateData: { seq: 0, publicState: {}, privateByUser: {}, processedActions: {} },
      expiresAt: getSessionExpiryForMode(mode),
    });

    await gamesRepository.addParticipant({
      sessionId: session.id,
      userId: fromUserId,
      role: 'HOST',
      status: 'JOINED',
    });

    const publicSession = projectPublicSession(session);

    emitToUser(fromUserId, 'game_session_created', {
      sessionId: session.id,
      gameId: session.gameId,
      matchId: session.matchId,
      hostId: session.hostId,
      status: session.status,
    });

    return { session: publicSession };
  },

  async joinGameSession(sessionId: string, userId: string): Promise<any> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);

    if (
      session.status === 'COMPLETED' ||
      session.status === 'ABANDONED' ||
      (session.expiresAt && new Date(session.expiresAt) <= new Date())
    ) {
      throw new ConflictError(
        'Game session is not accepting participants',
        'GAME_SESSION_NOT_JOINABLE'
      );
    }

    // Check participant limit (max 2 authorized players) before inserting a new record
    const existing = await gamesRepository.getParticipantByUserId(
      sessionId,
      userId
    );
    if (!existing) {
      const currentParticipants =
        await gamesRepository.findActiveParticipantsBySession(sessionId);
      if (currentParticipants.length >= 2) {
        throw new BadRequestError(
          'Game session already has the maximum of 2 players',
          'SESSION_FULL'
        );
      }
    }

    const role = session.hostId === userId ? 'HOST' : 'PLAYER';
    const initialStatus = session.status === 'ACTIVE' ? 'PLAYING' : 'JOINED';
    let { participant, created } = await gamesRepository.addParticipant({
      sessionId,
      userId,
      role,
      status: initialStatus,
    });

    let latestSession = session;
    if (session.status === 'PAUSED') {
      const resumeRes = await gamesRepository.resumePausedSession(
        sessionId,
        userId
      );
      if (resumeRes.expired) {
        const endPayload = {
          sessionId,
          reason: 'DISCONNECT_TIMEOUT',
          finalSummary: {
            reason: 'DISCONNECT_TIMEOUT',
            endedAt: new Date().toISOString(),
          },
        };
        emitToGameRoom(sessionId, 'game:ended', endPayload);
        emitToUser(userId, 'game:ended', endPayload);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'game:ended', endPayload);
        }
        throw new ConflictError(
          'Reconnect grace period expired; session abandoned',
          'GAME_SESSION_NOT_JOINABLE'
        );
      }
      if (!resumeRes.wrongPlayer && resumeRes.session?.status === 'ACTIVE') {
        latestSession = resumeRes.session;
        await gamesRepository.activateParticipantsForSession(sessionId);
        if (latestSession.gameId === 'G63') {
          startHockeyLoop(sessionId);
        } else if (latestSession.gameId === 'G64') {
          startTowerLoop(sessionId);
        } else if (latestSession.gameId === 'G65') {
          const d = latestSession.stateData?.publicState?.duel as DuelState | undefined;
          const sched = Number(latestSession.stateData?.privateDuel?.scheduledGoAtMs ?? Date.now() + generateDuelDelayMs());
          if (d?.phase === 'WAITING_GO') {
            scheduleDuelGo(sessionId, d.roundId, sched);
          }
        } else if (latestSession.gameId === 'G66') {
          const dr = latestSession.stateData?.publicState?.draw as DrawPublicState | undefined;
          if (dr?.phase === 'DRAWING' && dr.turnEndsAtMs) {
            scheduleDrawTimeout(sessionId, dr.turnId, dr.turnEndsAtMs);
          }
        }
        participant =
          (await gamesRepository.getParticipantByUserId(sessionId, userId)) ??
          participant;
        emitSessionStateSync(latestSession, [userId, peerId]);
      } else {
        latestSession = resumeRes.session ?? session;
      }
    } else if (latestSession.status === 'ACTIVE' && participant.status !== 'PLAYING') {
      await gamesRepository.activateParticipantsForSession(sessionId);
      participant =
        (await gamesRepository.getParticipantByUserId(sessionId, userId)) ??
        participant;
    }

    if (created) {
      emitToUser(userId, 'game_joined', {
        sessionId,
        participantId: participant.id,
        role: participant.role,
      });

      if (peerId && peerId !== userId) {
        emitToUser(peerId, 'user_joined_game', {
          sessionId,
          userId,
          participantId: participant.id,
        });
      }
    }

    return {
      session: projectPublicSession(latestSession),
      participant,
    };
  },

  async setReady(
    sessionId: string,
    userId: string,
    ready: boolean,
    selectedPower?: string
  ): Promise<{ session: any; participant: any; participants: any[] }> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);
    if (
      session.status === 'COMPLETED' ||
      session.status === 'ABANDONED' ||
      (session.expiresAt && new Date(session.expiresAt) <= new Date())
    ) {
      throw new ConflictError(
        'Game session is no longer active',
        'GAME_SESSION_NOT_JOINABLE'
      );
    }

    const participant = await gamesRepository.getParticipantByUserId(
      sessionId,
      userId
    );
    if (!participant || participant.status === 'LEFT') {
      throw new ForbiddenError(
        'Only joined participants can confirm readiness',
        'NOT_SESSION_PARTICIPANT'
      );
    }

    if (session.status === 'ACTIVE' || session.status === 'PAUSED') {
      let recoveredSession = session;
      let participants = await gamesRepository.getSessionParticipants(sessionId);
      let currentParticipant = participant;
      // Idempotently repair ONLY READY/JOINED participants in ACTIVE sessions (never flip DISCONNECTED/LEFT or PAUSED!)
      const needsParticipantActivation =
        session.status === 'ACTIVE' &&
        participants.some(
          (p) => p.status === 'READY' || p.status === 'JOINED'
        );
      if (needsParticipantActivation) {
        await gamesRepository.activateParticipantsForSession(sessionId);
        participants = await gamesRepository.getSessionParticipants(sessionId);
        currentParticipant =
          participants.find((p) => p.userId === userId) ?? currentParticipant;
      }
      // Recover G68 board initialization if a transient DB failure happened during activation
      if (
        session.gameId === 'G68' &&
        !session.stateData?.publicState?.four
      ) {
        const guestId =
          participants.find((p) => p.userId !== session.hostId)?.userId ??
          peerId ??
          '';
        const selectedPowers = (session.stateData?.fourSelectedPowers ?? {}) as Record<
          string,
          FourPower
        >;
        if (guestId && selectedPowers[session.hostId] && selectedPowers[guestId]) {
          const fourState = createInitialFourState(
            session.hostId,
            guestId,
            selectedPowers
          );
          recoveredSession =
            (await gamesRepository.initializeFourState(
              sessionId,
              fourState as unknown as Record<string, unknown>
            )) ?? session;
          broadcastFourSync(recoveredSession, [session.hostId, guestId]);
        }
      }
      return {
        session: projectPublicSession(recoveredSession),
        participant: currentParticipant,
        participants,
      };
    }

    if (session.gameId === 'G68' && ready) {
      const existingPowers = (session.stateData?.fourSelectedPowers ?? {}) as Record<
        string,
        FourPower
      >;
      if (selectedPower) {
        const parsedPower = fourPowerSchema.safeParse(selectedPower);
        if (!parsedPower.success) {
          throw new BadRequestError(
            'Invalid power; choose REMOVE_PIECE or BLOCK_COLUMN',
            'INVALID_POWER'
          );
        }
        await gamesRepository.saveFourSelectedPower(
          sessionId,
          userId,
          parsedPower.data
        );
        existingPowers[userId] = parsedPower.data;
      } else if (!existingPowers[userId]) {
        throw new BadRequestError(
          'Select Remove Piece or Block Column before marking Ready',
          'POWER_REQUIRED'
        );
      }
    }

    const nextStatus = ready ? 'READY' : 'JOINED';
    let updatedParticipant =
      (await gamesRepository.updateParticipantStatus(participant.id, nextStatus)) ??
      participant;

    let participants = await gamesRepository.getSessionParticipants(sessionId);
    let latestSession = session;
    const activePlayers = participants.filter((p) => p.status !== 'LEFT');
    const allReady =
      activePlayers.length >= 2 &&
      activePlayers.every((p) => p.status === 'READY' || p.status === 'PLAYING');

    if (allReady && session.status === 'WAITING') {
      latestSession =
        (await gamesRepository.activateSessionIfWaiting(sessionId)) ?? session;
      await gamesRepository.activateParticipantsForSession(sessionId);
      participants = await gamesRepository.getSessionParticipants(sessionId);
      updatedParticipant =
        participants.find((p) => p.userId === userId) ?? updatedParticipant;

      if (latestSession.gameId === 'G63') {
        const guestId =
          participants.find((p) => p.userId !== latestSession.hostId)?.userId ??
          peerId ??
          '';
        const hockeyState = createInitialHockeyState(
          latestSession.hostId,
          guestId,
          { countdownMs: 1500 }
        );
        latestSession =
          (await gamesRepository.initializeHockeyState(
            sessionId,
            hockeyState as unknown as Record<string, unknown>
          )) ?? latestSession;
        startHockeyLoop(sessionId);
        const startPayload = {
          sessionId,
          gameId: 'G63',
          countdownEndsAt: hockeyState.countdownEndsAt,
        };
        emitToUser(userId, 'game:started', startPayload);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'game:started', startPayload);
        }
      } else if (latestSession.gameId === 'G64') {
        const guestId =
          participants.find((p) => p.userId !== latestSession.hostId)?.userId ??
          peerId ??
          '';
        const bestRecord = await gamesRepository.getTowerBest(
          latestSession.matchId
        );
        const towerState = createInitialTowerState(
          latestSession.hostId,
          guestId,
          { previousBest: bestRecord.bestHeight }
        );
        latestSession =
          (await gamesRepository.initializeTowerState(
            sessionId,
            towerState as unknown as Record<string, unknown>
          )) ?? latestSession;
        startTowerLoop(sessionId);
        const startPayload = {
          sessionId,
          gameId: 'G64',
          startingPlayerId: towerState.startingPlayerId,
          previousBest: bestRecord.bestHeight,
        };
        emitToUser(userId, 'game:started', startPayload);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'game:started', startPayload);
        }
      } else if (latestSession.gameId === 'G65') {
        const guestId =
          participants.find((p) => p.userId !== latestSession.hostId)?.userId ??
          peerId ??
          '';
        const { state: duelState, scheduledGoAtMs } = createInitialDuelState(
          latestSession.hostId,
          guestId
        );
        latestSession =
          (await gamesRepository.initializeDuelState(
            sessionId,
            duelState as unknown as Record<string, unknown>,
            { scheduledGoAtMs }
          )) ?? latestSession;
        // Always keep the authoritative persisted roundId, but start a FRESH random delay
        // only NOW that both players have confirmed readiness (fixes early rematch GO)
        const persistedDuel = (latestSession.stateData?.publicState?.duel ??
          duelState) as DuelState;
        const freshScheduledAt = Date.now() + generateDuelDelayMs();
        await gamesRepository.setDuelScheduledGoAt(
          sessionId,
          persistedDuel.roundId,
          freshScheduledAt
        );
        if (latestSession.stateData) {
          latestSession.stateData.privateDuel = {
            scheduledGoAtMs: freshScheduledAt,
          };
        }
        scheduleDuelGo(sessionId, persistedDuel.roundId, freshScheduledAt);
        const startPayload = {
          sessionId,
          gameId: 'G65',
          roundNumber: persistedDuel.roundNumber,
          roundId: persistedDuel.roundId,
        };
        emitToUser(userId, 'game:started', startPayload);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'game:started', startPayload);
        }
      } else if (latestSession.gameId === 'G66') {
        const guestId =
          participants.find((p) => p.userId !== latestSession.hostId)?.userId ??
          peerId ??
          '';
        const { state: drawState, privateDraw } = createInitialDrawState(
          latestSession.hostId,
          guestId,
          { maxTurns: latestSession.maxRounds }
        );
        const privateByUser: Record<string, Record<string, unknown>> = {
          [drawState.artistId]: { secretWord: privateDraw.secretWord },
          ...(drawState.guesserId !== drawState.artistId
            ? { [drawState.guesserId]: {} }
            : {}),
        };
        latestSession =
          (await gamesRepository.initializeDrawState(
            sessionId,
            drawState as unknown as Record<string, unknown>,
            privateDraw as unknown as Record<string, unknown>,
            privateByUser
          )) ?? latestSession;
        const persistedDraw = (latestSession.stateData?.publicState?.draw ??
          drawState) as DrawPublicState;
        // Always start a FRESH 20-second deadline only NOW that both players are ready (fixes premature rematch timer)
        const freshEndsAtMs = Date.now() + DRAW_TURN_DURATION_MS;
        await gamesRepository.setDrawTurnDeadline(
          sessionId,
          persistedDraw.turnId,
          freshEndsAtMs
        );
        if (latestSession.stateData?.publicState?.draw) {
          latestSession.stateData.publicState.draw.turnEndsAtMs = freshEndsAtMs;
          latestSession.stateData.publicState.draw.turnEndsAt = new Date(
            freshEndsAtMs
          ).toISOString();
        }
        scheduleDrawTimeout(sessionId, persistedDraw.turnId, freshEndsAtMs);
        const startPayload = {
          sessionId,
          gameId: 'G66',
          turnNumber: persistedDraw.turnNumber,
          turnId: persistedDraw.turnId,
          artistId: persistedDraw.artistId,
          guesserId: persistedDraw.guesserId,
        };
        emitToUser(userId, 'game:started', startPayload);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'game:started', startPayload);
        }
      } else if (latestSession.gameId === 'G67') {
        const guestId =
          participants.find((p) => p.userId !== latestSession.hostId)?.userId ??
          peerId ??
          '';
        const { state: canvasState, privateCanvas } = createInitialCanvasState(
          latestSession.hostId,
          guestId
        );
        const privateByUser = buildCanvasPrivateByUser(canvasState, privateCanvas);
        latestSession =
          (await gamesRepository.initializeCanvasState(
            sessionId,
            canvasState as unknown as Record<string, unknown>,
            privateCanvas as unknown as Record<string, unknown>,
            privateByUser
          )) ?? latestSession;
        const persistedCanvas = (latestSession.stateData?.publicState?.canvas ??
          canvasState) as CanvasPublicState;
        const startPayload = {
          sessionId,
          gameId: 'G67',
          topArtistId: persistedCanvas.topArtistId,
          bottomArtistId: persistedCanvas.bottomArtistId,
        };
        emitToUser(userId, 'game:started', startPayload);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'game:started', startPayload);
        }
      } else if (latestSession.gameId === 'G68') {
        const guestId =
          participants.find((p) => p.userId !== latestSession.hostId)?.userId ??
          peerId ??
          '';
        const selectedPowers = (latestSession.stateData?.fourSelectedPowers ??
          session.stateData?.fourSelectedPowers ??
          {}) as Record<string, FourPower>;
        const fourState = createInitialFourState(
          latestSession.hostId,
          guestId,
          selectedPowers
        );
        latestSession =
          (await gamesRepository.initializeFourState(
            sessionId,
            fourState as unknown as Record<string, unknown>
          )) ?? latestSession;
        const startPayload = {
          sessionId,
          gameId: 'G68',
          currentTurnUserId: fourState.currentTurnUserId,
        };
        emitToUser(userId, 'game:started', startPayload);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'game:started', startPayload);
        }
      } else if (latestSession.gameId === 'G69') {
        const guestId =
          participants.find((p) => p.userId !== latestSession.hostId)?.userId ??
          peerId ??
          '';
        const { state: treasureState, privateTreasure } = createInitialTreasureState(
          latestSession.hostId,
          guestId
        );
        const privateByUser = buildTreasurePrivateByUser(
          privateTreasure,
          treasureState.hostId,
          treasureState.guestId
        );
        latestSession =
          (await gamesRepository.initializeTreasureState(
            sessionId,
            treasureState as unknown as Record<string, unknown>,
            privateTreasure as unknown as Record<string, unknown>,
            privateByUser
          )) ?? latestSession;
        const startPayload = {
          sessionId,
          gameId: 'G69',
          phase: 'HIDING',
        };
        emitToUser(userId, 'game:started', startPayload);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'game:started', startPayload);
        }
      } else if (latestSession.gameId === 'G70') {
        const guestId =
          participants.find((p) => p.userId !== latestSession.hostId)?.userId ??
          peerId ??
          '';
        const { state: diceState, privateDice } = createInitialDiceState(
          latestSession.hostId,
          guestId,
          { autoRoll: false }
        );
        const privateByUser = buildDicePrivateByUser(
          privateDice,
          diceState.hostId,
          diceState.guestId
        );
        latestSession =
          (await gamesRepository.initializeDiceState(
            sessionId,
            diceState as unknown as Record<string, unknown>,
            privateDice as unknown as Record<string, unknown>,
            privateByUser
          )) ?? latestSession;
        const startPayload = {
          sessionId,
          gameId: 'G70',
          currentTurnUserId: diceState.currentTurnUserId,
        };
        emitToUser(userId, 'game:started', startPayload);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'game:started', startPayload);
        }
      }
    }

    const publicSession = projectPublicSession(latestSession);
    const rawState = (latestSession.stateData ?? {}) as Record<string, any>;
    const publicState = (rawState.publicState ?? {}) as Record<string, unknown>;
    const privateByUser = (rawState.privateByUser ?? {}) as Record<
      string,
      Record<string, unknown>
    >;

    emitToUser(userId, 'game:state_sync', {
      session: publicSession,
      publicState,
      privateState: privateByUser[userId] ?? {},
      participants,
    });
    if (peerId && peerId !== userId) {
      emitToUser(peerId, 'game:state_sync', {
        session: publicSession,
        publicState,
        privateState: privateByUser[peerId] ?? {},
        participants,
      });
    }

    return {
      session: publicSession,
      participant: updatedParticipant,
      participants,
    };
  },

  async leaveGameSession(sessionId: string, userId: string): Promise<any> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);

    const participant = await gamesRepository.getParticipantByUserId(
      sessionId,
      userId
    );
    if (!participant) {
      throw new ForbiddenError(
        'Only session participants can leave a session',
        'NOT_SESSION_PARTICIPANT'
      );
    }
    const alreadyLeft = participant.status === 'LEFT';
    if (!alreadyLeft) {
      await gamesRepository.updateParticipantStatus(participant.id, 'LEFT');
    }

    const nonTerminalStatuses = ['WAITING', 'ACTIVE', 'PAUSED'];
    const terminalTreasurePhases = new Set(['ABANDONED', 'EXPIRED', 'FINISHED']);
    const publicTreasurePhase = session.stateData?.publicState?.treasure?.phase as
      | string
      | undefined;
    const snapTreasurePhase = session.treasureSnapshot?.phase as string | undefined;
    const needsG69Cleanup =
      session.gameId === 'G69' &&
      session.status === 'ABANDONED' &&
      ((publicTreasurePhase && !terminalTreasurePhases.has(publicTreasurePhase)) ||
        (snapTreasurePhase && !terminalTreasurePhases.has(snapTreasurePhase)));
    const terminalDicePhases = new Set(['ABANDONED', 'EXPIRED', 'CUPS_REVEALED']);
    const publicDicePhase = session.stateData?.publicState?.dice?.phase as
      | string
      | undefined;
    const snapDicePhase = session.diceSnapshot?.phase as string | undefined;
    const needsG70Cleanup =
      session.gameId === 'G70' &&
      session.status === 'ABANDONED' &&
      ((publicDicePhase && !terminalDicePhases.has(publicDicePhase)) ||
        (snapDicePhase && !terminalDicePhases.has(snapDicePhase)));
    const needsSessionTransition =
      nonTerminalStatuses.includes(session.status) ||
      needsG69Cleanup ||
      needsG70Cleanup;
    const transitionedSession = needsSessionTransition
      ? await gamesRepository.transitionSessionStatus(
          sessionId,
          nonTerminalStatuses,
          'ABANDONED'
        )
      : null;

    if (session.gameId === 'G63') {
      stopHockeyLoop(sessionId);
    } else if (session.gameId === 'G64') {
      stopTowerLoop(sessionId);
    } else if (session.gameId === 'G65') {
      cancelDuelTimers(sessionId);
    } else if (session.gameId === 'G66') {
      cancelDrawTimers(sessionId);
    }

    const finalSession =
      transitionedSession ??
      (await gamesRepository.getSession(sessionId)) ??
      session;

    if (!alreadyLeft || transitionedSession) {
      if (peerId && peerId !== userId) {
        emitToUser(peerId, 'user_left_game', {
          sessionId,
          userId,
        });
      }
      emitToUser(userId, 'game_left', {
        sessionId,
      });
      const endPayload = {
        sessionId,
        reason: 'PLAYER_LEFT',
        leftBy: userId,
        finalSummary: {
          reason: 'PLAYER_LEFT',
          endedAt: new Date().toISOString(),
        },
      };
      emitToGameRoom(sessionId, 'game:ended', endPayload);
      emitToUser(userId, 'game:ended', endPayload);
      if (peerId && peerId !== userId) {
        emitToUser(peerId, 'game:ended', endPayload);
      }
    }

    return { session: projectPublicSession(finalSession) };
  },

  async pauseGameSession(
    sessionId: string,
    userId: string
  ): Promise<{ session: any }> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);
    if (session.status === 'PAUSED') {
      return { session: projectPublicSession(session) };
    }
    if (session.status !== 'ACTIVE') {
      throw new ConflictError(
        `Only an active session can be paused (current: ${session.status})`,
        'GAME_NOT_ACTIVE'
      );
    }
    const participant = await gamesRepository.getParticipantByUserId(
      sessionId,
      userId
    );
    if (!participant || participant.status === 'LEFT') {
      throw new ForbiddenError(
        'Only active participants can pause a session',
        'NOT_SESSION_PARTICIPANT'
      );
    }
    let paused =
      (await gamesRepository.pauseSessionManually(sessionId, userId)) ??
      session;
    if (paused.gameId === 'G63') {
      stopHockeyLoop(sessionId);
      paused =
        (await gamesRepository.setHockeyPhaseIfPresent(sessionId, 'PAUSED')) ??
        paused;
    } else if (paused.gameId === 'G64') {
      stopTowerLoop(sessionId);
      paused =
        (await gamesRepository.setTowerPhaseIfPresent(sessionId, 'PAUSED')) ??
        paused;
    } else if (paused.gameId === 'G65') {
      cancelDuelTimers(sessionId);
      paused =
        (await gamesRepository.setDuelPhaseIfPresent(sessionId, 'PAUSED')) ??
        paused;
    } else if (paused.gameId === 'G66') {
      cancelDrawTimers(sessionId);
      paused =
        (await gamesRepository.setDrawPhaseIfPresent(sessionId, 'PAUSED')) ??
        paused;
    }
    emitToGameRoom(sessionId, 'game:paused', {
      sessionId,
      pausedBy: userId,
      manual: true,
    });
    emitSessionStateSync(paused, [userId, peerId]);
    return { session: projectPublicSession(paused) };
  },

  async resumeGameSession(
    sessionId: string,
    userId: string
  ): Promise<{ session: any }> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);
    if (session.status === 'ACTIVE') {
      // A previous resume may have committed the session before the participant write failed.
      if (session.gameId === 'G68') {
        await gamesRepository.restoreFourParticipant(sessionId, userId);
        emitSessionStateSync(session, [userId, peerId]);
      }
      return { session: projectPublicSession(session) };
    }
    if (session.status !== 'PAUSED') {
      throw new ConflictError(
        `Session cannot be resumed from ${session.status}`,
        'GAME_SESSION_NOT_JOINABLE'
      );
    }
    const resumeRes = await gamesRepository.resumePausedSession(sessionId, userId);
    if (resumeRes.expired) {
      const endPayload = {
        sessionId,
        reason: 'DISCONNECT_TIMEOUT',
        finalSummary: {
          reason: 'DISCONNECT_TIMEOUT',
          endedAt: new Date().toISOString(),
        },
      };
      emitToGameRoom(sessionId, 'game:ended', endPayload);
      emitToUser(userId, 'game:ended', endPayload);
      if (peerId && peerId !== userId) {
        emitToUser(peerId, 'game:ended', endPayload);
      }
      throw new ConflictError(
        'Reconnect grace period expired; session abandoned',
        'GAME_SESSION_NOT_JOINABLE'
      );
    }
    if (resumeRes.wrongPlayer) {
      throw new ConflictError(
        'Waiting for the disconnected player to reconnect',
        'WAITING_FOR_PEER_RECONNECT'
      );
    }
    if (!resumeRes.session || resumeRes.session.status !== 'ACTIVE') {
      throw new ConflictError(
        'Unable to resume game session',
        'GAME_SESSION_NOT_JOINABLE'
      );
    }
    if (resumeRes.session.gameId === 'G68') {
      await gamesRepository.restoreFourParticipant(sessionId, userId);
    }
    await gamesRepository.activateParticipantsForSession(sessionId);
    let resumedSession = resumeRes.session;
    if (resumedSession.gameId === 'G63') {
      startHockeyLoop(sessionId);
    } else if (resumedSession.gameId === 'G64') {
      startTowerLoop(sessionId);
    } else if (resumedSession.gameId === 'G65') {
      const d = resumedSession.stateData?.publicState?.duel as DuelState | undefined;
      const sched = Number(resumedSession.stateData?.privateDuel?.scheduledGoAtMs ?? Date.now() + generateDuelDelayMs());
      if (d?.phase === 'WAITING_GO') {
        scheduleDuelGo(sessionId, d.roundId, sched);
      }
    } else if (resumedSession.gameId === 'G66') {
      const dr = resumedSession.stateData?.publicState?.draw as DrawPublicState | undefined;
      if (dr?.phase === 'DRAWING' && dr.turnEndsAtMs) {
        scheduleDrawTimeout(sessionId, dr.turnId, dr.turnEndsAtMs);
      }
    }
    emitSessionStateSync(resumedSession, [userId, peerId]);
    return { session: projectPublicSession(resumedSession) };
  },

  async getSessionStatus(sessionId: string, userId: string): Promise<any> {
    let { session } = await assertSessionAuthorized(sessionId, userId);
    session = await reconcileCompletedTowerBest(session);
    const rawState = (session.stateData ?? {}) as Record<string, any>;
    const publicState = (rawState.publicState ?? {}) as Record<string, unknown>;
    const privateByUser = (rawState.privateByUser ?? {}) as Record<
      string,
      Record<string, unknown>
    >;
    return {
      session: projectPublicSession(session),
      publicState,
      privateState: privateByUser[userId] ?? {},
    };
  },

  async makeMove(
    sessionId: string,
    userId: string,
    input: MakeMoveInput
  ): Promise<any> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);

    const moveType = input.moveType ?? 'MOVE';
    const isPendingCanvasSaveRecovery =
      session.gameId === 'G67' &&
      (moveType === 'SAVE_DECISION' || moveType === 'CANVAS_REPORT') &&
      (session.stateData?.publicState?.canvas?.phase === 'SAVE_PENDING' ||
        (session.status === 'COMPLETED' &&
          session.stateData?.publicState?.canvas?.phase === 'SAVED_TO_CHAT' &&
          (!session.stateData?.publicState?.canvas?.savedMessageId ||
            session.stateData?.publicState?.canvas?.artworkPublished === false)));

    if (!isPendingCanvasSaveRecovery) {
      if (session.expiresAt && new Date(session.expiresAt) <= new Date()) {
        throw new ConflictError(
          'Game session has expired',
          'SESSION_COMPLETED'
        );
      }
      if (session.status !== 'ACTIVE') {
        throw new ConflictError(
          'Game session is not active',
          'STALE_STATE'
        );
      }
    }

    const participant = await gamesRepository.getParticipantByUserId(
      sessionId,
      userId
    );
    if (
      !participant ||
      (participant.status !== 'PLAYING' && !isPendingCanvasSaveRecovery)
    ) {
      throw new ForbiddenError(
        'User is not an active playing participant in this session',
        'NOT_SESSION_PARTICIPANT'
      );
    }
    if (moveType === 'GOAL_EVENT' || moveType === 'CLAIM_WIN') {
      throw new BadRequestError(
        'Client cannot declare goals or match winners',
        'SERVER_AUTHORITATIVE_ONLY'
      );
    }

    if (session.gameId === 'G63') {
      if (!ALLOWED_G63_MOVE_TYPES.has(moveType)) {
        throw new BadRequestError(
          `Unsupported move type for G63: ${moveType}`,
          'INVALID_MOVE_TYPE'
        );
      }
      if (
        input.moveData &&
        ('hockey' in input.moveData ||
          'hockeySnapshot' in input.moveData ||
          'scores' in input.moveData ||
          'winnerId' in input.moveData ||
          'processedGoalIds' in input.moveData)
      ) {
        throw new BadRequestError(
          'Client cannot overwrite authoritative hockey state',
          'SERVER_AUTHORITATIVE_ONLY'
        );
      }
    }

    if (session.gameId === 'G64') {
      if (!ALLOWED_G64_MOVE_TYPES.has(moveType)) {
        throw new BadRequestError(
          `Unsupported move type for G64: ${moveType}`,
          'INVALID_MOVE_TYPE'
        );
      }
      if (
        input.moveData &&
        ('tower' in input.moveData ||
          'towerSnapshot' in input.moveData ||
          'height' in input.moveData ||
          'previousBest' in input.moveData ||
          'isNewRecord' in input.moveData ||
          'blocks' in input.moveData ||
          'movingBlock' in input.moveData ||
          'winnerId' in input.moveData ||
          'scores' in input.moveData)
      ) {
        throw new BadRequestError(
          'Client cannot overwrite authoritative tower state',
          'SERVER_AUTHORITATIVE_ONLY'
        );
      }

      if (moveType === 'TOWER_DROP') {
        const parsed = towerDropMoveDataSchema.safeParse(input.moveData ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            'Invalid tower drop payload',
            'INVALID_TOWER_DROP'
          );
        }

        const existingPublic = (session.stateData?.publicState ?? {}) as Record<
          string,
          unknown
        >;
        const currentTower = existingPublic.tower as TowerState | undefined;
        if (!currentTower) {
          throw new ConflictError(
            'Tower game state has not been initialized',
            'TOWER_NOT_INITIALIZED'
          );
        }

        const dropRes = resolveTowerDrop(currentTower, {
          actorId: userId,
          actionId: input.actionId,
          blockId: parsed.data.blockId,
          expectedTurnVersion: parsed.data.turnVersion,
        });

        let finalizePayload:
          | { reason: 'COMPLETED'; finalSummary: Record<string, unknown> }
          | undefined;
        let recordedBest = currentTower.previousBest;
        let isNewRecord = dropRes.isNewRecord;

        if (dropRes.matchEnded) {
          const tentativeBest = Math.max(
            currentTower.previousBest,
            dropRes.state.height
          );
          const tentativeNewRecord =
            dropRes.state.height > currentTower.previousBest;
          recordedBest = tentativeBest;
          isNewRecord = tentativeNewRecord;
          dropRes.state.isNewRecord = tentativeNewRecord;
          const coopScores: Record<string, number> = {
            [currentTower.hostId]: dropRes.state.height,
            ...(currentTower.guestId
              ? { [currentTower.guestId]: dropRes.state.height }
              : {}),
          };
          finalizePayload = {
            reason: 'COMPLETED',
            finalSummary: {
              reason: 'COMPLETED',
              mode: 'COOP',
              endReason: 'MISS',
              completedAt: new Date().toISOString(),
              height: dropRes.state.height,
              previousBest: currentTower.previousBest,
              bestHeight: tentativeBest,
              isNewRecord: tentativeNewRecord,
              bestSynced: false,
              scores: coopScores,
            },
          };
        }

        const dropWrite = await gamesRepository.applyTowerDropAtomic(sessionId, {
          actionId: input.actionId,
          expectedTurnVersion: currentTower.turnVersion,
          nextTower: dropRes.state as unknown as Record<string, unknown>,
          ...(finalizePayload ? { finalize: finalizePayload } : {}),
        });
        if (dropWrite.stale || !dropWrite.session) {
          throw new ConflictError(
            'Stale tower turn; please retry with latest state',
            'STALE_STATE'
          );
        }

        let finalSession = dropWrite.session;
        if (!dropWrite.duplicate) {
          if (dropRes.matchEnded) {
            stopTowerLoop(sessionId);
            // Persist personal best & participant scores idempotently AFTER atomic final drop commits
            const participantIds = [
              currentTower.hostId,
              currentTower.guestId,
            ].filter(Boolean);
            try {
              const bestOutcome = await gamesRepository.recordTowerBestIfHigher(
                session.matchId,
                dropRes.state.height,
                sessionId,
                participantIds,
                { confirmedPreviousBest: currentTower.previousBest }
              );
              recordedBest = Math.max(
                bestOutcome.bestHeight,
                currentTower.previousBest
              );
              isNewRecord =
                bestOutcome.isNewRecord &&
                dropRes.state.height > currentTower.previousBest;
              await gamesRepository.syncParticipantScores(
                sessionId,
                finalizePayload?.finalSummary.scores as Record<string, number>
              );
              finalSession =
                (await gamesRepository.markTowerBestSynced(sessionId, {
                  bestHeight: recordedBest,
                  isNewRecord,
                })) ?? finalSession;
            } catch {
              // bestSynced remains false; getSessionStatus / rematch will repair idempotently
            }

            // Deliver final tower state BEFORE game:ended so collapse animation triggers cleanly
            emitSessionStateSync(finalSession, [userId, peerId]);
            const endPayload = {
              sessionId,
              reason: 'COMPLETED',
              endReason: 'MISS',
              finalSummary: {
                ...(finalSession.finalSummary ?? finalizePayload?.finalSummary),
                bestHeight: recordedBest,
                isNewRecord,
              },
            };
            emitToGameRoom(sessionId, 'game:ended', endPayload);
            emitToUser(userId, 'game:ended', endPayload);
            if (peerId && peerId !== userId) {
              emitToUser(peerId, 'game:ended', endPayload);
            }
          } else {
            await gamesRepository.syncParticipantScores(sessionId, {
              [currentTower.hostId]: dropRes.state.height,
              ...(currentTower.guestId
                ? { [currentTower.guestId]: dropRes.state.height }
                : {}),
            });
            emitSessionStateSync(finalSession, [userId, peerId]);
          }
        }

        const projected = projectPublicSession(finalSession);
        const latestState = (projected?.publicState ?? {}) as Record<string, unknown>;
        return {
          session: projected,
          seq: projected?.seq ?? 0,
          state: latestState,
          dropResult: {
            missed: dropRes.missed,
            perfect: dropRes.perfect,
            overlapWidth: dropRes.overlapWidth,
            height: dropRes.state.height,
            previousBest: currentTower.previousBest,
            bestHeight: recordedBest,
            isNewRecord,
            duplicate: dropWrite.duplicate,
          },
        };
      }
    }

    if (session.gameId === 'G65') {
      if (!ALLOWED_G65_MOVE_TYPES.has(moveType)) {
        throw new BadRequestError(
          `Unsupported move type for G65: ${moveType}`,
          'INVALID_MOVE_TYPE'
        );
      }
      if (
        input.moveData &&
        ('duel' in input.moveData ||
          'duelSnapshot' in input.moveData ||
          'privateDuel' in input.moveData ||
          'scheduledGoAtMs' in input.moveData ||
          'reactionMs' in input.moveData ||
          'cueIssuedAt' in input.moveData ||
          'cueIssuedAtMs' in input.moveData ||
          'scores' in input.moveData ||
          'winnerId' in input.moveData)
      ) {
        throw new BadRequestError(
          'Client cannot overwrite authoritative duel state',
          'SERVER_AUTHORITATIVE_ONLY'
        );
      }

      const existingPublic = (session.stateData?.publicState ?? {}) as Record<
        string,
        unknown
      >;
      const currentDuel = existingPublic.duel as DuelState | undefined;
      if (!currentDuel) {
        throw new ConflictError(
          'Reaction Duel state has not been initialized',
          'DUEL_NOT_INITIALIZED'
        );
      }

      if (moveType === 'DUEL_CUE_ACK') {
        const parsed = duelCueAckMoveDataSchema.safeParse(input.moveData ?? {});
        if (!parsed.success) {
          throw new BadRequestError('Invalid duel cue ack payload', 'INVALID_DUEL_ACK');
        }
        let latestSession = session;
        let recorded = false;
        for (let attempt = 0; attempt < 6; attempt++) {
          const fresh =
            attempt === 0
              ? latestSession
              : (await gamesRepository.getSession(sessionId)) ?? latestSession;
          const freshDuel = (fresh.stateData?.publicState?.duel ?? null) as
            | DuelState
            | undefined;
          if (!freshDuel || freshDuel.roundId !== parsed.data.roundId) {
            latestSession = fresh;
            break;
          }
          const ackRes = recordDuelCueAck(freshDuel, {
            userId,
            roundId: parsed.data.roundId,
          });
          if (!ackRes.recorded) {
            latestSession = fresh;
            break;
          }
          const saved = await gamesRepository.applyDuelStateAtomic(sessionId, {
            expectedRoundId: freshDuel.roundId,
            expectedSeq: Number(fresh.stateData?.seq ?? 0),
            nextDuel: ackRes.state as unknown as Record<string, unknown>,
            actionId: input.actionId,
          });
          if (saved) {
            latestSession = saved;
            recorded = true;
            break;
          }
        }
        return {
          session: projectPublicSession(latestSession),
          seq: projectPublicSession(latestSession)?.seq ?? 0,
          recorded,
        };
      }

      if (moveType === 'DUEL_INTERRUPTED') {
        const parsed = duelInterruptedMoveDataSchema.safeParse(input.moveData ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            'Invalid duel interruption payload; roundId is required',
            'INVALID_DUEL_INTERRUPTION'
          );
        }
        // Only cancel timers when interruption matches the CURRENT active waiting/GO round
        if (
          currentDuel.roundId !== parsed.data.roundId ||
          (currentDuel.phase !== 'WAITING_GO' && currentDuel.phase !== 'GO')
        ) {
          return {
            session: projectPublicSession(session),
            seq: projectPublicSession(session)?.seq ?? 0,
            voided: false,
            ignoredStale: true,
          };
        }
        const voidRes = resolveDuelVoid(currentDuel, 'APP_INTERRUPTED');
        if (!voidRes.roundResolved) {
          return {
            session: projectPublicSession(session),
            seq: projectPublicSession(session)?.seq ?? 0,
            voided: false,
            ignoredStale: true,
          };
        }
        const saved = await gamesRepository.applyDuelStateAtomic(sessionId, {
          expectedRoundId: currentDuel.roundId,
          expectedSeq: Number(session.stateData?.seq ?? 0),
          nextDuel: voidRes.state as unknown as Record<string, unknown>,
          actionId: input.actionId,
        });
        if (!saved) {
          return {
            session: projectPublicSession((await gamesRepository.getSession(sessionId)) ?? session),
            seq: Number(session.stateData?.seq ?? 0),
            voided: false,
            ignoredStale: true,
          };
        }
        cancelDuelTimers(sessionId);
        emitSessionStateSync(saved, [userId, peerId]);
        scheduleDuelNextRound(sessionId, currentDuel.roundId, false);
        return {
          session: projectPublicSession(saved),
          seq: projectPublicSession(saved)?.seq ?? 0,
          voided: true,
        };
      }

      if (moveType === 'DUEL_TAP') {
        const parsed = duelTapMoveDataSchema.safeParse(input.moveData ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            'Invalid duel tap payload; roundId is required',
            'INVALID_DUEL_TAP'
          );
        }

        let saved: any = null;
        let finalTapRes: ReturnType<typeof resolveDuelTap> | null = null;
        let finalizePayload:
          | { winnerId: string | null; finalSummary: Record<string, unknown> }
          | undefined;

        for (let attempt = 0; attempt < 6; attempt++) {
          const fresh =
            attempt === 0
              ? session
              : (await gamesRepository.getSession(sessionId)) ?? session;
          const freshDuel = fresh.stateData?.publicState?.duel as
            | DuelState
            | undefined;
          if (!freshDuel) {
            throw new ConflictError(
              'Reaction Duel state has not been initialized',
              'DUEL_NOT_INITIALIZED'
            );
          }

          const tapRes = resolveDuelTap(freshDuel, {
            actorId: userId,
            roundId: parsed.data.roundId,
          });
          finalTapRes = tapRes;

          if (tapRes.ignoredDuplicate) {
            return {
              session: projectPublicSession(fresh),
              seq: projectPublicSession(fresh)?.seq ?? 0,
              ignoredDuplicate: true,
              roundResolved: false,
              matchEnded: false,
            };
          }

          finalizePayload = tapRes.matchEnded
            ? {
                winnerId: tapRes.winnerId,
                finalSummary: {
                  reason: 'COMPLETED',
                  mode: 'COMPETITIVE',
                  completedAt: new Date().toISOString(),
                  scores: tapRes.state.scores,
                  targetWins: tapRes.state.targetWins,
                  history: tapRes.state.history,
                },
              }
            : undefined;

          const written = await gamesRepository.applyDuelStateAtomic(sessionId, {
            expectedRoundId: freshDuel.roundId,
            expectedSeq: Number(fresh.stateData?.seq ?? 0),
            nextDuel: tapRes.state as unknown as Record<string, unknown>,
            actionId: input.actionId,
            ...(finalizePayload ? { finalize: finalizePayload } : {}),
          });
          if (written) {
            saved = written;
            break;
          }
        }

        if (!saved || !finalTapRes) {
          throw new ConflictError(
            'Stale duel round; please retry with latest state',
            'STALE_STATE'
          );
        }

        if (finalTapRes.roundResolved) {
          cancelDuelTimers(sessionId);
          await gamesRepository.syncParticipantScores(
            sessionId,
            finalTapRes.state.scores
          );
          if (finalTapRes.matchEnded) {
            emitSessionStateSync(saved, [userId, peerId]);
            const endPayload = {
              sessionId,
              reason: 'COMPLETED',
              winnerId: finalTapRes.winnerId ?? undefined,
              finalSummary: saved.finalSummary ?? finalizePayload?.finalSummary,
            };
            emitToGameRoom(sessionId, 'game:ended', endPayload);
            emitToUser(userId, 'game:ended', endPayload);
            if (peerId && peerId !== userId) {
              emitToUser(peerId, 'game:ended', endPayload);
            }
          } else {
            emitSessionStateSync(saved, [userId, peerId]);
            scheduleDuelNextRound(
              sessionId,
              currentDuel.roundId,
              finalTapRes.incrementScoredRound
            );
          }
        } else {
          emitSessionStateSync(saved, [userId, peerId]);
        }

        return {
          session: projectPublicSession(saved),
          seq: projectPublicSession(saved)?.seq ?? 0,
          ignoredDuplicate: false,
          roundResolved: finalTapRes.roundResolved,
          outcome: finalTapRes.outcome,
          matchEnded: finalTapRes.matchEnded,
        };
      }
    }

    if (session.gameId === 'G66') {
      if (!ALLOWED_G66_MOVE_TYPES.has(moveType)) {
        throw new BadRequestError(
          `Unsupported move type for G66: ${moveType}`,
          'INVALID_MOVE_TYPE'
        );
      }
      if (
        input.moveData &&
        ('draw' in input.moveData ||
          'drawSnapshot' in input.moveData ||
          'privateDraw' in input.moveData ||
          'secretWord' in input.moveData ||
          'revealedWord' in input.moveData ||
          'scores' in input.moveData ||
          'winnerId' in input.moveData)
      ) {
        throw new BadRequestError(
          'Client cannot overwrite authoritative drawing state',
          'SERVER_AUTHORITATIVE_ONLY'
        );
      }

      const existingPublic = (session.stateData?.publicState ?? {}) as Record<
        string,
        unknown
      >;
      const currentDraw = existingPublic.draw as DrawPublicState | undefined;
      const privateDraw = session.stateData?.privateDraw as
        | DrawPrivateState
        | undefined;
      if (!currentDraw || !privateDraw) {
        throw new ConflictError(
          'Speed Draw state has not been initialized',
          'DRAW_NOT_INITIALIZED'
        );
      }

      if (moveType === 'STROKE_BATCH') {
        const parsed = drawStrokeBatchMoveDataSchema.safeParse(input.moveData ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            'Invalid stroke batch payload',
            'INVALID_STROKE_BATCH'
          );
        }
        let saved: any = null;
        for (let attempt = 0; attempt < 5; attempt++) {
          const fresh =
            attempt === 0
              ? session
              : (await gamesRepository.getSession(sessionId)) ?? session;
          const freshDraw = fresh.stateData?.publicState?.draw as DrawPublicState;
          const nextDraw = appendDrawStrokes(freshDraw, {
            actorId: userId,
            turnId: parsed.data.turnId,
            strokes: parsed.data.strokes,
          });
          const written = await gamesRepository.applyDrawStateAtomic(sessionId, {
            expectedTurnId: freshDraw.turnId,
            expectedStatus: 'ACTIVE',
            expectedPhase: 'DRAWING',
            expectedSeq: Number(fresh.stateData?.seq ?? 0),
            nextDraw: nextDraw as unknown as Record<string, unknown>,
            actionId: input.actionId,
          });
          if (written) {
            saved = written;
            break;
          }
        }
        if (!saved) {
          throw new ConflictError(
            'Stale drawing state; please retry',
            'STALE_STATE'
          );
        }
        broadcastDrawSync(saved, [currentDraw.hostId, currentDraw.guestId]);
        return {
          session: projectPublicSession(saved),
          seq: projectPublicSession(saved)?.seq ?? 0,
        };
      }

      if (moveType === 'DRAW_REPORT') {
        const parsed = drawReportMoveDataSchema.safeParse(input.moveData ?? {});
        if (!parsed.success) {
          throw new BadRequestError('Invalid drawing report payload', 'INVALID_REPORT');
        }
        if (userId !== currentDraw.guesserId) {
          throw new ForbiddenError(
            'Only the guesser can report the current drawing',
            'NOT_GUESSER'
          );
        }
        if (parsed.data.turnId !== currentDraw.turnId) {
          throw new ConflictError(
            'Report turnId does not match the active drawing turn',
            'STALE_STATE'
          );
        }
        // Preserve deep snapshot of reported strokes strictly inside privateDraw.reports
        const strokesSnapshot = (currentDraw.strokes ?? []).map((s) => ({
          ...s,
          points: (s.points ?? []).map((p) => ({ x: p.x, y: p.y })),
        }));
        const nextPriv: DrawPrivateState = {
          ...privateDraw,
          reports: [
            ...(privateDraw.reports ?? []),
            {
              userId,
              reason: parsed.data.reason,
              turnId: parsed.data.turnId,
              strokesSnapshot,
              reportedAt: new Date().toISOString(),
            },
          ],
        };
        const saved = await gamesRepository.applyDrawStateAtomic(sessionId, {
          expectedTurnId: currentDraw.turnId,
          expectedSeq: Number(session.stateData?.seq ?? 0),
          nextDraw: currentDraw as unknown as Record<string, unknown>,
          privateDraw: nextPriv,
          actionId: input.actionId,
        });
        if (!saved) {
          throw new ConflictError(
            'Could not save private drawing report; please retry',
            'REPORT_SAVE_FAILED'
          );
        }
        return {
          session: projectPublicSession(saved),
          reported: true,
        };
      }

      if (moveType === 'SWITCH_ROLES') {
        const parsed = drawSwitchRolesMoveDataSchema.safeParse(input.moveData ?? {});
        if (!parsed.success) {
          throw new BadRequestError('Invalid switch roles payload', 'INVALID_SWITCH_ROLES');
        }
        if (currentDraw.phase !== 'TURN_RESULT' || currentDraw.turnId !== parsed.data.turnId) {
          throw new ConflictError('Cannot switch roles from current state', 'STALE_STATE');
        }
        const { state: nextDraw, privateDraw: nextPriv } = prepareNextDrawTurn(
          currentDraw,
          privateDraw
        );
        const saved = await gamesRepository.applyDrawStateAtomic(sessionId, {
          expectedTurnId: currentDraw.turnId,
          expectedStatus: 'ACTIVE',
          expectedPhase: 'TURN_RESULT',
          expectedSeq: Number(session.stateData?.seq ?? 0),
          nextDraw: nextDraw as unknown as Record<string, unknown>,
          privateDraw: nextPriv,
          privateByUser: {
            [nextDraw.artistId]: { secretWord: nextPriv.secretWord },
            ...(nextDraw.guesserId !== nextDraw.artistId
              ? { [nextDraw.guesserId]: {} }
              : {}),
          },
          currentRound: nextDraw.turnNumber,
          actionId: input.actionId,
        });
        if (!saved) {
          throw new ConflictError('Turn already switched; please refresh', 'STALE_STATE');
        }
        cancelDrawTimers(sessionId);
        broadcastDrawSync(saved, [nextDraw.hostId, nextDraw.guestId]);
        if (nextDraw.turnEndsAtMs) {
          scheduleDrawTimeout(sessionId, nextDraw.turnId, nextDraw.turnEndsAtMs);
        }
        return {
          session: projectPublicSession(saved),
          seq: projectPublicSession(saved)?.seq ?? 0,
          switched: true,
        };
      }

      if (moveType === 'GUESS') {
        const parsed = drawGuessMoveDataSchema.safeParse(input.moveData ?? {});
        if (!parsed.success) {
          throw new BadRequestError(
            'Guess text must be 1–60 characters with valid turnId',
            'INVALID_GUESS'
          );
        }
        let saved: any = null;
        let finalRes: ReturnType<typeof submitDrawGuess> | null = null;
        let finalizePayload:
          | { winnerId: string | null; finalSummary: Record<string, unknown> }
          | undefined;

        for (let attempt = 0; attempt < 5; attempt++) {
          const fresh =
            attempt === 0
              ? session
              : (await gamesRepository.getSession(sessionId)) ?? session;
          const freshDraw = fresh.stateData?.publicState?.draw as DrawPublicState;
          const freshPriv = fresh.stateData?.privateDraw as DrawPrivateState;
          const res = submitDrawGuess(freshDraw, freshPriv.secretWord, {
            actorId: userId,
            turnId: parsed.data.turnId,
            guess: parsed.data.text,
          });
          finalRes = res;
          if (res.ignoredDuplicate) {
            return {
              session: projectPublicSession(fresh),
              seq: projectPublicSession(fresh)?.seq ?? 0,
              correct: false,
              turnResolved: false,
              ignoredDuplicate: true,
            };
          }
          finalizePayload = res.matchEnded
            ? {
                winnerId: res.winnerId,
                finalSummary: {
                  reason: 'COMPLETED',
                  mode: 'COMPETITIVE',
                  completedAt: new Date().toISOString(),
                  scores: res.state.scores,
                  history: res.state.history,
                },
              }
            : undefined;
          const written = await gamesRepository.applyDrawStateAtomic(sessionId, {
            expectedTurnId: freshDraw.turnId,
            expectedStatus: 'ACTIVE',
            expectedPhase: 'DRAWING',
            expectedSeq: Number(fresh.stateData?.seq ?? 0),
            nextDraw: res.state as unknown as Record<string, unknown>,
            actionId: input.actionId,
            ...(finalizePayload ? { finalize: finalizePayload } : {}),
          });
          if (written) {
            saved = written;
            break;
          }
        }

        if (!saved || !finalRes) {
          throw new ConflictError('Stale drawing turn', 'STALE_STATE');
        }

        if (finalRes.turnResolved) {
          cancelDrawTimers(sessionId);
          await gamesRepository.syncParticipantScores(sessionId, finalRes.state.scores);
          broadcastDrawSync(saved, [currentDraw.hostId, currentDraw.guestId]);
          if (finalRes.matchEnded) {
            const endPayload = {
              sessionId,
              reason: 'COMPLETED',
              winnerId: finalRes.winnerId ?? undefined,
              finalSummary: saved.finalSummary ?? finalizePayload?.finalSummary,
            };
            emitToGameRoom(sessionId, 'game:ended', endPayload);
            emitToUser(userId, 'game:ended', endPayload);
            if (peerId && peerId !== userId) {
              emitToUser(peerId, 'game:ended', endPayload);
            }
          }
          // Story 2.144: Players explicitly choose Switch Roles or return to chat after TURN_RESULT
        } else {
          broadcastDrawSync(saved, [currentDraw.hostId, currentDraw.guestId]);
        }

        return {
          session: projectPublicSession(saved),
          seq: projectPublicSession(saved)?.seq ?? 0,
          correct: finalRes.correct,
          turnResolved: finalRes.turnResolved,
          matchEnded: finalRes.matchEnded,
        };
      }
    }

    if (session.gameId === 'G67') {
      if (!ALLOWED_G67_MOVE_TYPES.has(moveType)) {
        throw new BadRequestError(
          `Invalid move type (${moveType}) for Pass-the-Canvas`,
          'INVALID_MOVE_TYPE'
        );
      }

      if (moveType !== 'REACTION' && moveType !== 'ROUND_PING') {
        const rawState = (session.stateData ?? {}) as Record<string, any>;
        const guestId =
          session.hostId === userId
            ? peerId
            : session.hostId === peerId
              ? userId
              : peerId;
        let currentCanvas = rawState.publicState?.canvas as CanvasPublicState | undefined;
        let currentPrivate = rawState.privateCanvas as CanvasPrivateState | undefined;
        if (!currentCanvas || !currentPrivate) {
          const initialized = createInitialCanvasState(
            session.hostId,
            session.hostId === userId ? peerId : guestId || peerId
          );
          const initSaved = await gamesRepository.initializeCanvasState(
            sessionId,
            initialized.state as unknown as Record<string, unknown>,
            initialized.privateCanvas as unknown as Record<string, unknown>,
            buildCanvasPrivateByUser(initialized.state, initialized.privateCanvas)
          );
          const initRaw = (initSaved?.stateData ?? {}) as Record<string, any>;
          currentCanvas = (initRaw.publicState?.canvas ?? initialized.state) as CanvasPublicState;
          currentPrivate = (initRaw.privateCanvas ?? initialized.privateCanvas) as CanvasPrivateState;
        }

        const storedSeq = Number(rawState.seq ?? 0);
        if (input.expectedSeq !== storedSeq) {
          throw new ConflictError(
            'Stale move sequence; please refresh the board',
            'STALE_STATE'
          );
        }
        const expectedSeq = storedSeq;
        const nextExpiry = new Date(Date.now() + CANVAS_INACTIVITY_TTL_MS);

        if (moveType === 'SUBMIT_TOP') {
          const parsed = canvasSubmitTopMoveDataSchema.safeParse(input.moveData);
          if (!parsed.success) {
            throw new BadRequestError(
              'Invalid top drawing payload: requires strokes and exactly 2 neckMarks',
              'INVALID_CANVAS_PAYLOAD'
            );
          }
          const result = submitCanvasTop(currentCanvas, currentPrivate, {
            actorId: userId,
            strokes: parsed.data.strokes.map((s) => ({
              id: s.id,
              color: s.color ?? '#1E293B',
              width: s.width ?? 4,
              points: s.points,
            })),
            neckMarks: parsed.data.neckMarks,
          });
          const saved = await gamesRepository.persistCanvasTransition(sessionId, {
            expectedSeq,
            expectedPhase: 'WAITING_TOP',
            requireTopUnlocked: true,
            actionId: input.actionId,
            nextCanvas: result.state as unknown as Record<string, unknown>,
            privateCanvas: result.privateCanvas as unknown as Record<string, unknown>,
            privateByUser: buildCanvasPrivateByUser(result.state, result.privateCanvas),
            expiresAt: nextExpiry,
          });
          if (!saved) {
            throw new ConflictError(
              'Top half could not be locked due to concurrent update or stale state',
              'STALE_STATE'
            );
          }
          broadcastCanvasSync(saved, [result.state.hostId, result.state.guestId]);
          const projected = projectPublicSession(saved);
          return { session: projected, seq: projected?.seq ?? 0, phase: result.state.phase };
        }

        if (moveType === 'SUBMIT_BOTTOM') {
          const parsed = canvasSubmitBottomMoveDataSchema.safeParse(input.moveData);
          if (!parsed.success) {
            throw new BadRequestError(
              'Invalid bottom drawing payload: requires strokes',
              'INVALID_CANVAS_PAYLOAD'
            );
          }
          const result = submitCanvasBottom(currentCanvas, currentPrivate, {
            actorId: userId,
            strokes: parsed.data.strokes.map((s) => ({
              id: s.id,
              color: s.color ?? '#1E293B',
              width: s.width ?? 4,
              points: s.points,
            })),
          });
          const saved = await gamesRepository.persistCanvasTransition(sessionId, {
            expectedSeq,
            expectedPhase: 'TOP_LOCKED',
            requireBottomUnlocked: true,
            actionId: input.actionId,
            nextCanvas: result.state as unknown as Record<string, unknown>,
            privateCanvas: result.privateCanvas as unknown as Record<string, unknown>,
            privateByUser: buildCanvasPrivateByUser(result.state, result.privateCanvas),
            expiresAt: nextExpiry,
          });
          if (!saved) {
            throw new ConflictError(
              'Bottom half could not be locked due to concurrent update or stale state',
              'STALE_STATE'
            );
          }
          broadcastCanvasSync(saved, [result.state.hostId, result.state.guestId]);
          const projected = projectPublicSession(saved);
          return { session: projected, seq: projected?.seq ?? 0, phase: result.state.phase };
        }

        if (moveType === 'REVEAL') {
          const result = revealCanvas(currentCanvas, currentPrivate, { actorId: userId });
          if (result.alreadyRevealed) {
            const projected = projectPublicSession(session);
            return { session: projected, seq: projected?.seq ?? 0, phase: result.state.phase };
          }
          const saved = await gamesRepository.persistCanvasTransition(sessionId, {
            expectedSeq,
            expectedPhase: 'BOTTOM_LOCKED',
            actionId: input.actionId,
            nextCanvas: result.state as unknown as Record<string, unknown>,
            expiresAt: nextExpiry,
          });
          if (!saved) {
            throw new ConflictError(
              'Reveal conflicted with another update; please refresh',
              'STALE_STATE'
            );
          }
          broadcastCanvasSync(saved, [result.state.hostId, result.state.guestId]);
          const projected = projectPublicSession(saved);
          return { session: projected, seq: projected?.seq ?? 0, phase: result.state.phase };
        }

        if (moveType === 'SAVE_DECISION') {
          const parsed = canvasSaveDecisionMoveDataSchema.safeParse(input.moveData);
          if (!parsed.success) {
            throw new BadRequestError(
              'SAVE_DECISION requires boolean saveToChat',
              'INVALID_CANVAS_PAYLOAD'
            );
          }
          const result = recordCanvasSaveDecision(currentCanvas, {
            actorId: userId,
            agree: parsed.data.saveToChat,
          });
          if (result.alreadyFinalized) {
            const latest = result.state.phase === 'SAVED_TO_CHAT'
              ? await publishCanvas(session)
              : session;
            const state = latest.stateData.publicState.canvas as CanvasPublicState;
            broadcastCanvasSync(latest, [state.hostId, state.guestId]);
            const projected = projectPublicSession(latest);
            const pending = state.phase === 'SAVED_TO_CHAT' && state.artworkPublished === false;
            return {
              session: projected,
              seq: projected?.seq ?? 0,
              phase: pending ? 'SAVE_PENDING' : state.phase,
              savedMessageId: pending ? null : state.savedMessageId,
              savePending: pending,
            };
          }

          let pendingOrUpdated = session;
          // Commit atomic SAVE_PENDING (keeping status ACTIVE) or DISCARDED BEFORE creating the private chat message
          if (currentCanvas.phase === 'REVEALED') {
            const committed = await gamesRepository.persistCanvasTransition(sessionId, {
              expectedSeq,
              expectedPhase: 'REVEALED',
              actionId: input.actionId,
              nextCanvas: result.state as unknown as Record<string, unknown>,
              expiresAt: nextExpiry,
              ...(result.discarded
                ? {
                    finalize: {
                      status: 'COMPLETED',
                      winnerId: null,
                      finalSummary: {
                        outcome: 'DISCARDED',
                        discardedBy: result.state.discardedBy,
                      },
                    },
                  }
                : {}),
            });
            if (!committed) {
              throw new ConflictError(
                'Save decision conflicted with a concurrent update; please refresh',
                'STALE_STATE'
              );
            }
            pendingOrUpdated = committed;
          }

          let finalSession = pendingOrUpdated;
          if (result.shouldSaveToChat) {
            let messageId: string;
            try {
              messageId = await saveCombinedCanvasToChatOnce(pendingOrUpdated, result.state);
            } catch {
              // Keep session safely in SAVE_PENDING (ACTIVE) and notify clients so Retry Save is shown!
              broadcastCanvasSync(pendingOrUpdated, [result.state.hostId, result.state.guestId]);
              const projected = projectPublicSession(pendingOrUpdated);
              return {
                session: projected,
                seq: projected?.seq ?? 0,
                phase: 'SAVE_PENDING',
                savedMessageId: null,
                savePending: true,
              };
            }

            result.state.phase = 'SAVED_TO_CHAT';
            result.state.savedMessageId = messageId;
            result.state.artworkPublished = false;
            result.state.updatedAt = new Date().toISOString();
            const currentSeq = Number(pendingOrUpdated.stateData?.seq ?? expectedSeq + 1);
            const finalized = await gamesRepository.persistCanvasTransition(sessionId, {
              expectedSeq: currentSeq,
              expectedPhase: 'SAVE_PENDING',
              nextCanvas: result.state as unknown as Record<string, unknown>,
              expiresAt: nextExpiry,
              finalize: {
                status: 'COMPLETED',
                winnerId: null,
                finalSummary: {
                  outcome: 'SAVED_TO_CHAT',
                  savedMessageId: messageId,
                  topArtistId: result.state.topArtistId,
                  bottomArtistId: result.state.bottomArtistId,
                },
              },
            });
            if (!finalized) {
              // Reload latest session BEFORE cleanup so simultaneous retries NEVER delete already-committed artwork!
              const latest = await gamesRepository.getSession(sessionId);
              const latestCanvas = latest?.stateData?.publicState?.canvas as CanvasPublicState | undefined;
              if (latestCanvas?.phase === 'SAVED_TO_CHAT' && latestCanvas.savedMessageId === messageId) {
                finalSession = latest;
              } else {
                // Lost race to DISCARD/REPORT -> best-effort delete; message stays hidden:true even if delete fails!
                await chatRepository.deleteMessageById(messageId).catch(() => {});
                throw new ConflictError(
                  'Drawing was discarded or reported before saving completed; no artwork was published',
                  'SAVE_CANCELLED'
                );
              }
            } else {
              finalSession = finalized;
            }
            finalSession = await publishCanvas(finalSession);
            const published = finalSession.stateData.publicState.canvas as CanvasPublicState;
            if (!published.artworkPublished) {
              broadcastCanvasSync(finalSession, [published.hostId, published.guestId]);
              const projected = projectPublicSession(finalSession);
              const pending = published.phase === 'SAVED_TO_CHAT';
              return {
                session: projected,
                seq: projected?.seq ?? 0,
                phase: pending ? 'SAVE_PENDING' : published.phase,
                savedMessageId: null,
                savePending: pending,
              };
            }
          }

          const saved = finalSession;
          broadcastCanvasSync(saved, [result.state.hostId, result.state.guestId]);
          if (result.shouldSaveToChat || result.discarded) {
            const endPayload = {
              sessionId,
              reason: 'COMPLETED',
              winnerId: null,
              finalSummary: saved.finalSummary,
            };
            emitToGameRoom(sessionId, 'game:ended', endPayload);
            emitToUser(result.state.hostId, 'game:ended', endPayload);
            if (result.state.guestId !== result.state.hostId) {
              emitToUser(result.state.guestId, 'game:ended', endPayload);
            }
          }
          const projected = projectPublicSession(saved);
          return {
            session: projected,
            seq: projected?.seq ?? 0,
            phase: result.state.phase,
            savedMessageId: result.state.savedMessageId,
          };
        }

        if (moveType === 'DISCARD') {
          const result = discardCanvas(currentCanvas, { actorId: userId });
          if (result.alreadyFinalized) {
            const projected = projectPublicSession(session);
            return { session: projected, seq: projected?.seq ?? 0, phase: result.state.phase };
          }
          const saved = await gamesRepository.persistCanvasTransition(sessionId, {
            expectedSeq,
            actionId: input.actionId,
            nextCanvas: result.state as unknown as Record<string, unknown>,
            finalize: {
              status: 'COMPLETED',
              winnerId: null,
              finalSummary: { outcome: 'DISCARDED', discardedBy: userId },
            },
          });
          if (!saved) {
            throw new ConflictError('Discard conflicted with another update', 'STALE_STATE');
          }
          broadcastCanvasSync(saved, [result.state.hostId, result.state.guestId]);
          const endPayload = {
            sessionId,
            reason: 'COMPLETED',
            winnerId: null,
            finalSummary: saved.finalSummary,
          };
          emitToGameRoom(sessionId, 'game:ended', endPayload);
          emitToUser(result.state.hostId, 'game:ended', endPayload);
          if (result.state.guestId !== result.state.hostId) {
            emitToUser(result.state.guestId, 'game:ended', endPayload);
          }
          const projected = projectPublicSession(saved);
          return { session: projected, seq: projected?.seq ?? 0, phase: result.state.phase };
        }

        if (moveType === 'CANVAS_REPORT') {
          const parsed = canvasReportMoveDataSchema.safeParse(input.moveData ?? {});
          if (!parsed.success) {
            throw new BadRequestError('Invalid report payload', 'INVALID_CANVAS_PAYLOAD');
          }
          const result = reportCanvasPrivately(currentCanvas, currentPrivate, {
            actorId: userId,
            reason: parsed.data.reason ?? 'INAPPROPRIATE_DRAWING',
          });
          if (currentCanvas.phase === 'SAVED_TO_CHAT' && currentCanvas.savedMessageId &&
              !(await chatRepository.cancelHiddenArtwork(currentCanvas.savedMessageId))) {
            throw new ConflictError('Artwork already published. Refresh the result.', 'STALE_STATE');
          }
          const saved = await gamesRepository.persistCanvasTransition(sessionId, {
            expectedSeq,
            expectedPhase: currentCanvas.phase,
            actionId: input.actionId,
            nextCanvas: result.state as unknown as Record<string, unknown>,
            privateCanvas: result.privateCanvas as unknown as Record<string, unknown>,
            ...(result.state.phase === 'DISCARDED'
              ? {
                  finalize: {
                    status: 'COMPLETED',
                    winnerId: null,
                    finalSummary: { outcome: 'REPORTED_AND_DISCARDED' },
                  },
                }
              : {}),
          });
          if (!saved) {
            throw new ConflictError('Report conflicted with another update', 'STALE_STATE');
          }
          broadcastCanvasSync(saved, [result.state.hostId, result.state.guestId]);
          const projected = projectPublicSession(saved);
          return { session: projected, seq: projected?.seq ?? 0, reported: true };
        }
      }
    }

    if (session.gameId === 'G68') {
      if (!ALLOWED_G68_MOVE_TYPES.has(moveType)) {
        throw new BadRequestError(
          `Invalid move type (${moveType}) for Four in a Row`,
          'INVALID_MOVE_TYPE'
        );
      }

      if (moveType !== 'REACTION' && moveType !== 'ROUND_PING') {
        const rawState = (session.stateData ?? {}) as Record<string, any>;
        let currentFour = rawState.publicState?.four as FourState | undefined;
        if (!currentFour) {
          const selectedPowers = (rawState.fourSelectedPowers ?? {}) as Record<
            string,
            FourPower
          >;
          const guestId =
            session.hostId === userId ? peerId : userId;
          if (guestId && selectedPowers[session.hostId] && selectedPowers[guestId]) {
            const initialized = createInitialFourState(
              session.hostId,
              guestId,
              selectedPowers
            );
            const recovered = await gamesRepository.initializeFourState(
              sessionId,
              initialized as unknown as Record<string, unknown>
            );
            currentFour = (recovered?.stateData?.publicState?.four ??
              initialized) as FourState;
          } else {
            throw new ConflictError(
              'Four in a Row board is not initialized yet',
              'BOARD_NOT_READY'
            );
          }
        }
        const storedSeq = Number(rawState.seq ?? 0);
        if (input.expectedSeq !== storedSeq) {
          throw new ConflictError(
            'Stale move sequence; please refresh the board',
            'STALE_STATE'
          );
        }
        const expectedSeq = storedSeq;
        let result: { state: FourState; ended: boolean };

        if (moveType === 'DROP_PIECE') {
          const parsed = fourDropMoveDataSchema.safeParse(input.moveData);
          if (!parsed.success) {
            throw new BadRequestError(
              'DROP_PIECE requires integer column 0..6',
              'INVALID_FOUR_PAYLOAD'
            );
          }
          result = applyFourDrop(currentFour, {
            actorId: userId,
            column: parsed.data.column,
          });
        } else if (moveType === 'REMOVE_PIECE') {
          const parsed = fourRemoveMoveDataSchema.safeParse(input.moveData);
          if (!parsed.success) {
            throw new BadRequestError(
              'REMOVE_PIECE requires integer column 0..6 and row 0..5',
              'INVALID_FOUR_PAYLOAD'
            );
          }
          result = applyFourRemovePiece(currentFour, {
            actorId: userId,
            column: parsed.data.column,
            row: parsed.data.row,
          });
        } else {
          const parsed = fourBlockMoveDataSchema.safeParse(input.moveData);
          if (!parsed.success) {
            throw new BadRequestError(
              'BLOCK_COLUMN requires integer column 0..6',
              'INVALID_FOUR_PAYLOAD'
            );
          }
          result = applyFourBlockColumn(currentFour, {
            actorId: userId,
            column: parsed.data.column,
          });
        }

        const saved = await gamesRepository.persistFourTransition(sessionId, {
          expectedSeq,
          actionId: input.actionId,
          nextFour: result.state as unknown as Record<string, unknown>,
          ...(result.ended
            ? {
                finalize: {
                  winnerId: result.state.winnerId,
                  finalSummary: {
                    outcome: result.state.winnerId ? 'WIN' : 'DRAW',
                    winnerId: result.state.winnerId,
                    drawReason: result.state.drawReason,
                    winningCells: result.state.winningCells,
                    board: result.state.board,
                    colors: result.state.colors,
                    powers: result.state.powers,
                    powerUsed: result.state.powerUsed,
                    moveCount: result.state.moveCount,
                  },
                },
              }
            : {}),
        });
        if (!saved) {
          throw new ConflictError(
            'Move conflicted with a concurrent update or duplicate action',
            'STALE_STATE'
          );
        }

        broadcastFourSync(saved, [result.state.hostId, result.state.guestId]);
        if (result.ended) {
          const endPayload = {
            sessionId,
            reason: 'COMPLETED',
            winnerId: result.state.winnerId,
            finalSummary: saved.finalSummary,
          };
          emitToGameRoom(sessionId, 'game:ended', endPayload);
          emitToUser(result.state.hostId, 'game:ended', endPayload);
          if (result.state.guestId !== result.state.hostId) {
            emitToUser(result.state.guestId, 'game:ended', endPayload);
          }
        }
        const projected = projectPublicSession(saved);
        return {
          session: projected,
          seq: projected?.seq ?? 0,
          ended: result.ended,
          winnerId: result.state.winnerId,
          drawReason: result.state.drawReason,
        };
      }
    }

    if (session.gameId === 'G69') {
      if (!ALLOWED_G69_MOVE_TYPES.has(moveType)) {
        throw new BadRequestError(
          `Invalid move type (${moveType}) for Hidden Treasure Grid`,
          'INVALID_MOVE_TYPE'
        );
      }

      if (moveType !== 'REACTION' && moveType !== 'ROUND_PING') {
        const rawState = (session.stateData ?? {}) as Record<string, any>;
        const storedSeq = Number(rawState.seq ?? 0);
        if (input.expectedSeq !== storedSeq) {
          throw new ConflictError(
            'Stale move sequence; please refresh your treasure grid',
            'STALE_STATE'
          );
        }
        const guestId = session.hostId === userId ? peerId : userId;
        let currentTreasure = rawState.publicState?.treasure as TreasurePublicState | undefined;
        let currentPrivate = rawState.privateTreasure as TreasurePrivateState | undefined;
        if (!currentTreasure || !currentPrivate) {
          const initialized = createInitialTreasureState(session.hostId, guestId);
          const recovered = await gamesRepository.initializeTreasureState(
            sessionId,
            initialized.state as unknown as Record<string, unknown>,
            initialized.privateTreasure as unknown as Record<string, unknown>,
            buildTreasurePrivateByUser(initialized.privateTreasure, session.hostId, guestId)
          );
          const recRaw = (recovered?.stateData ?? {}) as Record<string, any>;
          currentTreasure = (recRaw.publicState?.treasure ?? initialized.state) as TreasurePublicState;
          currentPrivate = (recRaw.privateTreasure ?? initialized.privateTreasure) as TreasurePrivateState;
        }

        const nextExpiry = new Date(Date.now() + ASYNC_INACTIVITY_TTL_MS);

        if (moveType === 'LOCK_GRID') {
          const parsed = treasureLockGridMoveDataSchema.safeParse(input.moveData);
          if (!parsed.success) {
            throw new BadRequestError(
              'LOCK_GRID requires exactly 3 valid cup cells',
              'INVALID_TREASURE_PAYLOAD'
            );
          }
          const result = lockTreasureGrid(currentTreasure, currentPrivate, {
            actorId: userId,
            cups: parsed.data.cups,
          });
          const saved = await gamesRepository.persistTreasureTransition(sessionId, {
            expectedSeq: storedSeq,
            actionId: input.actionId,
            nextTreasure: result.state as unknown as Record<string, unknown>,
            privateTreasure: result.privateTreasure as unknown as Record<string, unknown>,
            privateByUser: buildTreasurePrivateByUser(
              result.privateTreasure,
              result.state.hostId,
              result.state.guestId
            ),
            expiresAt: nextExpiry,
          });
          if (!saved) {
            throw new ConflictError(
              'Grid lock conflicted with another update; please refresh',
              'STALE_STATE'
            );
          }
          broadcastTreasureSync(saved, [result.state.hostId, result.state.guestId]);
          if (result.notifyUserId && result.state.lastNotifiedTurnKey) {
            emitToUser(result.notifyUserId, 'game:turn_notification', {
              sessionId,
              matchId: session.matchId,
              gameId: 'G69',
              turnKey: `${sessionId}-${result.state.lastNotifiedTurnKey}`,
              message: 'Both grids are locked — your turn to search!',
            });
          }
          const projected = projectPublicSession(saved);
          return {
            session: projected,
            seq: projected?.seq ?? 0,
            phase: result.state.phase,
            startedSearching: result.startedSearching,
          };
        }

        if (moveType === 'SEARCH') {
          const parsed = treasureSearchMoveDataSchema.safeParse(input.moveData);
          if (!parsed.success) {
            throw new BadRequestError(
              'SEARCH requires integer row and col between 0 and 3',
              'INVALID_TREASURE_PAYLOAD'
            );
          }
          const result = applyTreasureSearch(currentTreasure, currentPrivate, {
            actorId: userId,
            row: parsed.data.row,
            col: parsed.data.col,
          });
          const saved = await gamesRepository.persistTreasureTransition(sessionId, {
            expectedSeq: storedSeq,
            actionId: input.actionId,
            nextTreasure: result.state as unknown as Record<string, unknown>,
            expiresAt: nextExpiry,
            ...(result.ended
              ? {
                  finalize: {
                    winnerId: result.state.winnerId,
                    finalSummary: {
                      outcome: 'FOUND_ALL_CUPS',
                      winnerId: result.state.winnerId,
                      cupsFoundByUser: result.state.cupsFoundByUser,
                    },
                  },
                }
              : {}),
          });
          if (!saved) {
            throw new ConflictError(
              'Search conflicted with a concurrent update or duplicate action',
              'STALE_STATE'
            );
          }
          broadcastTreasureSync(saved, [result.state.hostId, result.state.guestId]);
          if (result.ended) {
            const endPayload = {
              sessionId,
              reason: 'COMPLETED',
              winnerId: result.state.winnerId,
              finalSummary: saved.finalSummary,
            };
            emitToGameRoom(sessionId, 'game:ended', endPayload);
            emitToUser(result.state.hostId, 'game:ended', endPayload);
            if (result.state.guestId !== result.state.hostId) {
              emitToUser(result.state.guestId, 'game:ended', endPayload);
            }
          } else if (result.notifyUserId && result.state.lastNotifiedTurnKey) {
            emitToUser(result.notifyUserId, 'game:turn_notification', {
              sessionId,
              matchId: session.matchId,
              gameId: 'G69',
              turnKey: `${sessionId}-${result.state.lastNotifiedTurnKey}`,
              message: 'Your turn in Hidden Treasure Grid!',
            });
          }
          const projected = projectPublicSession(saved);
          return {
            session: projected,
            seq: projected?.seq ?? 0,
            hit: result.hit,
            ended: result.ended,
            winnerId: result.state.winnerId,
          };
        }
      }
    }

    if (session.gameId === 'G70') {
      if (!ALLOWED_G70_MOVE_TYPES.has(moveType)) {
        throw new BadRequestError(
          `Unsupported Liar's Dice move type: ${moveType}`,
          'INVALID_MOVE_TYPE'
        );
      }

      if (moveType === 'ROLL' || moveType === 'RAISE_BID' || moveType === 'CHALLENGE') {
        const rawState = (session.stateData ?? {}) as Record<string, unknown>;
        const processedActions = (rawState.processedActions ?? {}) as Record<string, unknown>;
        if (processedActions[input.actionId]) {
          const projected = projectPublicSession(session);
          return {
            session: projected,
            seq: projected?.seq ?? 0,
            duplicate: true,
          };
        }

        const currentSeq = Number(rawState.seq ?? 0);
        if (
          typeof input.expectedSeq !== 'number' ||
          input.expectedSeq !== currentSeq
        ) {
          throw new ConflictError(
            'Game state changed. Refreshing latest table.',
            'STALE_STATE'
          );
        }

        const existingPublic = (rawState.publicState ?? {}) as Record<string, unknown>;
        let currentDice = existingPublic.dice as DicePublicState | undefined;
        let privateDice = rawState.privateDice as DicePrivateState | undefined;

        if (!currentDice || !privateDice) {
          const guestId =
            session.hostId === userId
              ? peerId
              : session.hostId === peerId
                ? userId
                : peerId;
          const init = createInitialDiceState(session.hostId, guestId, {
            autoRoll: false,
          });
          const privateByUser = buildDicePrivateByUser(
            init.privateDice,
            init.state.hostId,
            init.state.guestId
          );
          const initialized = await gamesRepository.initializeDiceState(
            sessionId,
            init.state as unknown as Record<string, unknown>,
            init.privateDice as unknown as Record<string, unknown>,
            privateByUser
          );
          const initState = (initialized?.stateData ?? {}) as Record<string, unknown>;
          const initPublic = (initState.publicState ?? {}) as Record<string, unknown>;
          currentDice = initPublic.dice as DicePublicState | undefined;
          privateDice = initState.privateDice as DicePrivateState | undefined;
          if (!currentDice || !privateDice) {
            throw new ConflictError("Liar's Dice table not ready", 'STALE_STATE');
          }
        }

        if (moveType === 'ROLL') {
          const result = applyDiceRoll(currentDice, privateDice, {
            actorId: userId,
          });
          const privateByUser = buildDicePrivateByUser(
            result.privateDice,
            result.state.hostId,
            result.state.guestId
          );
          const saved = await gamesRepository.persistDiceTransition(sessionId, {
            expectedSeq: input.expectedSeq,
            actionId: input.actionId,
            nextDice: result.state as unknown as Record<string, unknown>,
            privateDice: result.privateDice as unknown as Record<string, unknown>,
            privateByUser,
          });
          if (!saved) {
            throw new ConflictError(
              'Roll conflicted with a concurrent update or duplicate action',
              'STALE_STATE'
            );
          }
          broadcastDiceSync(saved, [result.state.hostId, result.state.guestId]);
          const projected = projectPublicSession(saved);
          return {
            session: projected,
            seq: projected?.seq ?? 0,
            rolled: true,
            bothRolled: result.bothRolled,
          };
        }

        if (moveType === 'RAISE_BID') {
          const parsed = diceBidMoveDataSchema.safeParse(input.moveData);
          if (!parsed.success) {
            throw new BadRequestError(
              'Bid count and face must be integers between 1 and 6',
              'INVALID_BID'
            );
          }
          const result = applyDiceRaiseBid(currentDice, {
            actorId: userId,
            count: parsed.data.count,
            face: parsed.data.face,
          });
          const saved = await gamesRepository.persistDiceTransition(sessionId, {
            expectedSeq: input.expectedSeq,
            actionId: input.actionId,
            nextDice: result.state as unknown as Record<string, unknown>,
          });
          if (!saved) {
            throw new ConflictError(
              'Bid conflicted with a concurrent update or duplicate action',
              'STALE_STATE'
            );
          }
          broadcastDiceSync(saved, [result.state.hostId, result.state.guestId]);
          const projected = projectPublicSession(saved);
          return {
            session: projected,
            seq: projected?.seq ?? 0,
            bid: result.state.currentBid,
          };
        }

        if (moveType === 'CHALLENGE') {
          const result = applyDiceChallenge(currentDice, privateDice, {
            actorId: userId,
          });
          const scores: Record<string, number> = {
            [result.state.hostId]: result.winnerId === result.state.hostId ? 1 : 0,
            [result.state.guestId]: result.winnerId === result.state.guestId ? 1 : 0,
          };
          const finalSummary = {
            reason: 'COMPLETED',
            completedAt: new Date().toISOString(),
            currentRound: 1,
            maxRounds: 1,
            scores,
            challengedBy: userId,
            finalBid: currentDice.currentBid,
            matchingCount: result.matchingCount,
            bidderWon: result.bidderWon,
            revealedRollsByUser: result.state.revealedRollsByUser,
            winnerId: result.winnerId,
          };
          const saved = await gamesRepository.persistDiceTransition(sessionId, {
            expectedSeq: input.expectedSeq,
            actionId: input.actionId,
            nextDice: result.state as unknown as Record<string, unknown>,
            finalize: {
              winnerId: result.winnerId,
              finalSummary,
            },
          });
          if (!saved) {
            throw new ConflictError(
              'Challenge conflicted with a concurrent update or duplicate action',
              'STALE_STATE'
            );
          }
          await gamesRepository.syncParticipantScores(sessionId, scores);
          broadcastDiceSync(saved, [result.state.hostId, result.state.guestId]);
          const endPayload = {
            sessionId,
            reason: 'COMPLETED',
            winnerId: result.winnerId,
            finalSummary: saved.finalSummary ?? finalSummary,
          };
          emitToGameRoom(sessionId, 'game:ended', endPayload);
          emitToUser(result.state.hostId, 'game:ended', endPayload);
          if (result.state.guestId !== result.state.hostId) {
            emitToUser(result.state.guestId, 'game:ended', endPayload);
          }
          const projected = projectPublicSession(saved);
          return {
            session: projected,
            seq: projected?.seq ?? 0,
            winnerId: result.winnerId,
            matchingCount: result.matchingCount,
            bidderWon: result.bidderWon,
          };
        }
      }
    }

    const safeMoveData =
      moveType === 'REACTION'
        ? {
            ...(typeof input.moveData?.reactionId === 'string'
              ? { reactionId: input.moveData.reactionId.slice(0, 64) }
              : {}),
            ...(typeof input.moveData?.label === 'string'
              ? { label: input.moveData.label.slice(0, 64) }
              : {}),
          }
        : sanitizeClientMoveData(input.moveData);
    let publicPatch: Record<string, unknown> = {
      ...safeMoveData,
      lastMoveBy: userId,
      lastMoveType: moveType,
    };
    let hockeyGoalScoredBy: string | null = null;
    let hockeyMatchEnded = false;
    let hockeyWinnerId: string | null = null;
    let hockeyScores: Record<string, number> | null = null;

    if (
      session.gameId === 'G63' &&
      (moveType === 'HOCKEY_PADDLE' || moveType === 'HOCKEY_STEP')
    ) {
      const existingPublic = (session.stateData?.publicState ?? {}) as Record<
        string,
        unknown
      >;
      const guestId =
        session.hostId === userId
          ? peerId
          : session.hostId === peerId
            ? userId
            : peerId;
      const currentHockey =
        (existingPublic.hockey as HockeyState | undefined) ??
        createInitialHockeyState(
          session.hostId,
          session.hostId === userId ? peerId : userId
        );
      if (!currentHockey.guestId && guestId && guestId !== currentHockey.hostId) {
        currentHockey.guestId = guestId;
        currentHockey.scores[guestId] = currentHockey.scores[guestId] ?? 0;
        currentHockey.paddles[guestId] = currentHockey.paddles[guestId] ?? {
          x: 0.5,
          y: 0.15,
        };
      }

      let paddleX: number | undefined;
      let paddleY: number | undefined;
      if (moveType === 'HOCKEY_PADDLE') {
        const parsed = hockeyPaddleMoveDataSchema.safeParse(input.moveData);
        if (!parsed.success) {
          throw new BadRequestError(
            'Invalid hockey paddle coordinates',
            'INVALID_COORDINATES'
          );
        }
        const normalized = validateAndNormalizePaddleMove(
          currentHockey,
          userId,
          input.moveData
        );
        const paddleRes = await gamesRepository.applyHockeyPaddleUpdateAtomic(
          sessionId,
          {
            userId,
            actionId: input.actionId,
            paddle: normalized,
          }
        );
        if (!paddleRes.duplicate) {
          await gamesRepository.updateParticipantStatusByUser(
            sessionId,
            userId,
            'PLAYING'
          );
          if (paddleRes.session?.status === 'ACTIVE') {
            startHockeyLoop(sessionId);
          }
          emitSessionStateSync(paddleRes.session, [userId, peerId]);
        }
        const paddlePublicState =
          (paddleRes.session?.stateData?.publicState as Record<string, unknown>) ??
          existingPublic;
        return {
          session: projectPublicSession(paddleRes.session),
          seq: paddleRes.seq,
          state: paddlePublicState,
        };
      }

      const lastPhysicsMs = currentHockey.lastPhysicsAt
        ? new Date(currentHockey.lastPhysicsAt).getTime()
        : Date.now() - 60;
      const serverStepMs = Math.max(
        16,
        Math.min(180, Number.isFinite(lastPhysicsMs) ? Date.now() - lastPhysicsMs : 60)
      );
      const stepRes = stepHockeyPhysics(currentHockey, {
        stepMs: serverStepMs,
        actorId: userId,
        ...(paddleX !== undefined ? { paddleX } : {}),
        ...(paddleY !== undefined ? { paddleY } : {}),
        actionId: input.actionId,
      });

      hockeyGoalScoredBy = stepRes.goalScoredBy;
      hockeyMatchEnded = stepRes.matchEnded;
      hockeyWinnerId = stepRes.winnerId;
      hockeyScores = stepRes.state.scores;
      publicPatch = {
        lastMoveBy: userId,
        lastMoveType: moveType,
        hockey: stepRes.state,
      };
    }

    const atomicFinalize =
      hockeyMatchEnded && hockeyScores
        ? {
            winnerId: hockeyWinnerId,
            reason: 'COMPLETED' as const,
            finalSummary: {
              reason: 'COMPLETED',
              completedAt: new Date().toISOString(),
              currentRound: session.currentRound,
              maxRounds: session.maxRounds,
              scores: hockeyScores,
            },
          }
        : undefined;

    const actionResult = await gamesRepository.applyAtomicAction(sessionId, {
      actionId: input.actionId,
      expectedSeq: input.expectedSeq,
      publicPatch,
      ...(atomicFinalize ? { finalize: atomicFinalize } : {}),
      resultFactory: (seq) => ({
        seq,
        moveType,
        state: publicPatch,
      }),
    });

    if (!actionResult.duplicate) {
      await gamesRepository.updateParticipantStatusByUser(
        sessionId,
        userId,
        'PLAYING'
      );
      if (hockeyGoalScoredBy && hockeyScores) {
        await gamesRepository.syncParticipantScores(sessionId, hockeyScores);
      }
      if (hockeyMatchEnded && hockeyScores) {
        const endPayload = {
          sessionId,
          reason: 'COMPLETED',
          winnerId: actionResult.session?.winnerId ?? hockeyWinnerId ?? undefined,
          finalSummary: actionResult.session?.finalSummary ?? atomicFinalize?.finalSummary,
        };
        emitToGameRoom(sessionId, 'game:ended', endPayload);
        emitToUser(userId, 'game:ended', endPayload);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'game:ended', endPayload);
        }
      } else {
        emitSessionStateSync(actionResult.session, [userId, peerId]);
        if (peerId && peerId !== userId) {
          emitToUser(peerId, 'opponent_move', {
            sessionId,
            userId,
            seq: actionResult.seq,
            moveType,
            moveData: safeMoveData,
          });
        }
      }
    }

    const fullPublicState =
      (actionResult.session?.stateData?.publicState as Record<string, unknown>) ??
      publicPatch;
    return {
      session: projectPublicSession(actionResult.session),
      seq: actionResult.seq,
      state: fullPublicState,
    };
  },

  async answerQuestion(
    sessionId: string,
    userId: string,
    input: AnswerQuestionInput
  ): Promise<any> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);

    if (session.expiresAt && new Date(session.expiresAt) <= new Date()) {
      throw new ConflictError(
        'Game session has expired',
        'SESSION_COMPLETED'
      );
    }
    if (session.status !== 'ACTIVE') {
      throw new ConflictError(
        'Game session is not active',
        'STALE_STATE'
      );
    }

    const participant = await gamesRepository.getParticipantByUserId(
      sessionId,
      userId
    );
    if (!participant || participant.status !== 'PLAYING') {
      throw new ForbiddenError(
        'User is not an active playing participant in this session',
        'NOT_SESSION_PARTICIPANT'
      );
    }

    const questionId = input.questionId ?? `round-${session.currentRound ?? 1}`;
    const serverAnswerKey = (
      session.stateData as { answerKey?: Record<string, string> } | undefined
    )?.answerKey;
    const accepted =
      serverAnswerKey && typeof serverAnswerKey[questionId] === 'string'
        ? serverAnswerKey[questionId] === input.answer
        : true;

    const actionResult = await gamesRepository.applyAtomicAction(sessionId, {
      actionId: input.actionId,
      expectedSeq: input.expectedSeq,
      publicPatch: {
        lastAnsweredBy: userId,
        lastQuestionId: questionId,
      },
      resultFactory: (seq) => ({ seq, accepted }),
    });

    if (!actionResult.duplicate) {
      await gamesRepository.updateParticipantStatusByUser(
        sessionId,
        userId,
        'PLAYING'
      );
      emitSessionStateSync(actionResult.session, [userId, peerId]);
      if (peerId && peerId !== userId) {
        emitToUser(peerId, 'question_answered', {
          sessionId,
          userId,
          seq: actionResult.seq,
          questionId,
          accepted,
        });
      }
    }

    return {
      session: projectPublicSession(actionResult.session),
      seq: actionResult.seq,
      accepted: Boolean(actionResult.result.accepted ?? accepted),
    };
  },

  async getSessionParticipants(sessionId: string, userId: string): Promise<any[]> {
    await assertSessionAuthorized(sessionId, userId);
    return await gamesRepository.findActiveParticipantsBySession(sessionId);
  },

  async completeGameSession(
    sessionId: string,
    userId: string,
    input: CompleteGameSessionInput
  ): Promise<{ session: any }> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);
    if (session.status === 'COMPLETED') {
      return { session: projectPublicSession(session) };
    }
    if (session.status !== 'ACTIVE') {
      throw new ConflictError(
        `Only an active session can be completed (current: ${session.status})`,
        'GAME_NOT_ACTIVE'
      );
    }

    const participants = await gamesRepository.findActiveParticipantsBySession(
      sessionId
    );
    const activePlayers = participants.filter(
      (p) => p.status === 'PLAYING' || p.status === 'READY'
    );
    if (activePlayers.length < 2) {
      throw new ConflictError(
        'Both participants must be active before completing the game',
        'GAME_NOT_ACTIVE'
      );
    }

    const publicState = (session.stateData?.publicState ?? {}) as Record<
      string,
      unknown
    >;
    const hasEndingCondition =
      Boolean(publicState.serverEnded) ||
      Boolean(publicState.completedByServer);

    if (!hasEndingCondition) {
      throw new ConflictError(
        'Game has not reached a server-confirmed ending condition',
        'GAME_NOT_COMPLETED'
      );
    }

    const scores: Record<string, number> = {};
    const serverResult = (publicState.serverResult ?? {}) as {
      winnerId?: string | null;
      reason?: string;
      scores?: Record<string, number>;
    };
    for (const p of activePlayers) {
      const serverScore = serverResult.scores?.[p.userId];
      scores[p.userId] =
        typeof serverScore === 'number' ? serverScore : Number(p.score ?? 0);
    }

    const sorted = [...activePlayers]
      .map((p) => ({ userId: p.userId, score: scores[p.userId] ?? 0 }))
      .sort((a, b) => b.score - a.score);
    const topScore = sorted[0]?.score ?? 0;
    const secondScore = sorted[1]?.score ?? 0;
    const serverWinnerId =
      typeof serverResult.winnerId === 'string'
        ? serverResult.winnerId
        : sorted.length >= 2 && topScore > secondScore
          ? sorted[0]!.userId
          : null;

    const reason =
      serverResult.reason === 'TIME_UP' || input.reason === 'TIME_UP'
        ? 'TIME_UP'
        : 'COMPLETED';
    const finalSummary = {
      reason,
      completedAt: new Date().toISOString(),
      currentRound: session.currentRound,
      maxRounds: session.maxRounds,
      scores,
      publicState: session.stateData?.publicState ?? {},
    };

    const { session: completed, transitioned } =
      await gamesRepository.completeSessionAtomically(sessionId, {
        winnerId: serverWinnerId,
        finalSummary,
      });

    if (transitioned) {
      const payload = {
        sessionId,
        reason,
        winnerId: completed.winnerId ?? undefined,
        finalSummary: completed.finalSummary,
      };
      emitToGameRoom(sessionId, 'game:ended', payload);
      emitToUser(userId, 'game:ended', payload);
      if (peerId && peerId !== userId) {
        emitToUser(peerId, 'game:ended', payload);
      }
    }

    return { session: projectPublicSession(completed) };
  },

  /**
   * Server-only completion entrypoint for game engines after validating winning/ending conditions.
   * Not exposed to client HTTP routes or socket events.
   */
  async finalizeGameByEngine(
    sessionId: string,
    outcome: {
      winnerId?: string | null;
      reason?: 'COMPLETED' | 'TIME_UP';
      scores?: Record<string, number>;
      finalSummary?: Record<string, unknown>;
    }
  ): Promise<{ session: any }> {
    const updated = await gamesRepository.markSessionServerEnded(
      sessionId,
      outcome
    );
    if (!updated) {
      const existing = await gamesRepository.getSession(sessionId);
      if (!existing) {
        throw new NotFoundError('Game session not found', 'GAME_SESSION_NOT_FOUND');
      }
      if (existing.status === 'COMPLETED') {
        return { session: projectPublicSession(existing) };
      }
      throw new ConflictError(
        'Only an active session can be finalized by a game engine',
        'GAME_NOT_ACTIVE'
      );
    }
    if (updated.status === 'COMPLETED') {
      return { session: projectPublicSession(updated) };
    }
    return await this.completeGameSession(sessionId, updated.hostId, {
      reason: outcome.reason ?? 'COMPLETED',
    });
  },

  async rematchGameSession(
    sessionId: string,
    userId: string,
    accept: boolean
  ): Promise<{ rematchStatus: 'PENDING' | 'DECLINED' | 'CREATED'; newSession?: any }> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);
    if (session.status !== 'COMPLETED' && session.status !== 'ABANDONED') {
      throw new ConflictError(
        'Rematch is only available after the session ends',
        'CONFLICT'
      );
    }

    if (session.rematchSessionId) {
      const existingNew = await gamesRepository.getSession(session.rematchSessionId);
      if (existingNew) {
        await reconcileTwoPlayerSession({
          sessionId: existingNew.id,
          hostId: session.hostId,
          userIds: [userId, peerId],
          rematchFromSessionId: sessionId,
        });
        return {
          rematchStatus: 'CREATED',
          newSession: projectPublicSession(existingNew),
        };
      }
    }

    const updated = await gamesRepository.recordRematchVote(
      sessionId,
      userId,
      accept
    );
    const votes = (updated?.rematchVotes ?? {}) as Record<string, boolean>;

    if (!accept) {
      if (peerId && peerId !== userId) {
        emitToUser(peerId, 'game:rematch_updated', {
          sessionId,
          rematchStatus: 'DECLINED',
        });
      }
      return { rematchStatus: 'DECLINED' };
    }

    const bothAccepted = Boolean(votes[userId] === true && peerId && votes[peerId] === true);
    if (!bothAccepted) {
      if (peerId && peerId !== userId) {
        emitToUser(peerId, 'game:rematch_updated', {
          sessionId,
          rematchStatus: 'PENDING',
          requestedBy: userId,
        });
      }
      return { rematchStatus: 'PENDING' };
    }

    const mode = (session.mode ?? getGameMode(session.gameId)) as 'LIVE' | 'ASYNC';
    const { session: finalNewSession } =
      await gamesRepository.createOrGetRematchSession(sessionId, {
        gameId: session.gameId,
        matchId: session.matchId,
        hostId: session.hostId,
        invitationId: session.invitationId ?? null,
        mode,
        maxRounds: session.maxRounds,
        expiresAt: getSessionExpiryForMode(mode),
      });

    await reconcileTwoPlayerSession({
      sessionId: finalNewSession.id,
      hostId: session.hostId,
      userIds: [userId, peerId],
      rematchFromSessionId: sessionId,
    });

    let preparedNewSession = finalNewSession;
    if (session.gameId === 'G63') {
      const guestId =
        session.hostId === userId ? peerId : userId;
      const freshHockey = createInitialHockeyState(session.hostId, guestId, {
        countdownMs: 1500,
      });
      preparedNewSession =
        (await gamesRepository.initializeHockeyState(
          finalNewSession.id,
          freshHockey as unknown as Record<string, unknown>,
          { overwrite: true }
        )) ?? finalNewSession;
    } else if (session.gameId === 'G64') {
      await reconcileCompletedTowerBest(session);
      const guestId =
        session.hostId === userId ? peerId : userId;
      const bestRecord = await gamesRepository.getTowerBest(session.matchId);
      const confirmedSummary = (session.finalSummary ?? {}) as {
        endReason?: string;
        height?: number;
        bestHeight?: number;
        previousBest?: number;
      };
      const fallbackBest =
        session.status === 'COMPLETED' && confirmedSummary.endReason === 'MISS'
          ? Math.max(
              0,
              Number(confirmedSummary.height ?? 0),
              Number(confirmedSummary.bestHeight ?? 0),
              Number(confirmedSummary.previousBest ?? 0)
            )
          : Math.max(0, Number(confirmedSummary.previousBest ?? 0));
      const effectivePreviousBest = Math.max(bestRecord.bestHeight, fallbackBest);
      const freshTower = createInitialTowerState(session.hostId, guestId, {
        previousBest: effectivePreviousBest,
      });
      preparedNewSession =
        (await gamesRepository.initializeTowerState(
          finalNewSession.id,
          freshTower as unknown as Record<string, unknown>,
          { overwrite: true }
        )) ?? finalNewSession;
    } else if (session.gameId === 'G65') {
      const guestId =
        session.hostId === userId ? peerId : userId;
      const { state: freshDuel, scheduledGoAtMs } = createInitialDuelState(
        session.hostId,
        guestId
      );
      preparedNewSession =
        (await gamesRepository.initializeDuelState(
          finalNewSession.id,
          freshDuel as unknown as Record<string, unknown>,
          { scheduledGoAtMs },
          { overwrite: true }
        )) ?? finalNewSession;
    } else if (session.gameId === 'G66') {
      const guestId =
        session.hostId === userId ? peerId : userId;
      const { state: freshDraw, privateDraw } = createInitialDrawState(
        session.hostId,
        guestId,
        { maxTurns: session.maxRounds }
      );
      preparedNewSession =
        (await gamesRepository.initializeDrawState(
          finalNewSession.id,
          freshDraw as unknown as Record<string, unknown>,
          privateDraw as unknown as Record<string, unknown>,
          {
            [freshDraw.artistId]: { secretWord: privateDraw.secretWord },
            ...(freshDraw.guesserId !== freshDraw.artistId
              ? { [freshDraw.guesserId]: {} }
              : {}),
          },
          { overwrite: true }
        )) ?? finalNewSession;
    }

    const projected = projectPublicSession(preparedNewSession);
    emitToUser(userId, 'game:rematch_updated', {
      sessionId,
      rematchStatus: 'CREATED',
      newSession: projected,
    });
    if (peerId && peerId !== userId) {
      emitToUser(peerId, 'game:rematch_updated', {
        sessionId,
        rematchStatus: 'CREATED',
        newSession: projected,
      });
    }

    return { rematchStatus: 'CREATED', newSession: projected };
  },

  async recordHighlightConsent(
    sessionId: string,
    userId: string,
    input: HighlightConsentInput
  ): Promise<{ session: any; sharedSaved: boolean }> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);

    if (session.gameId === 'G67') {
      const canvas = session.stateData?.publicState?.canvas as CanvasPublicState | undefined;
      if (!canvas || !['REVEALED', 'SAVE_PENDING', 'SAVED_TO_CHAT'].includes(canvas.phase) ||
          (canvas.phase === 'SAVED_TO_CHAT' && canvas.savedMessageId && canvas.artworkPublished !== false) ||
          (!input.consent && canvas.phase !== 'REVEALED')) {
        return {
          session: projectPublicSession(session),
          sharedSaved: Boolean(canvas?.phase === 'SAVED_TO_CHAT' && canvas.savedMessageId && canvas.artworkPublished !== false),
        };
      }
      const result = await gamesService.makeMove(sessionId, userId, {
        actionId: randomUUID(),
        expectedSeq: Number(session.stateData.seq ?? 0),
        moveType: 'SAVE_DECISION',
        moveData: { saveToChat: input.consent },
      });
      const state = result.session.publicState.canvas;
      return {
        session: result.session,
        sharedSaved: Boolean(state.artworkPublished && state.savedMessageId),
      };
    }

    const updated = await gamesRepository.recordHighlightConsent(
      sessionId,
      userId,
      input.consent,
      input.highlightText
    );

    const consentMap = (updated?.highlightConsentByUser ?? {}) as Record<
      string,
      boolean
    >;
    const bothConsented = Boolean(
      consentMap[userId] === true && peerId && consentMap[peerId] === true
    );

    if (bothConsented && !updated.sharedHighlight) {
      const highlight = {
        text:
          updated.stateData?.pendingHighlightText ??
          input.highlightText ??
          `Played ${session.gameId} together`,
        savedAt: new Date().toISOString(),
        users: [userId, peerId],
      };
      const saved = await gamesRepository.updateSession(sessionId, {
        sharedHighlight: highlight,
      });
      return { session: projectPublicSession(saved ?? updated), sharedSaved: true };
    }

    return { session: projectPublicSession(updated ?? session), sharedSaved: Boolean(updated?.sharedHighlight) };
  },

  async sendPostMatchReaction(
    sessionId: string,
    userId: string,
    input: { reactionId: string; label: string }
  ): Promise<{
    session: any;
    reaction: { userId: string; reactionId: string; label: string; sentAt: string };
  }> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);
    if (session.status !== 'COMPLETED' && session.status !== 'ABANDONED') {
      throw new ConflictError(
        'Post-match reactions are only available after the game ends',
        'GAME_STILL_ACTIVE'
      );
    }
    const reaction = {
      userId,
      reactionId: input.reactionId.trim().slice(0, 32),
      label: input.label.trim().slice(0, 40),
      sentAt: new Date().toISOString(),
    };
    const updated =
      (await gamesRepository.recordPostMatchReaction(sessionId, reaction)) ??
      session;
    const payload = { sessionId, reaction };
    emitToGameRoom(sessionId, 'game:post_match_reaction', payload);
    emitToUser(userId, 'game:post_match_reaction', payload);
    if (peerId && peerId !== userId) {
      emitToUser(peerId, 'game:post_match_reaction', payload);
    }
    return { session: projectPublicSession(updated), reaction };
  },

  async handleDisconnectInLiveSession(
    sessionId: string,
    userId: string
  ): Promise<any | null> {
    const session = await gamesRepository.getSession(sessionId);
    if (!session || session.mode !== 'LIVE' || session.status !== 'ACTIVE') {
      return null;
    }
    const graceEndsAt = new Date(Date.now() + LIVE_DISCONNECT_GRACE_MS);
    await gamesRepository.updateParticipantStatusByUser(
      sessionId,
      userId,
      'DISCONNECTED'
    );
    let paused = await gamesRepository.pauseSessionForDisconnect(
      sessionId,
      userId,
      graceEndsAt
    );
    if (!paused) return null;

    if (paused.gameId === 'G63') {
      stopHockeyLoop(sessionId);
      paused =
        (await gamesRepository.setHockeyPhaseIfPresent(sessionId, 'PAUSED')) ??
        paused;
    } else if (paused.gameId === 'G64') {
      stopTowerLoop(sessionId);
      paused =
        (await gamesRepository.setTowerPhaseIfPresent(sessionId, 'PAUSED')) ??
        paused;
    } else if (paused.gameId === 'G65') {
      cancelDuelTimers(sessionId);
      paused =
        (await gamesRepository.setDuelPhaseIfPresent(sessionId, 'PAUSED')) ??
        paused;
    } else if (paused.gameId === 'G66') {
      cancelDrawTimers(sessionId);
      paused =
        (await gamesRepository.setDrawPhaseIfPresent(sessionId, 'PAUSED')) ??
        paused;
    }

    const payload = {
      sessionId,
      disconnectedUserId: userId,
      graceEndsAt: graceEndsAt.toISOString(),
    };
    emitToGameRoom(sessionId, 'game:paused', payload);
    return projectPublicSession(paused);
  },

  async handleReconnectInLiveSession(
    sessionId: string,
    userId: string
  ): Promise<any | null> {
    const { session, peerId } = await assertSessionAuthorized(sessionId, userId);
    if (session.status !== 'PAUSED') {
      if (session.gameId === 'G68' && session.status === 'ACTIVE') {
        await gamesRepository.restoreFourParticipant(sessionId, userId);
        emitSessionStateSync(session, [userId, peerId]);
      }
      return projectPublicSession(session);
    }
    const resumeRes = await gamesRepository.resumePausedSession(sessionId, userId);
    if (resumeRes.expired || resumeRes.wrongPlayer || !resumeRes.session) {
      return projectPublicSession(resumeRes.session ?? session);
    }
    if (resumeRes.session.gameId === 'G68' && resumeRes.session.status === 'ACTIVE') {
      await gamesRepository.restoreFourParticipant(sessionId, userId);
    }
    await gamesRepository.activateParticipantsForSession(sessionId);
    let resumed = resumeRes.session;
    if (resumed.gameId === 'G63') {
      startHockeyLoop(sessionId);
    } else if (resumed.gameId === 'G64') {
      startTowerLoop(sessionId);
    } else if (resumed.gameId === 'G65') {
      const d = resumed.stateData?.publicState?.duel as DuelState | undefined;
      const sched = Number(resumed.stateData?.privateDuel?.scheduledGoAtMs ?? Date.now() + generateDuelDelayMs());
      if (d?.phase === 'WAITING_GO') {
        scheduleDuelGo(sessionId, d.roundId, sched);
      }
    } else if (resumed.gameId === 'G66') {
      const dr = resumed.stateData?.publicState?.draw as DrawPublicState | undefined;
      if (dr?.phase === 'DRAWING' && dr.turnEndsAtMs) {
        scheduleDrawTimeout(sessionId, dr.turnId, dr.turnEndsAtMs);
      }
    }
    emitSessionStateSync(resumed, [userId, peerId]);
    return projectPublicSession(resumed);
  },

  async handleMatchTerminated(
    matchId: string,
    reason: 'USER_BLOCKED' | 'MATCH_UNMATCHED'
  ): Promise<void> {
    const abandoned = await gamesRepository.abandonActiveSessionsForMatch(matchId);
    const match = await matchesRepository.findById(matchId);
    const users = match?.users ?? [];
    for (const s of abandoned) {
      stopHockeyLoop(s.id);
      stopTowerLoop(s.id);
      cancelDuelTimers(s.id);
      cancelDrawTimers(s.id);
      const payload = {
        sessionId: s.id,
        reason,
        finalSummary: { reason, endedAt: new Date().toISOString() },
      };
      emitToGameRoom(s.id, 'game:ended', payload);
      for (const uid of users) {
        emitToUser(uid, 'game:ended', payload);
      }
      if (users.length > 0) {
        evictUsersFromGameRoom(users, s.id);
      }
    }
  },
};