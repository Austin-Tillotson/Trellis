import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import type { Role } from '../../gql/graphql';
import { createCache } from '../../lib/apollo';
import {
  APPROVED_DAY,
  balancesMock,
  BALANCES,
  cancelMock,
  DENIED_DAY,
  leaveRequest,
  nextYearHolidaysMock,
  PENDING_TRIP,
  pinToday,
  requestsMock,
  upcomingHolidaysMock,
} from '../../test/timeOff';
import { timeOffRoutes } from '../../test/timeOffRoutes';
import { viewerMock } from '../../test/viewer';
import { MyLeaveRequestsQuery } from './queries';

beforeEach(pinToday);
afterEach(() => {
  vi.useRealTimers();
});

/**
 * The Time off page at `url`, signed in as `role` with `pending` requests waiting on them. Balances and holidays are always mocked
 * unless `mocks` replaces them. Returns the router and the operations sent, in order.
 */
function renderAt(url: string, role: Role, mocks: MockLink.MockedResponse[], pending = 0) {
  const router = createMemoryRouter(timeOffRoutes, { initialEntries: [url] });
  const operations: string[] = [];
  const recorder = new ApolloLink((operation, forward) => {
    operations.push(operation.operationName ?? '');
    return forward(operation);
  });
  render(
    <MockedProvider
      link={ApolloLink.from([recorder, new MockLink([viewerMock(role, pending), ...mocks])])}
      cache={createCache()}
    >
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return { router, operations };
}

const myTimeOffMocks = (requests = [PENDING_TRIP]) => [
  balancesMock(),
  upcomingHolidaysMock(),
  requestsMock('UPCOMING', requests),
];

/** A request's table row, found by its dates cell (jsdom gives rows no name). */
const row = (name: RegExp) => screen.getByRole('rowheader', { name }).closest('tr')!;
const findRow = async (name: RegExp) =>
  (await screen.findByRole('rowheader', { name })).closest('tr')!;

describe('TimeOffLayout', () => {
  it('gives employees My time off only, and the request link', async () => {
    const { operations } = renderAt('/time-off', 'EMPLOYEE', myTimeOffMocks());
    expect(await screen.findByText('Plan and track your leave')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Time off' })).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Time off views' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['My time off']);
    expect(screen.getByRole('link', { name: 'Request time off' })).toHaveAttribute(
      'href',
      '/time-off?request=new',
    );
    await findRow(/Dec 22/);
    expect(operations).not.toContain('ApprovalQueue');
  });

  it('shows employees the not-found page at /time-off/approvals', async () => {
    renderAt('/time-off/approvals', 'EMPLOYEE', []);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it.each<[Role]>([['MANAGER'], ['ADMIN']])(
    'gives a %s the Approvals tab with its count',
    async (role) => {
      renderAt('/time-off/approvals', role, [], 3);
      expect(await screen.findByRole('link', { name: 'Approvals, 3 waiting' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(screen.getByText("Plan leave and review your team's requests")).toBeInTheDocument();
    },
  );

  it('leaves the count off when nothing is waiting', async () => {
    renderAt('/time-off', 'MANAGER', myTimeOffMocks());
    // The tab only shows once the viewer (which carries the count) has loaded.
    const approvals = await screen.findByRole('link', { name: 'Approvals' });
    expect(approvals).toHaveTextContent(/^Approvals$/);
  });
});

describe('BalanceCards', () => {
  it('shows what is left of each allowance, with a meter, used and pending', async () => {
    renderAt('/time-off', 'EMPLOYEE', myTimeOffMocks());
    const vacation = await screen.findByRole('meter', { name: '6.5 of 20 days left' });
    expect(vacation).toHaveAttribute('aria-valuenow', '6.5');
    const card = vacation.closest('li')!;
    expect(within(card).getByRole('heading', { level: 3, name: 'Vacation' })).toBeInTheDocument();
    expect(card).toHaveTextContent('Resets Jan 1');
    expect(card).toHaveTextContent('6.5 of 20 days left');
    expect(card).toHaveTextContent('7.5 used');
    expect(card).toHaveTextContent('6 pending');
    expect(screen.getAllByRole('meter').map((meter) => meter.getAttribute('aria-label'))).toEqual([
      '6.5 of 20 days left',
      '6 of 8 days left',
      '2 of 4 days left',
    ]);
  });

  it('offers Retry when the balances fail to load', async () => {
    renderAt('/time-off', 'EMPLOYEE', [
      { request: balancesMock().request, error: new Error('Network down') },
      balancesMock(),
      upcomingHolidaysMock(),
      requestsMock('UPCOMING', []),
    ]);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Couldn't load your balances");
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('meter', { name: '6.5 of 20 days left' })).toBeInTheDocument();
  });
});

describe('MyRequestsCard', () => {
  it('lists requests with their dates, line, type, days, status and Cancel', async () => {
    renderAt('/time-off?when=all', 'EMPLOYEE', [
      balancesMock(),
      upcomingHolidaysMock(),
      requestsMock('ALL', [{ ...PENDING_TRIP, startsMidday: true }, APPROVED_DAY, DENIED_DAY]),
    ]);
    const table = await screen.findByRole('table', { name: 'My requests' });
    expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();

    const pending = await findRow(/Dec 22, 2026 – Jan 2, 2027/);
    const dates = within(pending).getByRole('rowheader');
    expect(dates).toHaveTextContent(
      'Dec 22, 2026 – Jan 2, 2027½(half day)Submitted Nov 28 · “Family trip”',
    );
    expect(within(dates).getByTitle('Starts at midday')).toBeInTheDocument();
    expect(within(dates).getByTitle('Submitted Nov 28 · “Family trip”')).toBeInTheDocument();
    expect(pending).toHaveTextContent('Vacation');
    expect(pending).toHaveTextContent('Pending · Marcus');
    expect(
      within(pending).getByRole('button', {
        name: 'Cancel your vacation request for Dec 22, 2026 – Jan 2, 2027',
      }),
    ).toBeInTheDocument();

    expect(row(/Nov 14/)).toHaveTextContent('Approved by Marcus Lee');
    expect(row(/Apr 7/)).toHaveTextContent('Denied · “Release week, can we move this?”');
    // Only pending rows can be cancelled.
    expect(within(table).getAllByRole('button')).toHaveLength(1);
  });

  it('puts My requests in a box that scrolls sideways, so a wide table never widens the page', async () => {
    renderAt('/time-off?when=all', 'EMPLOYEE', [
      balancesMock(),
      upcomingHolidaysMock(),
      requestsMock('ALL', [PENDING_TRIP]),
    ]);
    const table = await screen.findByRole('table', { name: 'My requests' });
    expect(table.parentElement?.className).toMatch(/data-table-scroll/);
  });

  it('passes the axe checks with balances, requests and holidays loaded', async () => {
    renderAt('/time-off?when=all', 'EMPLOYEE', [
      balancesMock(),
      upcomingHolidaysMock(),
      requestsMock('ALL', [PENDING_TRIP, APPROVED_DAY, DENIED_DAY]),
    ]);
    await screen.findByRole('table', { name: 'My requests' });
    await findRow(/Dec 22, 2026/);
    await expectNoA11yViolations();
  });

  it('passes the axe checks with the cancel dialog open', async () => {
    renderAt('/time-off', 'EMPLOYEE', myTimeOffMocks());
    fireEvent.click(await screen.findByRole('button', { name: /^Cancel your vacation request/ }));
    await screen.findByRole('dialog');
    await expectNoA11yViolations();
  });

  it('keeps the filter in the URL, replacing the entry', async () => {
    const { router } = renderAt('/time-off', 'EMPLOYEE', [
      ...myTimeOffMocks(),
      requestsMock('PAST', [DENIED_DAY]),
    ]);
    await findRow(/Dec 22/);
    fireEvent.click(screen.getByRole('radio', { name: 'Past' }));
    expect(await findRow(/Apr 7/)).toBeInTheDocument();
    expect(router.state.location.search).toBe('?when=past');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(screen.queryByRole('rowheader', { name: /Dec 22/ })).not.toBeInTheDocument();
  });

  it.each<['UPCOMING' | 'PAST' | 'ALL', string, string, string, boolean]>([
    ['UPCOMING', '', 'No upcoming time off', 'Requests you make will show up here.', true],
    [
      'PAST',
      '?when=past',
      'No past time off',
      'Requests you make will show up here once they’re over.',
      false,
    ],
    ['ALL', '?when=all', 'No time off yet', 'Requests you make will show up here.', false],
  ])('says so when there are no %s requests', async (when, search, title, text, offersRequest) => {
    renderAt(`/time-off${search}`, 'EMPLOYEE', [
      balancesMock(),
      upcomingHolidaysMock(),
      requestsMock(when, []),
    ]);
    expect(await screen.findByText(title)).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'My requests' });
    expect(within(card).getByText(text)).toBeInTheDocument();
    expect(within(card).queryAllByRole('link', { name: 'Request time off' })).toHaveLength(
      offersRequest ? 1 : 0,
    );
  });

  it('cancels after confirming, refetching the requests and the balances', async () => {
    const cancelled = {
      ...PENDING_TRIP,
      status: 'CANCELLED',
      canCancel: false,
      cancelledAt: '2026-12-15T19:00:00.000Z',
    } as const;
    const { operations } = renderAt('/time-off', 'EMPLOYEE', [
      ...myTimeOffMocks(),
      cancelMock(PENDING_TRIP),
      requestsMock('UPCOMING', [cancelled]),
      balancesMock([{ ...BALANCES[0]!, pending: 0 }, BALANCES[1]!, BALANCES[2]!]),
    ]);
    const cancel = await screen.findByRole('button', { name: /^Cancel your vacation request/ });
    fireEvent.click(cancel);
    const dialog = screen.getByRole('dialog', { name: 'Cancel request?' });
    expect(dialog).toHaveTextContent(
      'Cancel your vacation request for Dec 22, 2026 – Jan 2, 2027?',
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel request' }));
    expect(await screen.findByRole('meter', { name: '12.5 of 20 days left' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const trip = row(/Dec 22/);
    expect(trip).toHaveTextContent('Cancelled Dec 15');
    expect(trip).toHaveTextContent('Cancelled');
    expect(within(trip).queryByRole('button')).not.toBeInTheDocument();
    // Focus goes to the row, since its Cancel button is gone, and the change is announced.
    expect(within(trip).getByRole('rowheader')).toHaveFocus();
    expect(
      screen.getByText('Cancelled your vacation request for Dec 22, 2026 – Jan 2, 2027.'),
    ).toHaveAttribute('role', 'status');
    expect(operations.filter((name) => name === 'MyLeaveBalances')).toHaveLength(2);
  });

  it('keeps the request when the dialog is dismissed', async () => {
    const { operations } = renderAt('/time-off', 'EMPLOYEE', myTimeOffMocks());
    const cancel = await screen.findByRole('button', { name: /^Cancel your vacation request/ });
    cancel.focus();
    fireEvent.click(cancel);
    fireEvent.click(screen.getByRole('button', { name: 'Keep request' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(operations).not.toContain('CancelTimeOffRequest');
    expect(screen.getByRole('button', { name: /^Cancel your vacation request/ })).toHaveFocus();
  });

  it("shows the API's message when the request was decided meanwhile, refetching both", async () => {
    const decided = {
      ...PENDING_TRIP,
      status: 'APPROVED',
      canCancel: false,
      decidedBy: { __typename: 'Employee', id: 'e-marcus', displayName: 'Marcus Lee' },
    } as const;
    renderAt('/time-off', 'EMPLOYEE', [
      ...myTimeOffMocks(),
      {
        request: cancelMock(PENDING_TRIP).request,
        result: {
          errors: [
            { message: 'This request has already been decided.', extensions: { code: 'CONFLICT' } },
          ],
        },
      },
      {
        request: { query: MyLeaveRequestsQuery, variables: { when: 'UPCOMING' } },
        result: { data: { myLeaveRequests: [decided] } },
      },
      // Marcus approved its 6 days: they move from pending to used.
      balancesMock([{ ...BALANCES[0]!, used: 13.5, pending: 0 }, BALANCES[1]!, BALANCES[2]!]),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: /^Cancel your vacation request/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'This request has already been decided.',
    );
    expect(
      within(dialog).queryByRole('button', { name: 'Cancel request' }),
    ).not.toBeInTheDocument();
    expect(await screen.findByText('Approved by Marcus Lee')).toBeInTheDocument();
    const vacation = screen.getByRole('meter', { name: '6.5 of 20 days left' }).closest('li')!;
    await waitFor(() => expect(vacation).toHaveTextContent('13.5 used'));
    expect(vacation).toHaveTextContent('0 pending');
  });

  it('offers Retry when the requests fail to load', async () => {
    renderAt('/time-off', 'EMPLOYEE', [
      balancesMock(),
      upcomingHolidaysMock(),
      { request: requestsMock('UPCOMING', []).request, error: new Error('Network down') },
      requestsMock('UPCOMING', [leaveRequest({ id: 'r-1' })]),
    ]);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Couldn't load your requests");
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await findRow(/Feb 15, 2027/)).toBeInTheDocument();
  });
});

describe('HolidaysCard', () => {
  it('lists the next five holidays, and switches to next year and back', async () => {
    renderAt('/time-off', 'EMPLOYEE', [...myTimeOffMocks(), nextYearHolidaysMock()]);
    const card = await screen.findByRole('region', { name: 'Company holidays' });
    await within(card).findByText('Christmas Eve');
    const upcoming = within(card).getByRole('list', { name: 'Upcoming' });
    const names = () =>
      within(card)
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    expect(names()).toEqual([
      'Dec24Christmas EveThursday',
      'Dec25Christmas DayFriday',
      "Dec31New Year's EveThursday",
      "Jan1New Year's DayFriday",
      'Jan18Martin Luther King Jr. DayMonday',
    ]);
    expect(within(upcoming).getAllByRole('listitem')[0]!.querySelector('time')).toHaveAttribute(
      'dateTime',
      '2026-12-24',
    );
    // Nothing announced on first load.
    expect(within(card).getByRole('status')).toBeEmptyDOMElement();

    const toggle = within(card).getByRole('button', { name: 'Show 2027 holidays' });
    toggle.focus();
    fireEvent.click(toggle);
    expect(await within(card).findByText("Presidents' Day")).toBeInTheDocument();
    expect(within(card).getByRole('list', { name: '2027' })).toBeInTheDocument();
    expect(names()).toHaveLength(3);
    expect(names()[2]).toBe("Feb15Presidents' DayMonday");
    expect(within(card).getByRole('status')).toHaveTextContent('2027 holidays');
    const back = within(card).getByRole('button', { name: 'Show upcoming holidays' });
    expect(back).toBe(toggle);
    expect(back).toHaveFocus();

    fireEvent.click(back);
    expect(await within(card).findByText('Christmas Eve')).toBeInTheDocument();
    expect(within(card).getByRole('status')).toHaveTextContent('Upcoming holidays');
  });
});
