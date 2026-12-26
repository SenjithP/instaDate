import { emitToUser } from '../../realtime/socket.js';
import { gamesRepository } from './games.repository.js';
import { userRepository } from '../users/user.repository.js';

export const gamesService = {
  async createGameSession(fromUserId: string, input: {
    matchId: string;
    status: string;
    currentRound: number;
    maxRounds: number;
    stateData: Record<string, any>;
  }): Promise<any> {
    // Verify user can create this game session
    const user = await userRepository.findById(fromUserId);
    if (!user) {
      throw new Error('User not found');
    }

    const session = await gamesRepository.createSession({
      gameId: 'game-module',
      matchId: input.matchId,
      hostId: fromUserId,
      status: input.status || 'WAITING',
      currentRound: input.currentRound ?? 1,
      maxRounds: input.maxRounds ?? 5,
      stateData: input.stateData ?? {},
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
    });

    emitToUser(fromUserId, 'game_session_created', {
      sessionId: session.id,
      gameId: session.gameId,
      matchId: session.matchId,
      hostId: session.hostId,
      status: session.status,
    });

    return session;
  },

  async joinGameSession(sessionId: string, userId: string): Promise<any> {
    // Verify session exists and can accept participants
    const session = await gamesRepository.getSession(sessionId);
    if (!session) {
      throw new Error('Game session not found');
    }

    if (session.status !== 'WAITING' && session.status !== 'ACTIVE') {
      throw new Error('Game session is not accepting participants');
    }

    // Check if user is already in this session
    const existingParticipant = await gamesRepository.getParticipantByUserId(
      sessionId,
      userId
    );
    if (existingParticipant) {
      throw new Error('User is already a participant in this game session');
    }

    const participant = await gamesRepository.addParticipant({
      sessionId,
      userId,
      role: 'PLAYER',
      status: 'JOINED',
    });

    emitToUser(userId, 'game_joined', {
      sessionId,
      participantId: participant.id,
      role: participant.role,
    });

    emitToUser(session.hostId, 'user_joined_game', {
      sessionId,
      userId,
      participantId: participant.id,
    });

    return participant;
  },

  async leaveGameSession(sessionId: string, userId: string): Promise<void> {
    const participant = await gamesRepository.getParticipantByUserId(sessionId, userId);
    if (!participant) {
      return; // Already left or not a participant
    }

    await gamesRepository.removeParticipant(participant.id);

    const session = await gamesRepository.getSession(sessionId);
    if (session) {
      emitToUser(session.hostId, 'user_left_game', {
        sessionId,
        userId,
      });
    }

    emitToUser(userId, 'game_left', {
      sessionId,
    });
  },

  async getSessionStatus(sessionId: string): Promise<any> {
    return await gamesRepository.getSession(sessionId);
  },

  async makeMove(sessionId: string, userId: string, input: {
    moveType: string;
    moveData: Record<string, any>;
  }): Promise<any> {
    const participant = await gamesRepository.getParticipantByUserId(sessionId, userId);
    if (!participant) {
      throw new Error('User is not a participant in this session');
    }

    if (participant.status !== 'PLAYING') {
      throw new Error('User is not currently playing');
    }

    // Update participant's last active time and score/data
    await gamesRepository.updateParticipantStatusByUser(sessionId, userId, 'PLAYING');

    // Emit move to other participants
    const session = await gamesRepository.getSession(sessionId);
    if (session) {
      emitToUser(session.hostId, 'opponent_move', {
        sessionId,
        userId,
        moveType: input.moveType,
        moveData: input.moveData,
      });
    }

    return { success: true, sessionId, moveType: input.moveType };
  },

  async answerQuestion(sessionId: string, userId: string, input: {
    questionId: string;
    answer: string;
    isCorrect: boolean;
  }): Promise<any> {
    const participant = await gamesRepository.getParticipantByUserId(sessionId, userId);
    if (!participant) {
      throw new Error('User is not a participant in this session');
    }

    // Update participant's answer data
    await gamesRepository.updateParticipantStatusByUser(sessionId, userId, 'PLAYING');

    // Update score if answer is correct
    const session = await gamesRepository.getSession(sessionId);
    if (session) {
      // Emit answer to other participants
      emitToUser(session.hostId, 'question_answered', {
        sessionId,
        userId,
        questionId: input.questionId,
        answer: input.answer,
        isCorrect: input.isCorrect,
      });
    }

    return { success: true, sessionId, questionId: input.questionId };
  },

  async getSessionParticipants(sessionId: string): Promise<any[]> {
    return await gamesRepository.findActiveParticipantsBySession(sessionId);
  },
};