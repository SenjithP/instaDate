import React from 'react';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react-native';
import { createAudioPlayer } from 'expo-audio';
import { notificationAsync } from 'expo-haptics';
import { DuelSetup } from '../components/games/duel/DuelSetup';
import { DuelBoard } from '../components/games/duel/DuelBoard';
import { DuelResult } from '../components/games/duel/DuelResult';
import { useReactionDuel, type DuelPublicState } from '../hooks/useReactionDuel';

jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn() }));
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(),
  NotificationFeedbackType: { Success: 'success' },
}));

afterEach(() => {
  cleanup();
});

const baseDuel: DuelPublicState = {
  phase: 'GO',
  hostId: 'u1',
  guestId: 'u2',
  roundNumber: 2,
  roundId: 'duel-r2-abc',
  targetWins: 3,
  maxScoredRounds: 5,
  scores: { u1: 1, u2: 0 },
  cueIssuedAt: new Date().toISOString(),
  taps: {},
  lastRoundOutcome: null,
  history: [],
  winnerId: null,
};

describe('Release 2 Phase 6 — Reaction Duel UI', () => {
  it('prepares audio before GO, cues once despite haptic failure and releases the clip', async () => {
    const player = { play: jest.fn(), release: jest.fn() };
    (createAudioPlayer as jest.Mock).mockReturnValue(player);
    (notificationAsync as jest.Mock).mockRejectedValue(new Error('Unavailable'));
    const sendMove = jest.fn().mockResolvedValue(undefined);
    const { rerender, unmount } = await renderHook(
      (phase: string) => useReactionDuel({
        sessionId: 's', hostId: 'u1', userId: 'u1', pausedInfo: null, endedInfo: null,
        publicState: { duel: { ...baseDuel, phase } }, sendMove,
      }), { initialProps: 'WAITING_GO' }
    );
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(player.play).not.toHaveBeenCalled();
    await rerender('GO');
    await rerender('GO');
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(notificationAsync).toHaveBeenCalledTimes(1);
    expect(sendMove).toHaveBeenCalledTimes(1);
    expect(sendMove).toHaveBeenCalledWith('DUEL_CUE_ACK', { roundId: baseDuel.roundId });
    await unmount();
    expect(player.release).toHaveBeenCalledTimes(1);
  });

  it('allows retry when both tap and refresh fail', async () => {
    const sendMove = jest.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(undefined);
    const { result } = await renderHook(() => useReactionDuel({
      sessionId: 's', hostId: 'u1', userId: 'u1', pausedInfo: null, endedInfo: null,
      publicState: { duel: { ...baseDuel, phase: 'WAITING_GO' } }, sendMove,
      onRefresh: async () => { throw new Error('Offline'); },
    }));
    await act(async () => { await result.current.sendTap(); });
    expect(result.current.tapError).toContain('retry');
    expect(result.current.canTap).toBe(true);
    await act(async () => { await result.current.sendTap(); });
    expect(sendMove).toHaveBeenCalledTimes(2);
    expect(result.current.tapError).toBeNull();
  });

  it('renders DuelSetup with rules and shared cue toggles', async () => {
    const { getByTestId } = await render(<DuelSetup />);
    expect(getByTestId('duel-setup')).toBeTruthy();
    const soundToggle = getByTestId('duel-cue-sound-toggle');
    const vibrateToggle = getByTestId('duel-cue-vibrate-toggle');
    expect(soundToggle).toBeTruthy();
    expect(vibrateToggle).toBeTruthy();
    await act(async () => {
      fireEvent.press(soundToggle);
    });
    expect(getByTestId('duel-cue-sound-toggle').props.accessibilityState.checked).toBe(false);
    await act(async () => {
      fireEvent.press(soundToggle);
    });
  });

  it('renders GO text cue and fires onTap when pressed', async () => {
    const onTap = jest.fn();
    const { getByTestId } = await render(
      <DuelBoard
        duel={baseDuel}
        userId="u1"
        myScore={1}
        opponentScore={0}
        hasTappedThisRound={false}
        isFrozen={false}
        canTap={true}
        tapping={false}
        onTap={onTap}
      />
    );
    expect(getByTestId('duel-cue-text').props.children).toBe('GO!');
    await act(async () => {
      fireEvent.press(getByTestId('duel-tap-btn'));
    });
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('renders DuelResult with false starts and history', async () => {
    const { getByTestId } = await render(
      <DuelResult
        scores={{ u1: 3, u2: 1 }}
        userId="u1"
        history={[
          {
            roundNumber: 1,
            roundId: 'r1',
            outcome: 'FALSE_START',
            winnerId: 'u1',
            reason: 'EARLY_TAP',
            taps: {},
            resolvedAt: new Date().toISOString(),
          },
        ]}
      />
    );
    expect(getByTestId('duel-result-box')).toBeTruthy();
    expect(getByTestId('duel-false-starts')).toBeTruthy();
  });
});
