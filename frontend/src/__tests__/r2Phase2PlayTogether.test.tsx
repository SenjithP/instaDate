/// <reference types="jest" />
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

jest.setTimeout(15000);

jest.mock('expo-router', () => ({
  useFocusEffect: (callback: () => void) =>
    jest.requireActual('react').useEffect(callback, [callback]),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({
    gameId: 'G63',
    invitationId: 'inv-1',
    sessionId: 'sess-1',
    matchId: 'match-1',
  }),
}));

const {
  router: { push: mockPush, replace: mockReplace },
} = jest.requireMock('expo-router') as {
  router: { push: jest.Mock; replace: jest.Mock; back: jest.Mock };
};

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', name: 'Player One' },
    isAuthenticated: true,
  }),
}));

jest.mock('../services/socketClient', () => ({
  getConnectedSocket: async () => ({
    emit: jest.fn(),
    on: jest.fn(),
    off: jest.fn(),
  }),
}));

jest.mock('../services/datingApi', () => ({
  datingApi: {
    getMatches: async () => ({
      activeMatches: [
        {
          id: 'match-1',
          status: 'ACTIVE',
          createdAt: new Date().toISOString(),
          peer: {
            id: 'user-2',
            name: 'Alex',
            age: 26,
            isPhotoVerified: true,
            primaryPhotoUrl: null,
            city: 'Bengaluru',
          },
        },
      ],
      confirmedDates: [],
    }),
    blockUser: jest.fn(async () => ({ blocked: true })),
  },
}));

