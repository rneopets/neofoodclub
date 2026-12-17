import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { render, screen } from '../../../../test/utils';
import { useRoundStore } from '../../../stores';
import CopyDomainToggle from '../CopyDomainToggle';
import LogitModelToggle from '../LogitModelToggle';
import StickyPlaceBetButtonsToggle from '../StickyPlaceBetButtonsToggle';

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

describe('SettingsSwitch-backed setting toggles', () => {
  beforeEach(() => {
    cookiesSetMock.mockClear();
    useRoundStore.setState({
      useWebDomain: false,
      stickyPlaceBetButtons: false,
      useLogitModel: false,
    });
  });

  it('CopyDomainToggle flips the store flag and persists the cookie on each click', async () => {
    const user = userEvent.setup();
    render(<CopyDomainToggle />);

    expect(screen.getByText('Copy Domain With Bets')).toBeInTheDocument();
    expect(useRoundStore.getState().useWebDomain).toBe(false);

    await user.click(screen.getByText('Copy Domain With Bets'));

    expect(cookiesSetMock).toHaveBeenCalledWith('useWebDomain', true);
    expect(useRoundStore.getState().useWebDomain).toBe(true);

    await user.click(screen.getByText('Copy Domain With Bets'));

    expect(cookiesSetMock).toHaveBeenLastCalledWith('useWebDomain', false);
    expect(useRoundStore.getState().useWebDomain).toBe(false);
  });

  it('StickyPlaceBetButtonsToggle flips the store flag and persists the cookie', async () => {
    const user = userEvent.setup();
    render(<StickyPlaceBetButtonsToggle />);

    expect(screen.getByText('Sticky Bet Page Buttons')).toBeInTheDocument();

    await user.click(screen.getByText('Sticky Bet Page Buttons'));

    expect(cookiesSetMock).toHaveBeenCalledWith('stickyPlaceBetButtons', true);
    expect(useRoundStore.getState().stickyPlaceBetButtons).toBe(true);
  });

  it('LogitModelToggle flips the model flag and persists the cookie', async () => {
    const user = userEvent.setup();
    render(<LogitModelToggle />);

    expect(screen.getByText('Experimental Model')).toBeInTheDocument();

    await user.click(screen.getByText('Experimental Model'));

    expect(cookiesSetMock).toHaveBeenCalledWith('useLogitModel', true);
    expect(useRoundStore.getState().useLogitModel).toBe(true);
  });
});
