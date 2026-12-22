import React from 'react';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { Alert } from 'react-native';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import ChatOptionsRoute from '../src/app/chat-options';
import DateFeedbackRoute from '../src/app/date-feedback';
import DateHistoryRoute from '../src/app/date-history';
import ModerationAppealRoute from '../src/app/moderation-appeal';
import ReportBlockRoute from '../src/app/report-block';
import ReportStatusRoute from '../src/app/report-status';
import SafetyCenterRoute from '../src/app/safety-center';
import { DateFeedbackModal } from '../src/components/dates/DateFeedbackModal';
import { EvidenceUploader } from '../src/components/safety/EvidenceUploader';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../src/context/AuthContext';
import { datingApi } from '../src/services/datingApi';
import { proximityApi } from '../src/services/proximityApi';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('react-native-reanimated', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const RN = require('react-native');
  return {
    __esModule: true,
    default: {
      View: RN.View,
      Text: RN.Text,
      createAnimatedComponent: (c: unknown) => c,
    },
    Easing: {
      linear: () => 0,
      out: () => () => 0,
      inOut: () => () => 0,
      cubic: () => 0,
      quad: () => 0,
    },
    useSharedValue: (v: unknown) => {
      const sv = { value: v, set: (nv: unknown) => { sv.value = nv; }, get: () => sv.value };
      return sv;
    },
    useAnimatedStyle: () => ({}),
    useAnimatedProps: () => ({}),
    useReducedMotion: () => false,
    withTiming: (v: unknown) => v,
    withRepeat: (v: unknown) => v,
    withSequence: (v: unknown) => v,
    withDelay: (_d: unknown, v: unknown) => v,
    withSpring: (v: unknown) => v,
  };
});

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

jest.mock('../src/components/MediaPromptsBackground', () => ({
  MediaPromptsBackground: () => null,
}));

jest.mock('../src/components/ProfileBackground', () => ({
  ProfileBackground: () => null,
}));

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true })),
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
}));

jest.mock('../src/context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: () => ({ isConnected: true, isInternetReachable: true }),
}));

