import React from 'react';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react-native';
import { CanvasSetup } from '../components/games/canvas/CanvasSetup';
import { CanvasTop } from '../components/games/canvas/CanvasTop';
import { CanvasBottom } from '../components/games/canvas/CanvasBottom';
import { CanvasReveal } from '../components/games/canvas/CanvasReveal';
import { usePassTheCanvas, type CanvasPublicState } from '../hooks/usePassTheCanvas';

import GameResultScreen from '../app/play/result/[sessionId]';
import { gamesApi } from '../services/games';

jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ sessionId: 'canvas8' }) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000008' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
jest.mock('../services/socketClient', () => ({ getConnectedSocket: async () => null }));
jest.mock('../services/games', () => ({
  gamesApi: { getSessionStatus: jest.fn(), recordHighlightConsent: jest.fn(), makeMove: jest.fn() },
}));

afterEach(() => {
  cleanup();
});

const baseCanvas: CanvasPublicState = {
  phase: 'WAITING_TOP',
  hostId: 'u1',
  guestId: 'u2',
  topArtistId: 'u1',
  bottomArtistId: 'u2',
  topLocked: false,
  bottomLocked: false,
  topLockedAt: null,
  bottomLockedAt: null,
  neckMarks: null,
  revealedTopStrokes: null,
  revealedBottomStrokes: null,
  saveDecisions: {},
  savedMessageId: null,
  discardedBy: null,
  reportedPrivately: false,
  updatedAt: new Date().toISOString(),
};

describe('Reopening an interrupted Pass-the-Canvas save', () => {
  it.each(['retry-save', 'report'])('handles %s on the actual results screen', async action => {
    const canvas = { ...baseCanvas, phase: 'SAVED_TO_CHAT', savedMessageId: 'art8', artworkPublished: false };
    const session = { id: 'canvas8', gameId: 'G67', status: 'COMPLETED', seq: 5, publicState: { canvas } };
    (gamesApi.getSessionStatus as jest.Mock).mockResolvedValue({ session });
    const retry = action === 'retry-save';
    const api = retry ? gamesApi.recordHighlightConsent : gamesApi.makeMove;
    (api as jest.Mock).mockResolvedValue({
      session: { ...session, seq: 6, publicState: { canvas: retry
        ? { ...canvas, artworkPublished: true }
        : { ...canvas, phase: 'DISCARDED', reportedPrivately: true, savedMessageId: null } } },
    });
    const screen = await render(<GameResultScreen />);
    expect(screen.queryByText('Saved to Private Chat!')).toBeNull();
    expect(screen.queryByText('Consent to Save Shared Highlight')).toBeNull();
    await fireEvent.press(await screen.findByTestId('canvas-' + action + '-btn'));
    expect(api).toHaveBeenCalledWith('canvas8', expect.objectContaining(
      retry ? { consent: true } : { moveType: 'CANVAS_REPORT', expectedSeq: 5 }
    ));
    expect(await screen.findByText(retry ? 'Saved to Private Chat!' : 'Drawing Discarded')).toBeTruthy();
    expect(screen.queryByTestId('canvas-retry-save-btn')).toBeNull();
  }, 20000);
});

