/// <reference types="jest" />
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

jest.setTimeout(15000);

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({
    huntId: 'hunt-1',
    clueId: 'clue-1',
    matchId: 'match-1',
  }),
}));

jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: false }, jest.fn(async () => ({ granted: false }))],
}));

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true })),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', name: 'Explorer' }, isAuthenticated: true }),
}));

jest.mock('../services/socketClient', () => ({
  getConnectedSocket: async () => ({ emit: jest.fn(), on: jest.fn(), off: jest.fn() }),
}));

jest.mock('../services/datingApi', () => ({
  datingApi: {
    getMatches: async () => ({
      activeMatches: [{ id: 'match-1', status: 'ACTIVE', peer: { id: 'u2', name: 'Sam' } }],
      confirmedDates: [],
    }),
  },
}));

const mockHunt = {
  id: 'hunt-1',
  matchId: 'match-1',
  initiatorId: 'u1',
  peerId: 'u2',
  roles: { u1: 'EXPLORER', u2: 'TREASURE' },
  myRole: 'EXPLORER',
  status: 'IN_PROGRESS',
  areaProposal: {
    venueName: 'Cubbon Park',
    boundaryDescription: 'Central lawn',
    scheduledWindow: 'Today 4pm-6pm',
    proposedBy: 'u1',
    updatedAt: new Date().toISOString(),
    approvals: { u1: true, u2: true },
  },
  finalMeetingPoint: {
    venueName: '',
    notes: '',
    consentByUser: {},
    revealed: false,
  },
  accessibleMode: false,
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  clues: [
    {
      id: 'clue-1',
      huntId: 'hunt-1',
      authorId: 'u2',
      order: 0,
      type: 'TEXT',
      clueText: 'Look near the fountain',
      publicLandmark: 'Fountain',
      moderationStatus: 'PUBLISHED',
      moderationFlags: [],
      isUnlocked: true,
      isCompleted: false,
    },
  ],
};

jest.mock('../services/quests', () => ({
  computeScheduledEndAtIso: jest.fn(() => undefined),
  questsApi: {
    createHunt: jest.fn(async () => ({ hunt: mockHunt })),
    listActiveHunts: jest.fn(async () => ({ hunts: [mockHunt] })),
    getHunt: jest.fn(async () => ({ hunt: mockHunt })),
    respondHunt: jest.fn(async () => ({ hunt: mockHunt })),
    proposeArea: jest.fn(async () => ({ hunt: mockHunt })),
    approveArea: jest.fn(async () => ({ hunt: mockHunt })),
    createClue: jest.fn(async () => ({ clue: mockHunt.clues[0], qrToken: 'THQR.1', accessibleCode: 'ABC123', safety: { safe: true, flags: [] }, hunt: mockHunt })),
    reviewClue: jest.fn(async () => ({ clue: mockHunt.clues[0], hunt: mockHunt })),
    getClueCredentials: jest.fn(async () => ({ qrToken: 'THQR.1', accessibleCode: 'ABC123' })),
    verifyCheckpoint: jest.fn(async () => ({ verified: true, duplicate: false, hunt: mockHunt })),
    consentFinalMeeting: jest.fn(async () => ({ revealed: false, hunt: mockHunt })),
    completeHunt: jest.fn(async () => ({ hunt: { ...mockHunt, status: 'COMPLETED' } })),
    withdrawHunt: jest.fn(async () => ({ hunt: { ...mockHunt, status: 'WITHDRAWN' } })),
  },
}));

import TreasureHuntSetupScreen from '../app/quest/setup';
import AreaAgreementScreen from '../app/quest/area-agreement';
import ClueEditorScreen from '../app/quest/clue-editor';
import ClueReviewScreen from '../app/quest/clue-review';
import HuntProgressScreen from '../app/quest/hunt-progress';
import CheckpointVerificationScreen from '../app/quest/checkpoint';
import FinalMeetingPointScreen from '../app/quest/final-meeting-point';
import QuestCompletionScreen from '../app/quest/complete';

describe('Release 2 Phase 3 — Treasure Hunt Frontend Screens (2.021–2.028)', () => {
  it('renders all 8 Treasure Hunt screens and withdrawal/recovery controls', async () => {
    const setup = await render(<TreasureHuntSetupScreen />);
    await waitFor(() => expect(setup.getByText('Start a Treasure Hunt')).toBeTruthy());

    const area = await render(<AreaAgreementScreen />);
    await waitFor(() => expect(area.getByText('Agree on Public Area')).toBeTruthy());
    expect(area.getByText('Stop / Withdraw Hunt')).toBeTruthy();

    const editor = await render(<ClueEditorScreen />);
    await waitFor(() => expect(editor.getByText('Create Public Clues')).toBeTruthy());
    expect(editor.getByText('Stop / Withdraw Hunt')).toBeTruthy();

    const review = await render(<ClueReviewScreen />);
    await waitFor(() =>
      expect(review.getByText('Photo Clue Safety Review')).toBeTruthy()
    );

    const { questsApi: mockedQuestsApi } = require('../services/quests');
    (mockedQuestsApi.getHunt as jest.Mock).mockResolvedValueOnce({
      hunt: { ...mockHunt, myRole: 'TREASURE' },
    });
    const treasureReview = await render(<ClueReviewScreen />);
    await waitFor(() =>
      expect(treasureReview.getByText('Review & Publish Clues')).toBeTruthy()
    );

    const progress = await render(<HuntProgressScreen />);
    await waitFor(() => expect(progress.getByText('Look near the fountain')).toBeTruthy());

    const checkpoint = await render(<CheckpointVerificationScreen />);
    expect(checkpoint.getByText('Verify Checkpoint')).toBeTruthy();
    expect(checkpoint.getByText('Scan QR with Camera')).toBeTruthy();

    const meeting = await render(<FinalMeetingPointScreen />);
    await waitFor(() =>
      expect(meeting.getByText('Mutual Meeting Point Reveal')).toBeTruthy()
    );

    const complete = await render(<QuestCompletionScreen />);
    await waitFor(() =>
      expect(complete.getByText('Finish Treasure Hunt')).toBeTruthy()
    );
    await fireEvent.press(complete.getByText('Finish Treasure Hunt'));
  });
});
