import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../test/a11y';
import {
  APPROVED_DAY,
  balancesMock,
  leaveRequest,
  PENDING_TRIP,
  pinToday,
  requestsMock,
} from '../../../test/timeOff';
import { MyLeaveBalancesQuery } from '../../time-off/queries';
import { DASHBOARD_WIDGETS } from '../widgets';
import { TimeOffStatsWidget } from './TimeOffStatsWidget';

function renderWidget(mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks}>
      <MemoryRouter>
        <TimeOffStatsWidget />
      </MemoryRouter>
    </MockedProvider>,
  );
}

const region = () => screen.getByRole('region', { name: 'Time off' });
const tile = (label: string) => screen.getByRole('link', { name: new RegExp(`^${label}`) });

describe('TimeOffStatsWidget', () => {
  afterEach(() => vi.useRealTimers());

  it('is registered first in the stats row, for everyone', () => {
    expect(DASHBOARD_WIDGETS).toContainEqual({
      id: 'time-off-stats',
      area: 'stats',
      order: 10,
      component: TimeOffStatsWidget,
    });
    expect(DASHBOARD_WIDGETS.find((w) => w.id === 'time-off-stats')?.roles).toBeUndefined();
  });

  it('shows placeholder tiles, then vacation left, pending requests and Request time off', async () => {
    pinToday();
    // A later pending request, so "Next" has to be the soonest (the API sends them soonest first).
    const later = leaveRequest({ id: 'r-later', startDate: '2027-03-01', endDate: '2027-03-05' });
    renderWidget([balancesMock(), requestsMock('UPCOMING', [PENDING_TRIP, APPROVED_DAY, later])]);
    expect(region()).toHaveAttribute('aria-busy', 'true');

    const vacation = await screen.findByRole('link', { name: /^Vacation left/ });
    expect(region()).not.toHaveAttribute('aria-busy');
    // The same numbers as the Time off page's balance card: 20 − 7.5 used − 6 pending.
    expect(vacation).toHaveTextContent('Vacation left6.5 of 20 days');
    expect(
      within(vacation).getByRole('meter', { name: '6.5 of 20 days left' }),
    ).toBeInTheDocument();
    expect(vacation).toHaveAttribute('href', '/time-off');

    const pending = tile('Pending requests');
    expect(pending).toHaveTextContent('Pending requests2Next: Dec 22, 2026 – Jan 2, 2027');
    expect(pending).toHaveAttribute('href', '/time-off');

    expect(tile('Request time off')).toHaveAttribute('href', '/time-off?request=new');
  });

  it('passes the axe checks once loaded', async () => {
    pinToday();
    renderWidget([balancesMock(), requestsMock('UPCOMING', [PENDING_TRIP, APPROVED_DAY])]);
    await waitFor(() => expect(region()).not.toHaveAttribute('aria-busy'));
    await expectNoA11yViolations();
  });

  it('says "None" with no pending requests', async () => {
    renderWidget([balancesMock(), requestsMock('UPCOMING', [APPROVED_DAY])]);
    expect(await screen.findByRole('link', { name: /^Pending requests/ })).toHaveTextContent(
      'Pending requests0None',
    );
  });

  it('shows an error with Retry, which works while the other query is still loading', async () => {
    renderWidget([
      { request: { query: MyLeaveBalancesQuery }, error: new Error('Network down') },
      // Still loading when Retry is pressed: it mustn't disable Retry, or be sent again.
      { ...requestsMock('UPCOMING', []), delay: 300 },
      balancesMock(),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: /^Vacation left/ })).toBeInTheDocument();
  });
});