describe('Phase 14 — Safety, Moderation, Appeals, Private Feedback, Date History & Unmatch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-14a', displayName: 'Alice' },
      isAuthenticated: true,
    });
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  test('14.1: ReportBlockRoute shows accurate report-only confirmation without claiming Discover removal', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ targetUserId: 'peer-14b' });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const reportSpy = jest.spyOn(datingApi, 'reportUser').mockResolvedValue({
      id: 'rep-1',
      reported: true,
      targetUserId: 'peer-14b',
    });

    const view = await render(<ReportBlockRoute />);
    await fireEvent.press(view.getByText('Submit'));
    await waitFor(() => {
      expect(reportSpy).toHaveBeenCalledWith(
        expect.objectContaining({ targetUserId: 'peer-14b', reason: 'Fake profile' })
      );
      expect(alertSpy).toHaveBeenCalled();
    });
    const alertMessage = String(alertSpy.mock.calls[0]?.[1] ?? '');
    expect(alertMessage.toLowerCase()).not.toContain('discover');
    await view.unmount();
  });

  test('14.2: ChatOptionsRoute supports optional unmatch reason and preserves post-unmatch reporting', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({
      matchId: 'match-14',
      peerId: 'peer-14b',
      peerName: 'Bob',
    });
    jest.spyOn(datingApi, 'getMatches').mockResolvedValue({
      activeMatches: [{ id: 'match-14', peer: { id: 'peer-14b', name: 'Bob' } }],
      confirmedDates: [],
    } as never);
    jest.spyOn(datingApi, 'getSettings').mockResolvedValue({
      settings: { notifications: { mutedMatchIds: [] } },
    } as never);
    const unmatchSpy = jest.spyOn(proximityApi, 'unmatch').mockResolvedValue({
      unmatched: true,
      matchId: 'match-14',
      peerUserId: 'peer-14b',
      reason: 'Not compatible',
    });

    const view = await render(<ChatOptionsRoute />);
    await fireEvent.press(view.getByTestId('chat-options-unmatch-btn'));
    await fireEvent.changeText(view.getByTestId('chat-options-unmatch-reason-input'), 'Not compatible');
    await fireEvent.press(view.getByTestId('chat-options-confirm-btn'));

    await waitFor(() => {
      expect(unmatchSpy).toHaveBeenCalledWith('match-14', 'Not compatible');
      expect(view.getByTestId('chat-options-unmatched-state')).toBeTruthy();
      expect(view.getByTestId('chat-options-post-unmatch-report-btn')).toBeTruthy();
    });
    await view.unmount();
  });

  test('14.3: DateFeedbackModal starts unselected, distinguishes Maybe vs No, and retains answers + Retry on failure', async () => {
    const onClose = jest.fn();
    const fbSpy = jest
      .spyOn(datingApi, 'submitDateFeedback')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ recorded: true });

    const view = await render(
      <DateFeedbackModal visible={true} dateId="date-14m" onClose={onClose} />
    );

    // Nothing preselected -> submit does not fire
    await fireEvent.press(view.getByText('Submit'));
    expect(fbSpy).not.toHaveBeenCalled();

    // Select Maybe + Respectful No -> first submit fails, modal stays open with Retry
    await fireEvent.press(view.getByText('Maybe'));
    await fireEvent.press(view.getAllByText('No')[1]!);
    await fireEvent.press(view.getByText('Submit'));

    await waitFor(() => {
      expect(fbSpy).toHaveBeenCalledWith(
        'date-14m',
        expect.objectContaining({ meetAgain: 'MAYBE', respectful: false })
      );
      expect(view.getByTestId('date-feedback-modal-error')).toBeTruthy();
    });
    expect(onClose).not.toHaveBeenCalled();

    // Retry succeeds and closes
    await fireEvent.press(view.getByText('Retry'));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    await view.unmount();
  });

  test('14.4: ReportStatusRoute, ModerationAppealRoute, DateHistoryRoute, and DateFeedbackRoute render and submit cleanly', async () => {
    jest.spyOn(datingApi, 'getMySafetyReports').mockResolvedValue([
      {
        id: 'rep-14a',
        reportedUserId: 'peer-14b',
        reason: 'Unsafe',
        evidenceUrls: [],
        status: 'UNDER_REVIEW',
        reviewStartedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);
    const rsView = await render(<ReportStatusRoute />);
    await waitFor(() => {
      expect(rsView.getByTestId('report-status-card-rep-14a')).toBeTruthy();
      expect(rsView.getByText('Under Review')).toBeTruthy();
    });
    await fireEvent.press(rsView.getByTestId('report-status-view-rep-14a'));
    await waitFor(() => {
      expect(rsView.getByTestId('report-status-timeline-rep-14a')).toBeTruthy();
      expect(rsView.getByText(/Resolved: Pending/)).toBeTruthy();
    });
    await rsView.unmount();

    jest.spyOn(datingApi, 'getModerationActions').mockResolvedValue([
      {
        reportId: 'rep-mod-1',
        status: 'RESOLVED',
        moderationDecision: 'WARNING_ISSUED',
        publicExplanation: 'Policy reminder',
        appealable: true,
        reviewedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      },
    ]);
    jest.spyOn(datingApi, 'getMyAppeals').mockResolvedValue([]);
    const appealSpy = jest.spyOn(datingApi, 'submitModerationAppeal').mockResolvedValue({
      id: 'app-14',
      reportId: 'rep-mod-1',
      status: 'SUBMITTED',
      reason: 'False alarm',
      evidenceUrls: [],
      createdAt: new Date().toISOString(),
    });
    const maView = await render(<ModerationAppealRoute />);
    await waitFor(() => {
      expect(maView.getByTestId('appeal-decision-rep-mod-1')).toBeTruthy();
    });
    await fireEvent.changeText(maView.getByTestId('moderation-appeal-reason-input'), 'False alarm');
    await fireEvent.press(maView.getByTestId('moderation-appeal-submit-btn'));
    await waitFor(() => {
      expect(appealSpy).toHaveBeenCalledWith(
        expect.objectContaining({ reportId: 'rep-mod-1', reason: 'False alarm' })
      );
    });
    await maView.unmount();

    jest.spyOn(datingApi, 'getDateHistory').mockResolvedValue([
      {
        planId: 'plan-14h',
        dateId: 'date-14h',
        matchId: 'match-14h',
        matchStatus: 'UNMATCHED',
        peerUserId: 'peer-14b',
        peerName: 'Bob',
        spotName: 'Tea Garden',
        activity: 'Tea',
        budgetTier: '$',
        scheduledFor: new Date().toISOString(),
        scheduledTime: new Date().toISOString(),
        status: 'COMPLETED',
        myFeedbackSubmitted: false,
        canLeaveFeedback: true,
        canReport: true,
      },
    ]);
    const dhView = await render(<DateHistoryRoute />);
    await waitFor(() => {
      expect(dhView.getByTestId('date-history-card-plan-14h')).toBeTruthy();
      expect(dhView.getByTestId('date-history-feedback-plan-14h')).toBeTruthy();
      expect(dhView.getByTestId('date-history-report-plan-14h')).toBeTruthy();
    });
    await dhView.unmount();

    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'date-14h', peerName: 'Bob' });
    const fbSpy = jest.spyOn(datingApi, 'submitDateFeedback').mockResolvedValue({ recorded: true });
    const dfView = await render(<DateFeedbackRoute />);
    await fireEvent.press(dfView.getByTestId('date-feedback-meet-again-MAYBE'));
    await fireEvent.press(dfView.getByTestId('date-feedback-respectful-no'));
    await fireEvent.press(dfView.getByText('Submit Feedback'));
    await waitFor(() => {
      expect(fbSpy).toHaveBeenCalledWith(
        'date-14h',
        expect.objectContaining({ meetAgain: 'MAYBE', respectful: false })
      );
    });
    await dfView.unmount();
  });

  test('14.4: Private feedback and report drafts are isolated per authenticated user', async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ dateId: 'shared-date-1', peerName: 'Peer' });
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-14a', displayName: 'Alice' },
      isAuthenticated: true,
    });
    const aliceView = await render(<DateFeedbackRoute />);
    await fireEvent.press(aliceView.getByTestId('date-feedback-meet-again-YES'));
    await aliceView.unmount();

    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'user-14b', displayName: 'Bob' },
      isAuthenticated: true,
    });
    const bobView = await render(<DateFeedbackRoute />);
    await waitFor(() => {
      expect(bobView.getByTestId('date-feedback-meet-again-YES')).toBeTruthy();
    });
    // Bob's submit button remains disabled because Alice's draft is isolated to user-14a
    const fbSpy = jest.spyOn(datingApi, 'submitDateFeedback').mockResolvedValue({ recorded: true });
    await fireEvent.press(bobView.getByText('Submit Feedback'));
    expect(fbSpy).not.toHaveBeenCalled();
    await bobView.unmount();
  });

  test('14.5: Appeal decision switching, Safety Center target switching, and failed evidence upload guard', async () => {
    // 1. ModerationAppealRoute isolates drafts per decision
    jest.spyOn(datingApi, 'getModerationActions').mockResolvedValue([
      {
        reportId: 'rep-dec-1',
        status: 'RESOLVED',
        moderationDecision: 'WARNING_ISSUED',
        publicExplanation: 'First warning',
        appealable: true,
        reviewedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      },
      {
        reportId: 'rep-dec-2',
        status: 'RESOLVED',
        moderationDecision: 'CONTENT_REMOVED',
        publicExplanation: 'Content removed',
        appealable: true,
        reviewedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      },
    ]);
    jest.spyOn(datingApi, 'getMyAppeals').mockResolvedValue([]);
    const maView = await render(<ModerationAppealRoute />);
    await waitFor(() => {
      expect(maView.getByTestId('appeal-decision-rep-dec-1')).toBeTruthy();
    });
    await fireEvent.changeText(maView.getByTestId('moderation-appeal-reason-input'), 'Draft for first decision');
    await fireEvent.press(maView.getByTestId('appeal-decision-rep-dec-2'));
    await waitFor(() => {
      expect(maView.getByTestId('moderation-appeal-reason-input').props.value).toBe('');
    });
    await maView.unmount();

    // 2. ReportBlockRoute blocks submission on failed evidence upload until discarded
    (useLocalSearchParams as jest.Mock).mockReturnValue({ targetUserId: 'peer-fail-1' });
    jest.spyOn(ImagePicker, 'launchImageLibraryAsync').mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///tmp/bad.jpg', mimeType: 'image/jpeg', fileName: 'bad.jpg' }],
    } as never);
    jest.spyOn(datingApi, 'getEvidenceUploadSignature').mockRejectedValueOnce(new Error('Upload network error'));
    const reportSpy = jest.spyOn(datingApi, 'reportUser').mockResolvedValue({
      id: 'rep-ok',
      reported: true,
      targetUserId: 'peer-fail-1',
    });
    const rbView = await render(<ReportBlockRoute />);
    await fireEvent.press(rbView.getByTestId('report-block-evidence-attach-btn'));
    await waitFor(() => {
      expect(rbView.getByTestId('report-block-evidence-discard-failed-btn')).toBeTruthy();
    });
    await fireEvent.press(rbView.getByText('Submit'));
    expect(reportSpy).not.toHaveBeenCalled();

    await fireEvent.press(rbView.getByTestId('report-block-evidence-discard-failed-btn'));
    await fireEvent.press(rbView.getByText('Submit'));
    await waitFor(() => {
      expect(reportSpy).toHaveBeenCalled();
    });
    await rbView.unmount();

    // 3. SafetyCenterRoute isolates report drafts by target ID
    (useLocalSearchParams as jest.Mock).mockReturnValue({});
    jest.spyOn(datingApi, 'getTrustedContacts').mockResolvedValue({ contacts: [] });
    jest.spyOn(datingApi, 'getBlockedUsers').mockResolvedValue({ blocked: [] });
    jest.spyOn(datingApi, 'getMatches').mockResolvedValue({
      activeMatches: [
        { id: 'm1', peer: { id: 'target-1', name: 'Target One' } },
        { id: 'm2', peer: { id: 'target-2', name: 'Target Two' } },
      ],
      confirmedDates: [],
    } as never);
    const scView = await render(<SafetyCenterRoute />);
    await waitFor(() => {
      expect(scView.getByTestId('safety-report-open-btn')).toBeTruthy();
    });
    await fireEvent.press(scView.getByTestId('safety-report-open-btn'));
    await waitFor(() => {
      expect(scView.getByText('Target One')).toBeTruthy();
    });
    await fireEvent.changeText(scView.getByPlaceholderText('Optional details...'), 'Target one details');
    await fireEvent.press(scView.getByText('Target Two'));
    await waitFor(() => {
      expect(scView.getByPlaceholderText('Optional details...').props.value).toBe('');
    });
    await scView.unmount();
  });

  test('14.6: Interrupted evidence upload is discarded when contextKey changes across targets/decisions', async () => {
    let resolveSig!: (val: {
      signature: string;
      timestamp: number;
      cloudName: string;
      apiKey: string;
      folder: string;
      resourceType: 'image' | 'video';
      uploadUrl: string;
      expiresAt: number;
    }) => void;
    jest.spyOn(datingApi, 'getEvidenceUploadSignature').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSig = resolve;
        })
    );
    jest.spyOn(ImagePicker, 'launchImageLibraryAsync').mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///tmp/target1.jpg', mimeType: 'image/jpeg', fileName: 'target1.jpg' }],
    } as never);

    const onChangeSpy = jest.fn();
    const view = await render(
      <EvidenceUploader
        category="safety-evidence"
        evidenceUrls={[]}
        onChange={onChangeSpy}
        contextKey="target-one"
        testIDPrefix="ctx-evidence"
      />
    );

    await fireEvent.press(view.getByTestId('ctx-evidence-attach-btn'));
    // Switch context before signature/upload resolves
    await view.rerender(
      <EvidenceUploader
        category="safety-evidence"
        evidenceUrls={[]}
        onChange={onChangeSpy}
        contextKey="target-two"
        testIDPrefix="ctx-evidence"
      />
    );

    resolveSig({
      signature: 'sig',
      timestamp: 123,
      cloudName: 'cloud',
      apiKey: 'key',
      folder: 'safety-evidence',
      resourceType: 'image',
      uploadUrl: 'https://upload.example.com',
      expiresAt: Date.now() + 60_000,
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(onChangeSpy).not.toHaveBeenCalled();
    await view.unmount();
  });
});
