import userEvent from '@testing-library/user-event';
import { describe, it, expect, beforeEach } from 'vitest';

import { act, render, screen } from '../../../../test/utils';
import { useBetStore } from '../../../stores';
import ClearBetsButton from '../ClearBetsButton';

function emptyBetMap(): Map<number, number[]> {
  return new Map(Array.from({ length: 10 }, (_, i) => [i + 1, [0, 0, 0, 0, 0]]));
}

describe('ClearBetsButton', () => {
  beforeEach(() => {
    useBetStore.setState({
      currentBet: 0,
      allBets: new Map([[0, emptyBetMap()]]),
    });
  });

  it('is disabled when the current bet set is empty', () => {
    render(<ClearBetsButton />);

    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled();
  });

  it('is disabled when the current bet set is missing from the store', () => {
    useBetStore.setState({ currentBet: 42 });
    render(<ClearBetsButton />);

    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled();
  });

  it('is enabled when bets exist and clears the current set on click', async () => {
    const user = userEvent.setup();
    render(<ClearBetsButton />);

    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled();

    act(() => {
      useBetStore.setState(state => ({
        allBets: new Map(state.allBets).set(0, new Map([[1, [1, 2, 3, 4, 5]]])),
      }));
    });

    const button = screen.getByRole('button', { name: 'Clear' });
    expect(button).toBeEnabled();

    await user.click(button);

    expect(useBetStore.getState().allBets.get(0)?.get(1)).toEqual([0, 0, 0, 0, 0]);
  });
});
