import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { FourSetup } from '../components/games/four/FourSetup';
import { FourBoard } from '../components/games/four/FourBoard';
import { FourResult } from '../components/games/four/FourResult';
import type { FourState } from '../hooks/useFourInARow';

afterEach(() => {
  cleanup();
});

const emptyBoard = Array.from({ length: 6 }, () => Array.from({ length: 7 }, () => null));

const baseFour: FourState = {
  phase: 'PLAYING',
  hostId: 'u1',
  guestId: 'u2',
  board: emptyBoard,
  colors: { u1: 'RED', u2: 'YELLOW' },
  currentTurnUserId: 'u1',
  powers: { u1: 'BLOCK_COLUMN', u2: 'REMOVE_PIECE' },
  powerUsed: { u1: false, u2: false },
  blockedColumn: null,
  moveCount: 0,
  winningCells: [],
  winnerId: null,
  drawReason: null,
  updatedAt: new Date().toISOString(),
};

describe('Release 2 Phase 9 — Four in a Row (G68) UI', () => {
  it('renders FourSetup and allows selecting a power', async () => {
    const onSelect = jest.fn();
    const { getByTestId } = await render(
      <FourSetup selectedPower={null} onSelectPower={onSelect} />
    );
    await act(async () => {
      fireEvent.press(getByTestId('four-power-remove-btn'));
    });
    expect(onSelect).toHaveBeenCalledWith('REMOVE_PIECE');
    await act(async () => {
      fireEvent.press(getByTestId('four-power-block-btn'));
    });
    expect(onSelect).toHaveBeenCalledWith('BLOCK_COLUMN');
  });

  it('renders FourBoard drop and power controls', async () => {
    const onDrop = jest.fn();
    const onToggle = jest.fn();
    const { getByTestId } = await render(
      <FourBoard
        four={baseFour}
        userId="u1"
        isMyTurn={true}
        myPower="BLOCK_COLUMN"
        myPowerUsed={false}
        blockedColumnForMe={2}
        powerMode={false}
        submitting={false}
        onTogglePowerMode={onToggle}
        onDropPiece={onDrop}
        onRemovePiece={jest.fn()}
        onBlockColumn={jest.fn()}
      />
    );
    expect(getByTestId('four-blocked-notice')).toBeTruthy();
    await act(async () => {
      fireEvent.press(getByTestId('four-col-0'));
    });
    expect(onDrop).toHaveBeenCalledWith(0);
    await act(async () => {
      fireEvent.press(getByTestId('four-power-toggle-btn'));
    });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('renders FourResult highlighting winning cells', async () => {
    const winBoard: Array<Array<string | null>> = emptyBoard.map((r) => [...r]);
    for (let i = 0; i < 4; i++) winBoard[5]![i] = 'u1';
    const { getByTestId, getByText } = await render(
      <FourResult
        board={winBoard}
        cellColors={{ u1: 'RED', u2: 'YELLOW' }}
        winningCells={[
          { row: 5, col: 0 },
          { row: 5, col: 1 },
          { row: 5, col: 2 },
          { row: 5, col: 3 },
        ]}
        winnerId="u1"
        drawReason={null}
        userId="u1"
      />
    );
    expect(getByText(/You Won/i)).toBeTruthy();
    expect(getByTestId('four-win-cell-5-0')).toBeTruthy();
    expect(getByTestId('four-win-cell-5-3')).toBeTruthy();
  });

  it('shows starting player instructions, disables already-blocked column in power mode, and renders abandoned outcome', async () => {
    const { getByText } = await render(
      <FourSetup selectedPower={null} onSelectPower={jest.fn()} hostId="u1" userId="u1" />
    );
    expect(getByText(/You start first/i)).toBeTruthy();

    const { getByTestId } = await render(
      <FourBoard
        four={baseFour}
        userId="u1"
        isMyTurn={true}
        myPower="BLOCK_COLUMN"
        myPowerUsed={false}
        blockedColumnForMe={2}
        powerMode={true}
        submitting={false}
        onTogglePowerMode={jest.fn()}
        onDropPiece={jest.fn()}
        onRemovePiece={jest.fn()}
        onBlockColumn={jest.fn()}
      />
    );
    expect(getByTestId('four-col-2').props.accessibilityState?.disabled).toBe(true);

    const { getByText: getAbandonedText, queryByText } = await render(
      <FourResult
        board={emptyBoard}
        cellColors={{ u1: 'RED', u2: 'YELLOW' }}
        winningCells={[]}
        winnerId={null}
        drawReason={null}
        abandoned={true}
        userId="u1"
      />
    );
    expect(getAbandonedText('Game Ended Early')).toBeTruthy();
    expect(queryByText('Draw — Board Full!')).toBeNull();
  });
});
