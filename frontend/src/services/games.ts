import { apiRequest } from './apiClient';

export interface GameCatalogItem {
  id: string;
  gameId: string;
  title: string;
  category: 'ICEBREAKER' | 'TRIVIA' | 'PSYCHOLOGY' | 'ADVENTURE' | 'CREATIVE' | 'COOP';
  description: string;
  minParticipants: number;
  maxParticipants: number;
  estimatedDurationMinutes: number;
  isActive: boolean;
  config?: {
    kind?: 'GAME' | 'EXPERIENCE';
    syncMode?: 'REALTIME' | 'TURN_BASED' | 'ASYNC';
    storyRange?: string;
    accessibilityNotes?: string;
    safetyNotes?: string;
  };
}

export interface GameInvitationRecord {
  id: string;
  gameId: string;
  matchId: string;
  inviterId: string;
  inviteeId: string;
  mode: 'LIVE' | 'ASYNC';
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';
  sessionId?: string | null;
  expiresAt: string;
  respondedAt?: string | null;
  createdAt?: string;
}

export interface GameSessionRecord {
  id: string;
  gameId: string;
  matchId: string;
  hostId: string;
  invitationId?: string | null;
  mode: 'LIVE' | 'ASYNC';
  status: 'WAITING' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED';
  currentRound: number;
  maxRounds: number;
  seq: number;
  publicState: Record<string, unknown>;
  disconnectedUserId?: string | null;
  graceEndsAt?: string | null;
  winnerId?: string | null;
  finalSummary?: Record<string, unknown> | null;
  rematchSessionId?: string | null;
  rematchVotes?: Record<string, boolean>;
  sharedHighlight?: { text: string; savedAt: string; users: string[] } | null;
  highlightConsentByUser?: Record<string, boolean>;
  startedAt?: string;
  endedAt?: string;
  expiresAt?: string | null;
}

export interface GameParticipantRecord {
  id: string;
  sessionId: string;
  userId: string;
  role: 'HOST' | 'PLAYER' | 'SPECTATOR';
  status: 'JOINED' | 'READY' | 'PLAYING' | 'DISCONNECTED' | 'LEFT';
  score: number;
  lastActiveAt?: string;
}