jest.mock('../services/games', () => ({
  gamesApi: {
    getCatalog: jest.fn(async () => ({
      games: [
        {
          id: 'G63',
          gameId: 'G63',
          title: 'Neon Air Hockey',
          category: 'ICEBREAKER',
          description: 'Fast air hockey.',
          minParticipants: 2,
          maxParticipants: 2,
          estimatedDurationMinutes: 5,
          isActive: true,
          config: { kind: 'GAME', syncMode: 'REALTIME' },
        },
      ],
    })),
    getCatalogGame: jest.fn(async () => ({
      game: {
        id: 'G63',
        gameId: 'G63',
        title: 'Neon Air Hockey',
        category: 'ICEBREAKER',
        description: 'Fast air hockey.',
        minParticipants: 2,
        maxParticipants: 2,
        estimatedDurationMinutes: 5,
        isActive: true,
        config: { kind: 'GAME', syncMode: 'REALTIME' },
      },
    })),
    getActiveRecovery: jest.fn(async () => ({ sessions: [], invitations: [] })),
    createInvitation: jest.fn(async () => ({
      invitation: {
        id: 'inv-1',
        gameId: 'G63',
        matchId: 'match-1',
        inviterId: 'user-1',
        inviteeId: 'user-2',
        mode: 'LIVE',
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
      },
    })),
    getInvitation: jest.fn(async () => ({
      invitation: {
        id: 'inv-1',
        gameId: 'G63',
        matchId: 'match-1',
        inviterId: 'user-2',
        inviteeId: 'user-1',
        mode: 'LIVE',
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
      },
    })),
    respondInvitation: jest.fn(async () => ({
      invitation: {
        id: 'inv-1',
        gameId: 'G63',
        matchId: 'match-1',
        inviterId: 'user-2',
        inviteeId: 'user-1',
        mode: 'LIVE',
        status: 'ACCEPTED',
        sessionId: 'sess-1',
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
      },
      session: {
        id: 'sess-1',
        gameId: 'G63',
        matchId: 'match-1',
        hostId: 'user-2',
        mode: 'LIVE',
        status: 'WAITING',
        currentRound: 1,
        maxRounds: 5,
        seq: 0,
        publicState: {},
      },
    })),
    joinSession: jest.fn(async () => ({
      session: {
        id: 'sess-1',
        gameId: 'G63',
        matchId: 'match-1',
        hostId: 'user-2',
        mode: 'LIVE',
        status: 'WAITING',
        currentRound: 1,
        maxRounds: 5,
        seq: 0,
        publicState: {},
      },
      participant: {
        id: 'p-1',
        sessionId: 'sess-1',
        userId: 'user-1',
        role: 'PLAYER',
        status: 'JOINED',
        score: 0,
      },
    })),
    getParticipants: jest.fn(async () => [
      {
        id: 'p-1',
        sessionId: 'sess-1',
        userId: 'user-1',
        role: 'PLAYER',
        status: 'JOINED',
        score: 0,
      },
      {
        id: 'p-2',
        sessionId: 'sess-1',
        userId: 'user-2',
        role: 'HOST',
        status: 'JOINED',
        score: 0,
      },
    ]),
    setReady: jest.fn(async () => ({
      session: {
        id: 'sess-1',
        gameId: 'G63',
        matchId: 'match-1',
        hostId: 'user-2',
        mode: 'LIVE',
        status: 'ACTIVE',
        currentRound: 1,
        maxRounds: 5,
        seq: 0,
        publicState: {},
      },
      participant: {
        id: 'p-1',
        sessionId: 'sess-1',
        userId: 'user-1',
        role: 'PLAYER',
        status: 'PLAYING',
        score: 0,
      },
      participants: [],
    })),
    getSessionStatus: jest.fn(async () => ({
      session: {
        id: 'sess-1',
        gameId: 'G63',
        matchId: 'match-1',
        hostId: 'user-2',
        mode: 'LIVE',
        status: 'ACTIVE',
        currentRound: 1,
        maxRounds: 5,
        seq: 0,
        publicState: {},
      },
      publicState: {},
      privateState: {},
    })),
    makeMove: jest.fn(async () => ({
      session: {
        id: 'sess-1',
        gameId: 'G63',
        matchId: 'match-1',
        hostId: 'user-2',
        mode: 'LIVE',
        status: 'ACTIVE',
        currentRound: 1,
        maxRounds: 5,
        seq: 1,
        publicState: { lastMoveType: 'ROUND_PING' },
      },
      seq: 1,
      state: { lastMoveType: 'ROUND_PING' },
    })),
    leaveSession: jest.fn(async () => ({
      session: { id: 'sess-1', matchId: 'match-1', status: 'ABANDONED' },
    })),
    pauseSession: jest.fn(async () => ({
      session: { id: 'sess-1', matchId: 'match-1', status: 'PAUSED' },
    })),
    resumeSession: jest.fn(async () => ({
      session: { id: 'sess-1', matchId: 'match-1', status: 'ACTIVE' },
    })),
    completeSession: jest.fn(async () => ({
      session: {
        id: 'sess-1',
        gameId: 'G63',
        matchId: 'match-1',
        status: 'COMPLETED',
        winnerId: null,
        finalSummary: { reason: 'COMPLETED', scores: {} },
      },
    })),
    rematchSession: jest.fn(async () => ({ rematchStatus: 'PENDING' })),
    recordHighlightConsent: jest.fn(async () => ({
      session: { id: 'sess-1', gameId: 'G63', matchId: 'match-1', status: 'COMPLETED' },
      sharedSaved: false,
    })),
    reportUnsafeClue: jest.fn(async () => ({
      reported: true,
      reportId: 'rep-1',
      blocked: true,
      flags: ['PERSON_TRACKING'],
      recoveryActions: ['REPORT', 'REPLACE', 'STOP_GAME', 'ACCESSIBLE_ALTERNATIVE'],
    })),
    recoverUnsafeClue: jest.fn(async () => ({
      action: 'ACCESSIBLE_ALTERNATIVE',
      recovered: true,
      accessibleMode: true,
      clueText: 'Public landmark prompt',
    })),
  },
}));

const { gamesApi: mockGamesApi } = jest.requireMock('../services/games') as {
  gamesApi: {
    createInvitation: jest.Mock;
    getInvitation: jest.Mock;
    joinSession: jest.Mock;
    getSessionStatus: jest.Mock;
    completeSession: jest.Mock;
    rematchSession: jest.Mock;
    setReady: jest.Mock;
    leaveSession: jest.Mock;
    reportUnsafeClue: jest.Mock;
    recoverUnsafeClue: jest.Mock;
  };
};

