import React from 'react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { DiceSetup } from '../components/games/dice/DiceSetup';
import { DiceBoard } from '../components/games/dice/DiceBoard';
import { DiceResult } from '../components/games/dice/DiceResult';
import type { DicePublicState } from '../hooks/useLiarsDice';

afterEach(cleanup);

const baseDiceState: DicePublicState = {
  phase: 'BIDDING',
  hostId: 'u1',
  guestId: 'u2',
  rolledByUser: { u1: true, u2: true },
  currentTurnUserId: 'u1',
  currentBid: null,
  bidHistory: [],
  challengedBy: null,
  revealedRollsByUser: null,
  matchingCount: null,
  winnerId: null,
  updatedAt: '2027-01-01T00:00:00.000Z',
};

describe("Release 2 Phase 11 — Liar's Dice UI", () => {
  it('renders private roll rules in DiceSetup', async () => {
    const { getByText } = await render(<DiceSetup hostId="u1" userId="u1" />);
    expect(getByText("Liar's Dice")).toBeTruthy();
    expect(getByText('3 Dice Each')).toBeTruthy();
    expect(getByText('You bid first once both players are ready.')).toBeTruthy();
  });

  it('requires explicit Roll action during ROLLING phase', async () => {
    const onRoll = jest.fn();
    const { getByTestId } = await render(
      <DiceBoard
        dice={{
          ...baseDiceState,
          phase: 'ROLLING',
          rolledByUser: { u1: false, u2: false },
          currentTurnUserId: null,
        }}
        myDice={[]}
        hasRolled={false}
        userId="u1"
        isMyTurn={false}
        canChallenge={false}
        submitting={false}
        actionError={null}
        onRoll={onRoll}
        onRaiseBid={jest.fn()}
        onChallenge={jest.fn()}
      />
    );

    expect(getByTestId('dice-roll-panel')).toBeTruthy();
    await fireEvent.press(getByTestId('dice-roll-btn'));
    expect(onRoll).toHaveBeenCalledTimes(1);
  });

  it('shows own dice, hides opponent cup, and dispatches valid opening bid 2x4', async () => {
    const onRaiseBid = jest.fn();
    const onChallenge = jest.fn();
    const { getByTestId } = await render(
      <DiceBoard
        dice={baseDiceState}
        myDice={[2, 5, 6]}
        hasRolled
        userId="u1"
        isMyTurn
        canChallenge={false}
        submitting={false}
        actionError={null}
        onRaiseBid={onRaiseBid}
        onChallenge={onChallenge}
      />
    );

    expect(getByTestId('dice-my-cup')).toBeTruthy();
    expect(getByTestId('dice-opponent-cup')).toBeTruthy();

    await fireEvent.press(getByTestId('dice-count-2'));
    await fireEvent.press(getByTestId('dice-face-4'));
    await waitFor(() => {
      expect(getByTestId('dice-raise-bid-btn')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('dice-raise-bid-btn'));
    expect(onRaiseBid).toHaveBeenCalledWith(2, 4);
  });

  it('allows challenging an existing bid on the opponent turn', async () => {
    const onChallenge = jest.fn();
    const { getByTestId } = await render(
      <DiceBoard
        dice={{
          ...baseDiceState,
          currentTurnUserId: 'u2',
          currentBid: { userId: 'u1', count: 3, face: 4 },
        }}
        myDice={[1, 2, 3]}
        hasRolled
        userId="u2"
        isMyTurn
        canChallenge
        submitting={false}
        actionError={null}
        onRaiseBid={jest.fn()}
        onChallenge={onChallenge}
      />
    );

    await fireEvent.press(getByTestId('dice-challenge-btn'));
    expect(onChallenge).toHaveBeenCalledTimes(1);
  });

  it('requires clicking Reveal before displaying CUPS_REVEALED dice and winner explanation', async () => {
    const { getByTestId, getByText } = await render(
      <DiceResult
        dice={{
          ...baseDiceState,
          phase: 'CUPS_REVEALED',
          currentBid: { userId: 'u1', count: 2, face: 4 },
          challengedBy: 'u2',
          revealedRollsByUser: { u1: [4, 2, 1], u2: [4, 5, 6] },
          matchingCount: 2,
          winnerId: 'u1',
        }}
        userId="u1"
        winnerId="u1"
      />
    );

    expect(getByTestId('dice-reveal-prompt')).toBeTruthy();
    await fireEvent.press(getByTestId('dice-reveal-btn'));
    expect(getByTestId('dice-result-card')).toBeTruthy();
    expect(getByText('You Won the Bluff!')).toBeTruthy();
    expect(getByText(/For fun only/)).toBeTruthy();
  });

  it('keeps dice hidden if ended early without challenge', async () => {
    const { getByTestId } = await render(
      <DiceResult dice={baseDiceState} userId="u1" winnerId={null} />
    );
    expect(getByTestId('dice-result-hidden')).toBeTruthy();
  });
});
