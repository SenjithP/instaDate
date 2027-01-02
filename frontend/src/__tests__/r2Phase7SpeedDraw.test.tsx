import React from 'react';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react-native';
import { DrawSetup } from '../components/games/draw/DrawSetup';
import { DrawBoard } from '../components/games/draw/DrawBoard';
import { DrawResult } from '../components/games/draw/DrawResult';
import { useSpeedDraw, type DrawPublicState, type DrawStroke } from '../hooks/useSpeedDraw';

afterEach(() => {
  cleanup();
});

const baseDraw: DrawPublicState = {
  phase: 'DRAWING',
  hostId: 'u1',
  guestId: 'u2',
  artistId: 'u1',
  guesserId: 'u2',
  turnNumber: 1,
  maxTurns: 4,
  turnId: 'draw-t1-abc',
  turnEndsAt: new Date(Date.now() + 18000).toISOString(),
  turnEndsAtMs: Date.now() + 18000,
  pausedRemainingMs: null,
  scores: { u1: 0, u2: 0 },
  strokes: [],
  guesses: [],
  revealedWord: null,
  lastOutcome: null,
  history: [],
  reportedPrivately: false,
  winnerId: null,
};

describe('Release 2 Phase 7 — Speed Draw & Guess UI', () => {
  it('renders DrawSetup with starting artist role', async () => {
    const { getByTestId } = await render(<DrawSetup hostId="u1" userId="u1" />);
    expect(getByTestId('draw-setup')).toBeTruthy();
  });

  it('shows secret word only to artist and guess input only to guesser', async () => {
    const onGuess = jest.fn();
    const { getByTestId, queryByTestId, rerender } = await render(
      <DrawBoard
        draw={baseDraw}
        isArtist={true}
        isGuesser={false}
        secretWord="coffee"
        myScore={0}
        opponentScore={0}
        remainingSeconds={18}
        isFrozen={false}
        submitting={false}
        reported={false}
        onSubmitStrokes={jest.fn()}
        onSubmitGuess={onGuess}
        onReportDrawing={jest.fn()}
      />
    );
    expect(getByTestId('draw-secret-word').props.children.join('')).toContain('coffee');
    expect(queryByTestId('draw-guess-input')).toBeNull();

    await rerender(
      <DrawBoard
        draw={baseDraw}
        isArtist={false}
        isGuesser={true}
        secretWord={null}
        myScore={0}
        opponentScore={0}
        remainingSeconds={18}
        isFrozen={false}
        submitting={false}
        reported={false}
        onSubmitStrokes={jest.fn()}
        onSubmitGuess={onGuess}
        onReportDrawing={jest.fn()}
      />
    );
    expect(queryByTestId('draw-secret-word')).toBeNull();
    const input = getByTestId('draw-guess-input');
    await act(async () => {
      fireEvent.changeText(input, 'coffee');
    });
    await act(async () => {
      fireEvent.press(getByTestId('draw-guess-btn'));
    });
    expect(onGuess).toHaveBeenCalledWith('coffee');
  });

  it('renders DrawResult with revealed answers and scores', async () => {
    const { getByTestId } = await render(
      <DrawResult
        scores={{ u1: 1, u2: 2 }}
        userId="u1"
        history={[
          {
            turnNumber: 1,
            turnId: 't1',
            artistId: 'u1',
            guesserId: 'u2',
            revealedWord: 'coffee',
            outcome: 'GUESSED',
            winnerId: 'u2',
            guessesCount: 2,
            resolvedAt: new Date().toISOString(),
          },
        ]}
      />
    );
    expect(getByTestId('draw-result-box')).toBeTruthy();
  });

  it('preserves guess text on failed submission and shows retry button for pending strokes', async () => {
    const failingGuess = jest.fn().mockResolvedValue(false);
    const onRetry = jest.fn();
    const { getByTestId, rerender } = await render(
      <DrawBoard
        draw={baseDraw}
        isArtist={false}
        isGuesser={true}
        secretWord={null}
        myScore={0}
        opponentScore={0}
        remainingSeconds={18}
        isFrozen={false}
        submitting={false}
        actionError="Guess could not be delivered — please retry"
        reported={false}
        onSubmitStrokes={jest.fn()}
        onSubmitGuess={failingGuess}
        onReportDrawing={jest.fn()}
      />
    );
    const input = getByTestId('draw-guess-input');
    await act(async () => {
      fireEvent.changeText(input, 'espresso');
    });
    await act(async () => {
      fireEvent.press(getByTestId('draw-guess-btn'));
    });
    expect(failingGuess).toHaveBeenCalledWith('espresso');
    expect(getByTestId('draw-guess-input').props.value).toBe('espresso');

    await rerender(
      <DrawBoard
        draw={baseDraw}
        isArtist={true}
        isGuesser={false}
        secretWord="coffee"
        myScore={0}
        opponentScore={0}
        remainingSeconds={18}
        isFrozen={false}
        submitting={false}
        hasPendingStrokes={true}
        onRetryStrokes={onRetry}
        reported={false}
        onSubmitStrokes={jest.fn()}
        onSubmitGuess={failingGuess}
        onReportDrawing={jest.fn()}
      />
    );
    await act(async () => {
      fireEvent.press(getByTestId('draw-retry-strokes-btn'));
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('treats null sendMove results as failures, serializes stroke batches, and warns past 100 pending strokes', async () => {
    const stroke = (i: number): DrawStroke => ({
      id: `s-${i}`,
      color: '#000',
      width: 3,
      points: [{ x: 0.1, y: 0.2 }],
    });

    // 1. Null return from sendMove preserves pending strokes & never fakes success
    const nullSendMove = jest.fn().mockResolvedValue(null);
    const { result: guesserResult } = await renderHook(() =>
      useSpeedDraw({
        sessionId: 'sess-1',
        hostId: 'u1',
        userId: 'u2',
        publicState: { draw: baseDraw },
        privateState: {},
        pausedInfo: null,
        endedInfo: null,
        sendMove: nullSendMove,
      })
    );
    let guessOk = true;
    await act(async () => {
      guessOk = await guesserResult.current.submitGuess('coffee');
    });
    expect(guessOk).toBe(false);
    expect(guesserResult.current.actionError).toBeTruthy();

    await act(async () => {
      await guesserResult.current.reportDrawing('INAPPROPRIATE_DRAWING');
    });
    expect(guesserResult.current.reported).toBe(false);

    // 2. Serialized flushing & explicit error when queueing more than 100 strokes
    let concurrent = 0;
    let maxConcurrent = 0;
    const serialSendMove = jest.fn(async () => {
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      await new Promise((resolve) => setTimeout(resolve, 10));
      concurrent -= 1;
      return { ok: true };
    });
    const { result: artistResult } = await renderHook(() =>
      useSpeedDraw({
        sessionId: 'sess-1',
        hostId: 'u1',
        userId: 'u1',
        publicState: { draw: baseDraw },
        privateState: { secretWord: 'coffee' },
        pausedInfo: null,
        endedInfo: null,
        sendMove: serialSendMove,
      })
    );
    const batch105 = Array.from({ length: 105 }, (_, i) => stroke(i));
    await act(async () => {
      await artistResult.current.submitStrokes(batch105);
    });
    expect(maxConcurrent).toBe(1);
    expect(serialSendMove).toHaveBeenCalledTimes(2);
    expect(artistResult.current.actionError).toContain('queue is full');
  });

  it('keeps discarded strokes visible alongside a network error and retries only queued strokes', async () => {
    const sendMove = jest.fn()
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValue({ ok: true });
    const { result } = await renderHook(() => useSpeedDraw({
      sessionId: 'sess-1',
      hostId: 'u1',
      userId: 'u1',
      publicState: { draw: baseDraw },
      privateState: {},
      pausedInfo: null,
      endedInfo: null,
      sendMove,
    }));
    const strokes = Array.from({ length: 105 }, (_, i) => ({
      id: `s-${i}`, color: '#000', width: 3, points: [{ x: 0.1, y: 0.2 }],
    }));
    await act(async () => { await result.current.submitStrokes(strokes); });
    expect(result.current.actionError).toContain('5 strokes discarded');
    expect(result.current.actionError).toContain('Network unavailable');
    expect(result.current.hasPendingStrokes).toBe(true);
    await act(async () => { await result.current.retryPendingStrokes(); });
    expect(sendMove).toHaveBeenCalledTimes(3);
    expect(sendMove.mock.calls.slice(1).flatMap(([, data]) => data.strokes))
      .toEqual(strokes.slice(0, 100));
    expect(result.current.hasPendingStrokes).toBe(false);
    expect(result.current.actionError).toContain('5 strokes discarded');
    expect(result.current.actionError).not.toContain('Network unavailable');
  });
});
