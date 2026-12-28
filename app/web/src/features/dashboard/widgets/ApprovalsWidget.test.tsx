import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../test/a11y';
import { LEO_MOVE, NINA_TRIP, queueMock, RAVI_SICK } from '../../../test/approvals';
import { pinToday } from '../../../test/timeOff';
import { ApprovalQueueQuery } from '../../time-off/queries';
import { DASHBOARD_WIDGETS } from '../widgets';
import { ApprovalsWidget } from './ApprovalsWidget';

function renderWidget(mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks}>
      <MemoryRouter>
        <ApprovalsWidget />
      </MemoryRouter>
    </MockedProvider>,
  );
}

const card = () => screen.getByRole('region', { name: 'Approvals' });

describe('ApprovalsWidget', () => {
  afterEach(() => vi.useRealTimers());

  it('is registered above My team in the side column, for managers and admins only', () => {
    expect(DASHBOARD_WIDGETS).toContainEqual({
      id: 'approvals',
      area: 'side',
      order: 5,
      roles: ['MANAGER', 'ADMIN'],
      component: ApprovalsWidget,
    });
  });

  it('counts what waits and lists the oldest three: who, when, how long and the type', async () => {
    pinToday();
    const fourth = { ...LEO_MOVE, id: 'r-leo-2', startDate: '2027-02-01', endDate: '2027-02-01' };
    renderWidget([queueMock([RAVI_SICK, NINA_TRIP, LEO_MOVE, fourth])]);
    expect(card().querySelector('[aria-busy="true"]')).not.toBeNull();

    expect(await within(card()).findByText('4 waiting on you')).toBeInTheDocument();
    const rows = within(card()).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'RKRavi KumarDec 12 – 13 · 0 working daysSick',
      'NANina AlvarezDec 21 – 31 · 7 working daysVacation',
      'LPLeo ParkJan 4 – 5, 2027 · 2 working daysPersonal',
    ]);
    expect(within(card()).getByRole('link', { name: 'Review' })).toHaveAttribute(
      'href',
      '/time-off/approvals',
    );
  });

  it('passes the axe checks once loaded', async () => {
    pinToday();
    renderWidget([queueMock([RAVI_SICK, NINA_TRIP, LEO_MOVE])]);
    await screen.findByText(/Ravi Kumar/);
    await expectNoA11yViolations();
  });

  it('stays, saying "You\'re all caught up", when nothing is waiting', async () => {
    renderWidget([queueMock([])]);
    expect(await within(card()).findByText("You're all caught up")).toBeInTheDocument();
    expect(within(card()).queryByRole('list')).not.toBeInTheDocument();
    expect(within(card()).getByRole('link', { name: 'Review' })).toBeInTheDocument();
  });

  it('shows an error with Retry, which loads the queue', async () => {
    renderWidget([
      { request: { query: ApprovalQueueQuery }, error: new Error('Network down') },
      queueMock([NINA_TRIP]),
    ]);
    fireEvent.click(await within(card()).findByRole('button', { name: 'Retry' }));
    expect(await within(card()).findByText('1 waiting on you')).toBeInTheDocument();
  });
});
