import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { render, screen } from '../../../../test/utils';
import { useRoundStore } from '../../../stores';
import BetGenerationMaxBetToggle from '../BetGenerationMaxBetToggle';
import BetSetPosition from '../BetSetPosition';
import TableModes from '../TableModes';

// hoisted so the mock factory (which vitest hoists above imports) can see it:
// roundStore reads cookies at module-eval time, i.e. during the import phase.
const { cookiesSetMock } = vi.hoisted(() => ({ cookiesSetMock: vi.fn() }));

// Mock universal-cookie following this repo's established convention
// (see ColorModeToggle.test.tsx).
vi.mock('universal-cookie', () => ({
  default: vi.fn().mockImplementation(function () {
    return {
      get: vi.fn().mockReturnValue(undefined),
      set: cookiesSetMock,
    };
  }),
}));

describe('SegmentedSettingsRow-backed setting controls', () => {
  beforeEach(() => {
    cookiesSetMock.mockClear();
    useRoundStore.setState({
      betGenerationMaxBetMode: 'capped',
      betSetPosition: 'below',
      tableMode: 'normal',
    });
  });

  it('BetGenerationMaxBetToggle switches between capped and uncapped and persists', async () => {
    const user = userEvent.setup();
    render(<BetGenerationMaxBetToggle />);

    expect(screen.getByText('Bet Generation Max Bet')).toBeInTheDocument();
    expect(useRoundStore.getState().betGenerationMaxBetMode).toBe('capped');

    await user.click(screen.getByText('Uncapped'));

    expect(cookiesSetMock).toHaveBeenCalledWith('betGenerationMaxBetMode', 'uncapped');
    expect(useRoundStore.getState().betGenerationMaxBetMode).toBe('uncapped');
  });

  it('BetSetPosition switches the bet set position and persists', async () => {
    const user = userEvent.setup();
    render(<BetSetPosition />);

    expect(screen.getByText('Bet Set Position')).toBeInTheDocument();
    expect(useRoundStore.getState().betSetPosition).toBe('below');

    await user.click(screen.getByText('Right'));

    expect(cookiesSetMock).toHaveBeenCalledWith('betSetPosition', 'right');
    expect(useRoundStore.getState().betSetPosition).toBe('right');
  });

  it('TableModes switches between table and dropdown views and persists', async () => {
    const user = userEvent.setup();
    render(<TableModes />);

    expect(screen.getByText('View Mode')).toBeInTheDocument();
    expect(useRoundStore.getState().tableMode).toBe('normal');

    await user.click(screen.getByText('Dropdown'));

    expect(cookiesSetMock).toHaveBeenCalledWith('tableMode', 'dropdown');
    expect(useRoundStore.getState().tableMode).toBe('dropdown');
  });
});