describe('Release 2 Phase 8 — Pass-the-Canvas (G67) UI', () => {
  it('renders CanvasSetup with player-specific role', async () => {
    const { getByTestId, getByText } = await render(<CanvasSetup hostId="u1" userId="u1" />);
    expect(getByTestId('canvas-setup')).toBeTruthy();
    expect(getByText(/Draw the Top/i)).toBeTruthy();
  });

  it('renders CanvasTop preview toggle and CanvasBottom marks-only view', async () => {
    const { getByTestId } = await render(
      <CanvasTop submitting={false} onSendHalf={jest.fn().mockResolvedValue(true)} />
    );
    await act(async () => {
      fireEvent.press(getByTestId('canvas-top-preview-btn'));
    });
    expect(getByTestId('canvas-top-surface')).toBeTruthy();

    const { getByTestId: getBottomId } = await render(
      <CanvasBottom
        neckMarks={[{ x: 0.4, y: 0.95 }, { x: 0.6, y: 0.95 }]}
        submitting={false}
        onSendHalf={jest.fn().mockResolvedValue(true)}
      />
    );
    expect(getBottomId('canvas-bottom-surface')).toBeTruthy();
  });

  it('renders CanvasReveal controls and triggers save/discard/report callbacks', async () => {
    const onSave = jest.fn();
    const onDiscard = jest.fn();
    const onReport = jest.fn();
    const { getByTestId } = await render(
      <CanvasReveal
        topStrokes={[{ id: 't1', color: '#000', width: 4, points: [{ x: 0.2, y: 0.2 }] }]}
        bottomStrokes={[{ id: 'b1', color: '#000', width: 4, points: [{ x: 0.2, y: 0.8 }] }]}
        savedToChat={false}
        discarded={false}
        reported={false}
        submitting={false}
        onSaveConsent={onSave}
        onDiscard={onDiscard}
        onReport={onReport}
      />
    );
    expect(getByTestId('canvas-combined-frame')).toBeTruthy();
    await act(async () => {
      fireEvent.press(getByTestId('canvas-save-agree-btn'));
    });
    await act(async () => {
      fireEvent.press(getByTestId('canvas-discard-btn'));
    });
    await act(async () => {
      fireEvent.press(getByTestId('canvas-report-btn'));
    });
    expect(onSave).toHaveBeenCalledWith(true);
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onReport).toHaveBeenCalledTimes(1);
  });

  it('shows Retry Save to Chat instead of false success when savePending is true', async () => {
    const onRetry = jest.fn();
    const { getByTestId, queryByText } = await render(
      <CanvasReveal
        topStrokes={[{ id: 't1', color: '#000', width: 4, points: [{ x: 0.2, y: 0.2 }] }]}
        bottomStrokes={[{ id: 'b1', color: '#000', width: 4, points: [{ x: 0.2, y: 0.8 }] }]}
        savedToChat={false}
        savePending={true}
        discarded={false}
        reported={false}
        submitting={false}
        onSaveConsent={onRetry}
        onDiscard={jest.fn()}
        onReport={jest.fn()}
      />
    );
    expect(queryByText('Saved to Private Chat!')).toBeNull();
    expect(getByTestId('canvas-discard-btn').props.accessibilityState?.disabled).toBe(true);
    await act(async () => {
      fireEvent.press(getByTestId('canvas-retry-save-btn'));
    });
    expect(onRetry).toHaveBeenCalledWith(true);
  });

  it('sends saveToChat contract and treats null sendMove results as failures in usePassTheCanvas', async () => {
    const okSendMove = jest.fn().mockResolvedValue({ ok: true });
    const { result: okResult } = await renderHook(() =>
      usePassTheCanvas({
        sessionId: 'sess-g67-ok',
        hostId: 'u1',
        userId: 'u1',
        publicState: { canvas: { ...baseCanvas, phase: 'REVEALED' } },
        privateState: {},
        sendMove: okSendMove,
      })
    );
    await act(async () => {
      await okResult.current.sendSaveDecision(true);
    });
    expect(okSendMove).toHaveBeenCalledWith('SAVE_DECISION', { saveToChat: true });

    const nullSendMove = jest.fn().mockResolvedValue(null);
    const { result } = await renderHook(() =>
      usePassTheCanvas({
        sessionId: 'sess-g67',
        hostId: 'u1',
        userId: 'u1',
        publicState: { canvas: { ...baseCanvas, phase: 'REVEALED' } },
        privateState: {},
        sendMove: nullSendMove,
      })
    );
    let ok = true;
    await act(async () => {
      ok = await result.current.report('OFFENSIVE');
    });
    expect(ok).toBe(false);
    expect(result.current.reported).toBe(false);
    expect(result.current.actionError).toBeTruthy();
  });

  it('persists Undo and Clear edits via onDraftChange', async () => {
    const onTopDraft = jest.fn();
    const initialStroke = {
      id: 'st-init',
      color: '#1E293B',
      width: 4,
      points: [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.6 }],
    };
    const { getByTestId } = await render(
      <CanvasTop
        submitting={false}
        initialStrokes={[initialStroke]}
        onDraftChange={onTopDraft}
        onSendHalf={jest.fn().mockResolvedValue(true)}
      />
    );
    await act(async () => {
      fireEvent.press(getByTestId('canvas-top-undo-btn'));
    });
    expect(onTopDraft).toHaveBeenCalledWith([], expect.any(Array));

    const onBottomDraft = jest.fn();
    const { getByTestId: getBotId } = await render(
      <CanvasBottom
        neckMarks={[{ x: 0.4, y: 0.95 }, { x: 0.6, y: 0.95 }]}
        submitting={false}
        initialStrokes={[initialStroke]}
        onDraftChange={onBottomDraft}
        onSendHalf={jest.fn().mockResolvedValue(true)}
      />
    );
    await act(async () => {
      fireEvent.press(getBotId('canvas-bottom-undo-btn'));
    });
    expect(onBottomDraft).toHaveBeenCalledWith([]);
    await act(async () => {
      fireEvent.press(getBotId('canvas-bottom-clear-btn'));
    });
    expect(onBottomDraft).toHaveBeenLastCalledWith([]);
  });
});
