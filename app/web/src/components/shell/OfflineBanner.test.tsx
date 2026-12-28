import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { OfflineBanner } from './OfflineBanner';

const MESSAGE = 'You’re offline. Changes won’t save until you reconnect.';

/** Sets `navigator.onLine` and fires the matching window event, as the browser does. */
function goOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OfflineBanner', () => {
  it('keeps an empty status region while online', () => {
    render(<OfflineBanner />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('shows the message while offline and hides it when the connection returns', () => {
    render(<OfflineBanner />);
    goOnline(false);
    expect(screen.getByRole('status')).toHaveTextContent(MESSAGE);

    goOnline(true);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('passes the axe checks while offline', async () => {
    render(<OfflineBanner />);
    goOnline(false);
    await expectNoA11yViolations();
  });

  it('starts with the message when the page opens offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<OfflineBanner />);
    expect(screen.getByRole('status')).toHaveTextContent(MESSAGE);
  });
});
