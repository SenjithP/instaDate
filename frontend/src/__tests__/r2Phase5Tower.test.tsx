import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { TowerSetup } from '../components/games/tower/TowerSetup';
import { TowerBoard } from '../components/games/tower/TowerBoard';
import { TowerResult } from '../components/games/tower/TowerResult';
import type { TowerPublicState } from '../hooks/useTowerGame';

afterEach(() => {
  cleanup();
});

const baseTower: TowerPublicState = {
  phase: 'PLAYING',
  hostId: 'u1',
  guestId: 'u2',
  activePlayerId: 'u1',
  startingPlayerId: 'u1',
  height: 3,
  turnVersion: 3,
  previousBest: 5,
  isNewRecord: false,
  platformWidth: 1,
  blocks: [
    { id: 'b0', index: 0, x: 0.22, width: 0.56, placedBy: 'SYSTEM', droppedAt: '', perfect: true },
    { id: 'b1', index: 1, x: 0.24, width: 0.52, placedBy: 'u1', droppedAt: '', perfect: false },
  ],
  movingBlock: { id: 'b2', index: 2, x: 0.3, width: 0.52, direction: 1, speed: 0.02 },
  lastOverhang: null,
  lastDropResult: 'PARTIAL',
  lastActionId: 'act-1',
  lastTickAt: '',
  endReason: null,
};

describe('Release 2 Phase 5 — Co-op Tower Stack UI', () => {
  it('renders TowerSetup with starting player perspective', async () => {
    const { getByTestId } = await render(<TowerSetup hostId="u1" userId="u1" />);
    expect(getByTestId('tower-setup')).toBeTruthy();
    expect(getByTestId('tower-starting-player').props.children).toContain('You');
  });

  it('enables Drop button only for active player and displays shared height', async () => {
    const onDrop = jest.fn();
    const { getByTestId, rerender } = await render(
      <TowerBoard
        tower={baseTower}
        visibleBlocks={baseTower.blocks}
        isMyTurn={true}
        isFrozen={false}
        canDrop={true}
        dropping={false}
        onDrop={onDrop}
      />
    );
    expect(getByTestId('tower-height').props.children).toBe(3);
    await act(async () => {
      fireEvent.press(getByTestId('tower-drop-btn'));
    });
    expect(onDrop).toHaveBeenCalledTimes(1);

    await rerender(
      <TowerBoard
        tower={baseTower}
        visibleBlocks={baseTower.blocks}
        isMyTurn={false}
        isFrozen={false}
        canDrop={false}
        dropping={false}
        onDrop={onDrop}
      />
    );
    expect(getByTestId('tower-turn-indicator').props.children).toBe('Match');
    await act(async () => {
      fireEvent.press(getByTestId('tower-drop-btn'));
    });
    expect(onDrop).toHaveBeenCalledTimes(1);
  });

  it('renders TowerResult with personal best and new record badge', async () => {
    const { getByTestId } = await render(
      <TowerResult
        height={6}
        previousBest={5}
        bestHeight={6}
        isNewRecord={true}
        endedEarly={false}
      />
    );
    expect(getByTestId('tower-new-record')).toBeTruthy();
    const heightText = Array.isArray(getByTestId('tower-final-height').props.children)
      ? getByTestId('tower-final-height').props.children.join('')
      : String(getByTestId('tower-final-height').props.children);
    const bestText = Array.isArray(getByTestId('tower-best-together').props.children)
      ? getByTestId('tower-best-together').props.children.join('')
      : String(getByTestId('tower-best-together').props.children);
    expect(heightText).toContain('6 blocks');
    expect(bestText).toContain('6 blocks');
  });
});