import PlayHomeScreen from '../app/play/index';
import GameDetailsScreen from '../app/play/details/[gameId]';
import GameInvitationScreen from '../app/play/invitation/[invitationId]';
import GameLobbyScreen from '../app/play/lobby/[sessionId]';
import LiveGameSessionScreen from '../app/play/session/[sessionId]';
import GamePausedScreen from '../app/play/paused/[sessionId]';
import InviteDeclinedScreen from '../app/play/declined';
import UnsafeClueScreen from '../app/play/unsafe-clue';
import SwitchToNormalDateScreen from '../app/play/switch-to-date';
import GameResultScreen from '../app/play/result/[sessionId]';
import { GameInvitationCard } from '../components/games/GameInvitationCard';
import { PlayTogetherSheet } from '../components/games/PlayTogetherSheet';

describe('Release 2 Phase 2 — Frontend Screens & Accessibility', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders Play Hub and Game Details with match selection and invite', async () => {
    const home = await render(<PlayHomeScreen />);
    await waitFor(() => expect(home.getByText('Neon Air Hockey')).toBeTruthy());

    const details = await render(<GameDetailsScreen />);
    await waitFor(() => expect(details.getByText('Alex')).toBeTruthy());
    await fireEvent.press(details.getByText('Alex'));
    await fireEvent.press(details.getByText('Send Game Invitation'));
    await waitFor(() => expect(mockGamesApi.createInvitation).toHaveBeenCalled());
  });

  it('renders Invitation, Lobby, Live Session, Paused, Recovery, and Result screens', async () => {
    const invite = await render(<GameInvitationScreen />);
    await waitFor(() =>
      expect(invite.getByText('Accept & Enter Lobby')).toBeTruthy()
    );

    const lobby = await render(<GameLobbyScreen />);
    await waitFor(() => expect(lobby.getByText("I'm Ready")).toBeTruthy());
    await fireEvent.press(lobby.getByText("I'm Ready"));
    await waitFor(() => expect(mockGamesApi.setReady).toHaveBeenCalled());

    const session = await render(<LiveGameSessionScreen />);
    await waitFor(() =>
      expect(session.getByText('Live Session Connected')).toBeTruthy()
    );
    expect(session.getByText('Pause')).toBeTruthy();
    expect(session.getByText('Wave 👋')).toBeTruthy();
    expect(session.queryByText('Send Synced Move')).toBeNull();

    const paused = await render(<GamePausedScreen />);
    await waitFor(() => expect(paused.getByText('Game Paused')).toBeTruthy());

    const declined = await render(<InviteDeclinedScreen />);
    expect(declined.getByText('Return to Normal Chat')).toBeTruthy();

    const unsafe = await render(<UnsafeClueScreen />);
    expect(unsafe.getByText('Report Unsafe Clue')).toBeTruthy();
    expect(unsafe.getByText('Submit Safe Replacement Clue')).toBeTruthy();
    expect(unsafe.getByText('Use Accessible Alternative')).toBeTruthy();
    await fireEvent.press(unsafe.getByText('Report Unsafe Clue'));
    await waitFor(() =>
      expect(unsafe.getByText('Moderation report saved (Ref #rep-1).')).toBeTruthy()
    );

    mockGamesApi.leaveSession.mockRejectedValueOnce(new Error('Network timeout'));
    const switchDate = await render(<SwitchToNormalDateScreen />);
    expect(switchDate.getByText('Review Date Plan')).toBeTruthy();
    await fireEvent.press(switchDate.getByText('Review Date Plan'));
    await waitFor(() =>
      expect(
        switchDate.getByText('Retry End Game & Open Date Planner')
      ).toBeTruthy()
    );
    expect(mockReplace).not.toHaveBeenCalledWith(
      expect.stringContaining('/plan-date')
    );

    const result = await render(<GameResultScreen />);
    await waitFor(() => expect(result.getByText('Rematch')).toBeTruthy());
    expect(result.getByText("It's a Draw!")).toBeTruthy();
    expect(result.queryByText(/Summary: \{/)).toBeNull();

    const sheet = await render(
      <PlayTogetherSheet
        visible={true}
        matchId="match-1"
        onClose={jest.fn()}
      />
    );
    await waitFor(() => expect(sheet.getByText('Neon Air Hockey')).toBeTruthy());
    await fireEvent.press(sheet.getByText('Neon Air Hockey'));
    expect(mockPush).toHaveBeenCalledWith(
      '/play/details/G63?matchId=match-1'
    );

    const card = await render(
      <GameInvitationCard
        invitation={{
          id: 'inv-1',
          gameId: 'G63',
          matchId: 'match-1',
          inviterId: 'user-2',
          inviteeId: 'user-1',
          mode: 'LIVE',
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        }}
        currentUserId="user-1"
        onRespond={jest.fn()}
      />
    );
    expect(card.getByText('Accept')).toBeTruthy();
  });

  it('renders recoverable error states on invitation, lobby, result, manual pause, and rematch decline', async () => {
    mockGamesApi.getInvitation.mockRejectedValueOnce(new Error('Invite expired'));
    const failedInvite = await render(<GameInvitationScreen />);
    await waitFor(() =>
      expect(failedInvite.getByText('Could Not Load Invitation')).toBeTruthy()
    );
    expect(failedInvite.getByText('Retry')).toBeTruthy();
    expect(failedInvite.getByText('Return to Chat')).toBeTruthy();

    mockGamesApi.joinSession.mockRejectedValueOnce(new Error('Lobby expired'));
    const failedLobby = await render(<GameLobbyScreen />);
    await waitFor(() =>
      expect(failedLobby.getByText('Could Not Join Lobby')).toBeTruthy()
    );
    expect(failedLobby.getByText('Retry')).toBeTruthy();

    mockGamesApi.getSessionStatus.mockRejectedValueOnce(
      new Error('Result unavailable')
    );
    const failedResult = await render(<GameResultScreen />);
    await waitFor(() =>
      expect(failedResult.getByText('Could Not Load Results')).toBeTruthy()
    );
    expect(failedResult.getByText('Retry')).toBeTruthy();

    // Manual pause (no graceEndsAt/disconnectedUserId) must NOT show disconnect countdown
    mockGamesApi.getSessionStatus.mockResolvedValueOnce({
      session: {
        id: 'sess-1',
        gameId: 'G63',
        matchId: 'match-1',
        hostId: 'user-2',
        mode: 'LIVE',
        status: 'PAUSED',
        currentRound: 1,
        maxRounds: 5,
        seq: 1,
        publicState: {},
        disconnectedUserId: null,
        graceEndsAt: null,
      },
      publicState: {},
      privateState: {},
    });
    const manualPaused = await render(<GamePausedScreen />);
    await waitFor(() =>
      expect(
        manualPaused.getByText(/Game paused manually/)
      ).toBeTruthy()
    );
    expect(manualPaused.queryByText(/Grace window remaining/)).toBeNull();

    // Pending rematch from opponent renders both Accept Rematch and Decline Rematch
    mockGamesApi.getSessionStatus.mockResolvedValueOnce({
      session: {
        id: 'sess-1',
        gameId: 'G63',
        matchId: 'match-1',
        hostId: 'user-2',
        mode: 'LIVE',
        status: 'COMPLETED',
        currentRound: 5,
        maxRounds: 5,
        seq: 5,
        publicState: {},
        rematchVotes: { 'user-2': true },
      },
      publicState: {},
      privateState: {},
    });
    const pendingRematchResult = await render(<GameResultScreen />);
    await waitFor(() =>
      expect(pendingRematchResult.getByText('Accept Rematch')).toBeTruthy()
    );
    expect(pendingRematchResult.getByText('Decline Rematch')).toBeTruthy();
    await fireEvent.press(pendingRematchResult.getByText('Decline Rematch'));
    await waitFor(() =>
      expect(mockGamesApi.rematchSession).toHaveBeenCalledWith('sess-1', false)
    );

    // Live session shows Complete & View Results only when authoritative serverEnded is true
    mockGamesApi.getSessionStatus.mockResolvedValueOnce({
      session: {
        id: 'sess-1',
        gameId: 'G63',
        matchId: 'match-1',
        hostId: 'user-2',
        mode: 'LIVE',
        status: 'ACTIVE',
        currentRound: 5,
        maxRounds: 5,
        seq: 5,
        publicState: { serverEnded: true },
      },
      publicState: { serverEnded: true },
      privateState: {},
    });
    const completedReadySession = await render(<LiveGameSessionScreen />);
    await waitFor(() =>
      expect(completedReadySession.getByText('Complete & View Results')).toBeTruthy()
    );
    await fireEvent.press(
      completedReadySession.getByText('Complete & View Results')
    );
    await waitFor(() =>
      expect(mockGamesApi.completeSession).toHaveBeenCalledWith('sess-1', {
        reason: 'COMPLETED',
      })
    );
  });
});