export const gamesApi = {
  getCatalog() {
    return apiRequest<{ games: GameCatalogItem[] }>('/api/v1/games/catalog', {
      method: 'GET',
      authenticated: true,
    });
  },

  getCatalogGame(gameId: string) {
    return apiRequest<{ game: GameCatalogItem }>(
      `/api/v1/games/catalog/${encodeURIComponent(gameId)}`,
      {
        method: 'GET',
        authenticated: true,
      }
    );
  },

  getActiveRecovery() {
    return apiRequest<{
      sessions: GameSessionRecord[];
      invitations: GameInvitationRecord[];
    }>('/api/v1/games/active', {
      method: 'GET',
      authenticated: true,
    });
  },

  createInvitation(payload: {
    gameId: string;
    matchId: string;
    idempotencyKey?: string;
  }) {
    return apiRequest<{ invitation: GameInvitationRecord }>(
      '/api/v1/games/invitations',
      {
        method: 'POST',
        body: payload,
        authenticated: true,
      }
    );
  },

  getInvitation(invitationId: string) {
    return apiRequest<{ invitation: GameInvitationRecord }>(
      `/api/v1/games/invitations/${encodeURIComponent(invitationId)}`,
      {
        method: 'GET',
        authenticated: true,
      }
    );
  },

  respondInvitation(
    invitationId: string,
    action: 'ACCEPT' | 'DECLINE' | 'CANCEL'
  ) {
    return apiRequest<{
      invitation: GameInvitationRecord;
      session?: GameSessionRecord;
    }>(`/api/v1/games/invitations/${encodeURIComponent(invitationId)}/respond`, {
      method: 'POST',
      body: { action },
      authenticated: true,
    });
  },

  joinSession(sessionId: string) {
    return apiRequest<{
      session: GameSessionRecord;
      participant: GameParticipantRecord;
    }>(`/api/v1/games/${encodeURIComponent(sessionId)}/join`, {
      method: 'POST',
      body: {},
      authenticated: true,
    });
  },

  setReady(
    sessionId: string,
    ready = true,
    selectedPower?: 'REMOVE_PIECE' | 'BLOCK_COLUMN'
  ) {
    return apiRequest<{
      session: GameSessionRecord;
      participant: GameParticipantRecord;
      participants: GameParticipantRecord[];
    }>(`/api/v1/games/${encodeURIComponent(sessionId)}/ready`, {
      method: 'POST',
      body: {
        ready,
        ...(selectedPower ? { selectedPower } : {}),
      },
      authenticated: true,
    });
  },

  getSessionStatus(sessionId: string) {
    return apiRequest<{
      session: GameSessionRecord;
      publicState: Record<string, unknown>;
      privateState: Record<string, unknown>;
    }>(`/api/v1/games/${encodeURIComponent(sessionId)}`, {
      method: 'GET',
      authenticated: true,
    });
  },

  getParticipants(sessionId: string) {
    return apiRequest<GameParticipantRecord[]>(
      `/api/v1/games/${encodeURIComponent(sessionId)}/participants`,
      {
        method: 'GET',
        authenticated: true,
      }
    );
  },

  makeMove(
    sessionId: string,
    payload: {
      actionId: string;
      expectedSeq: number;
      moveType?: string;
      moveData?: Record<string, unknown>;
    }
  ) {
    return apiRequest<{
      session: GameSessionRecord;
      seq: number;
      state: Record<string, unknown>;
    }>(`/api/v1/games/${encodeURIComponent(sessionId)}/make-move`, {
      method: 'POST',
      body: payload,
      authenticated: true,
    });
  },

  leaveSession(sessionId: string) {
    return apiRequest<{ session: GameSessionRecord }>(
      `/api/v1/games/${encodeURIComponent(sessionId)}/leave`,
      {
        method: 'POST',
        body: {},
        authenticated: true,
      }
    );
  },

  pauseSession(sessionId: string) {
    return apiRequest<{ session: GameSessionRecord }>(
      `/api/v1/games/${encodeURIComponent(sessionId)}/pause`,
      {
        method: 'POST',
        body: {},
        authenticated: true,
      }
    );
  },

  resumeSession(sessionId: string) {
    return apiRequest<{ session: GameSessionRecord }>(
      `/api/v1/games/${encodeURIComponent(sessionId)}/resume`,
      {
        method: 'POST',
        body: {},
        authenticated: true,
      }
    );
  },

  completeSession(
    sessionId: string,
    payload: {
      reason?: 'COMPLETED' | 'TIME_UP';
    } = {}
  ) {
    return apiRequest<{ session: GameSessionRecord }>(
      `/api/v1/games/${encodeURIComponent(sessionId)}/complete`,
      {
        method: 'POST',
        body: payload,
        authenticated: true,
      }
    );
  },

  rematchSession(sessionId: string, accept: boolean) {
    return apiRequest<{
      rematchStatus: 'PENDING' | 'DECLINED' | 'CREATED';
      newSession?: GameSessionRecord;
    }>(`/api/v1/games/${encodeURIComponent(sessionId)}/rematch`, {
      method: 'POST',
      body: { accept },
      authenticated: true,
    });
  },

  recordHighlightConsent(
    sessionId: string,
    payload: { consent: boolean; highlightText?: string }
  ) {
    return apiRequest<{ session: GameSessionRecord; sharedSaved: boolean }>(
      `/api/v1/games/${encodeURIComponent(sessionId)}/highlight-consent`,
      {
        method: 'POST',
        body: payload,
        authenticated: true,
      }
    );
  },

  sendPostMatchReaction(
    sessionId: string,
    payload: { reactionId: string; label: string }
  ) {
    return apiRequest<{
      session: GameSessionRecord;
      reaction: { userId: string; reactionId: string; label: string; sentAt: string };
    }>(`/api/v1/games/${encodeURIComponent(sessionId)}/reaction`, {
      method: 'POST',
      body: payload,
      authenticated: true,
    });
  },

  reportUnsafeClue(payload: {
    sessionId?: string;
    matchId?: string;
    clueText: string;
    reason?: string;
  }) {
    return apiRequest<{
      reported: boolean;
      reportId: string;
      blocked: boolean;
      flags: string[];
      recoveryActions: string[];
    }>('/api/v1/quests/unsafe-clue/report', {
      method: 'POST',
      body: payload,
      authenticated: true,
    });
  },

  recoverUnsafeClue(payload: {
    sessionId?: string;
    matchId?: string;
    action: 'REPLACE' | 'ACCESSIBLE_ALTERNATIVE' | 'WITHDRAW' | 'STOP_GAME';
    replacementClue?: string;
  }) {
    return apiRequest<{
      action: string;
      recovered: boolean;
      accessibleMode?: boolean;
      clueText?: string;
      session?: GameSessionRecord;
    }>('/api/v1/quests/unsafe-clue/recover', {
      method: 'POST',
      body: payload,
      authenticated: true,
    });
  },
};
