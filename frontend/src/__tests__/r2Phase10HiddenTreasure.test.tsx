import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { TreasureSetup } from '../components/games/treasure/TreasureSetup';
import { TreasureBoard } from '../components/games/treasure/TreasureBoard';
import { TreasureResult } from '../components/games/treasure/TreasureResult';

afterEach(() => {
  cleanup();
});

describe('Release 2 Phase 10 — Hidden Treasure Grid (G69) UI', () => {
  it('enforces placing 3 distinct cups before enabling Lock Grid', async () => {
    const onLock = jest.fn().mockResolvedValue(true);
    const { getByTestId } = await render(
      <TreasureSetup locked={false} opponentLocked={false} submitting={false} onLockGrid={onLock} />
    );
    expect(getByTestId('treasure-lock-btn').props.accessibilityState?.disabled).toBe(true);
    await act(async () => { fireEvent.press(getByTestId('treasure-hide-0-0')); });
    await act(async () => { fireEvent.press(getByTestId('treasure-hide-1-1')); });
    await act(async () => { fireEvent.press(getByTestId('treasure-hide-2-2')); });
    expect(getByTestId('treasure-lock-btn').props.accessibilityState?.disabled).toBe(false);
    await act(async () => { fireEvent.press(getByTestId('treasure-lock-btn')); });
    expect(onLock).toHaveBeenCalledWith([
      { row: 0, col: 0 },
      { row: 1, col: 1 },
      { row: 2, col: 2 },
    ]);
  });

  it('renders TreasureBoard and disables already-searched cells', async () => {
    const onSearch = jest.fn();
    const { getByTestId } = await render(
      <TreasureBoard
        gridSize={4}
        cupsRequired={3}
        mySearches={[{ row: 0, col: 0, hit: true, searchedAt: new Date().toISOString() }]}
        myFound={1}
        opponentFound={0}
        isMyTurn={true}
        submitting={false}
        onSearch={onSearch}
      />
    );
    expect(getByTestId('treasure-search-0-0').props.accessibilityState?.disabled).toBe(true);
    await act(async () => { fireEvent.press(getByTestId('treasure-search-0-1')); });
    expect(onSearch).toHaveBeenCalledWith(0, 1);
  });

  it('renders TreasureResult with privacy message on abandonment', async () => {
    const { getByText } = await render(
      <TreasureResult
        cupsFoundByUser={{ u1: 1, u2: 0 }}
        winnerId={null}
        endReason="ABANDONED"
        userId="u1"
      />
    );
    expect(getByText(/Hidden Cups Stay Private/i)).toBeTruthy();
  });
});
