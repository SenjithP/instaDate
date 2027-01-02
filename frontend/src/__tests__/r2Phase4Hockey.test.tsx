/// <reference types="jest" />
import React from 'react';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/react-native';

afterEach(() => {
  cleanup();
});

jest.setTimeout(15000);

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ sessionId: 'session-g63' }),
  useFocusEffect: (cb: () => void) => {
    cb();
  },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

let mockUserId = 'host-1';
jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: mockUserId, name: 'Player' }, isAuthenticated: true }),
}));

jest.mock('../services/socketClient', () => ({
  getConnectedSocket: async () => ({ emit: jest.fn(), on: jest.fn(), off: jest.fn() }),
}));

const mockHockeyPublicState = {
  hockey: {
    gameId: 'G63' as const,
    targetGoals: 5,
    phase: 'PLAYING' as const,
    countdownEndsAt: null,
    serveToUserId: 'host-1',
    hostId: 'host-1',
    guestId: 'guest-2',
    scores: { 'host-1': 2, 'guest-2': 1 },
    paddles: {
      'host-1': { x: 0.5, y: 0.85 },
      'guest-2': { x: 0.5, y: 0.15 },
    },
    puck: { x: 0.5, y: 0.5, vx: 0.01, vy: 0.01 },
    tick: 3,
  },
};

const mockSession = {
  id: 'session-g63',
  gameId: 'G63',
  matchId: 'match-1',
  hostId: 'host-1',
  mode: 'LIVE',
  status: 'WAITING',
  currentRound: 1,
  maxRounds: 5,
  seq: 0,
  publicState: mockHockeyPublicState,
};

jest.mock('../services/games', () => ({
  gamesApi: {
    joinSession: jest.fn(async () => ({ session: mockSession })),
    getParticipants: jest.fn(async () => [
      { id: 'p1', sessionId: 'session-g63', userId: 'host-1', role: 'HOST', status: 'JOINED', score: 0 },
      { id: 'p2', sessionId: 'session-g63', userId: 'guest-2', role: 'PLAYER', status: 'JOINED', score: 0 },
    ]),
    setReady: jest.fn(async () => ({ session: { ...mockSession, status: 'ACTIVE' }, participants: [] })),
    leaveSession: jest.fn(async () => ({ session: { ...mockSession, status: 'ABANDONED' } })),
    getSessionStatus: jest.fn(async () => ({
      session: {
        ...mockSession,
        status: 'COMPLETED',
        winnerId: 'host-1',
        finalSummary: { reason: 'COMPLETED', scores: { 'host-1': 5, 'guest-2': 3 } },
      },
      publicState: mockHockeyPublicState,
      privateState: {},
    })),
    requestRematch: jest.fn(async () => ({ rematchStatus: 'PENDING' })),
    saveHighlightConsent: jest.fn(async () => ({ session: mockSession, sharedSaved: false })),
    sendPostMatchReaction: jest.fn(async () => ({
      session: {
        ...mockSession,
        status: 'COMPLETED',
        winnerId: 'host-1',
        finalSummary: { reason: 'COMPLETED', scores: { 'host-1': 5, 'guest-2': 3 } },
        publicState: {
          ...mockHockeyPublicState,
          postMatchReactions: [
            { userId: 'host-1', reactionId: 'gg', label: 'GG! ✨', sentAt: new Date().toISOString() },
          ],
        },
      },
      reaction: { userId: 'host-1', reactionId: 'gg', label: 'GG! ✨', sentAt: new Date().toISOString() },
    })),
  },
}));

import GameLobbyScreen from '../app/play/lobby/[sessionId]';
import GameResultScreen from '../app/play/result/[sessionId]';
import { HockeyWarmup } from '../components/games/hockey/HockeyWarmup';
import { HockeyRink } from '../components/games/hockey/HockeyRink';

describe('Release 2 Phase 4 — Neon Air Hockey Frontend (G63)', () => {
  it('renders HockeyWarmup in lobby with accessible controls and no score impact', async () => {
    const lobby = await render(<GameLobbyScreen />);
    await waitFor(() => expect(lobby.getByTestId('hockey-warmup')).toBeTruthy());
    expect(lobby.getByLabelText('Move warm-up paddle left')).toBeTruthy();

    const warmup = await render(<HockeyWarmup />);
    fireEvent.press(warmup.getByLabelText('Move warm-up paddle right'));
    expect(warmup.getByText(/Does not affect match score/)).toBeTruthy();
  });

  it('renders HockeyRink with perspective, goals, paddles, and accessible controls', async () => {
    const onMove = jest.fn();
    const onNudge = jest.fn();

    const rink = await render(
      <HockeyRink
        hockey={mockHockeyPublicState.hockey}
        isFrozen={false}
        countdownSeconds={0}
        myScore={2}
        opponentScore={1}
        myScreenPaddle={{ x: 0.5, y: 0.85 }}
        opponentScreenPaddle={{ x: 0.5, y: 0.15 }}
        screenPuck={{ x: 0.5, y: 0.5 }}
        latestReactionLabel="Wave 👋"
        onMoveScreenPaddle={onMove}
        onNudgeScreenPaddle={onNudge}
      />
    );

    expect(rink.getByTestId('hockey-rink')).toBeTruthy();
    expect(rink.getByTestId('hockey-live-reaction')).toBeTruthy();
    expect(rink.getByText('Wave 👋')).toBeTruthy();
    expect(rink.getByTestId('hockey-my-score').props.children).toBe(2);
    expect(rink.getByTestId('hockey-opponent-score').props.children).toBe(1);
    fireEvent.press(rink.getByLabelText('Move paddle left'));
    expect(onNudge).toHaveBeenCalledWith(-0.08, 0);
  });

  it('renders final hockey goals, winner, post-match reactions, Finish, rematch, and chat options on result screen', async () => {
    mockUserId = 'host-1';
    const result = await render(<GameResultScreen />);
    await waitFor(() => expect(result.getByTestId('final-scores-box')).toBeTruthy());
    expect(result.getByText('5 goals')).toBeTruthy();
    expect(result.getByText('3 goals')).toBeTruthy();
    expect(result.getByTestId('post-match-reactions')).toBeTruthy();
    expect(result.getByText('Finish')).toBeTruthy();
    expect(result.getByText('Rematch')).toBeTruthy();
    expect(result.getByText('Return to Chat')).toBeTruthy();
  });
});
