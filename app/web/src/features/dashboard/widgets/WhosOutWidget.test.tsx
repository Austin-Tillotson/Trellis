import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../test/a11y';
import type { AbsenceScope } from '../../../gql/graphql';
import { pinToday } from '../../../test/timeOff';
import { DASHBOARD_WIDGETS } from '../widgets';
import { WhosOutQuery } from './queries';
import { WhosOutWidget } from './WhosOutWidget';

// pinToday: noon on Tue Dec 15, 2026, so the week is Mon Dec 14 – Fri Dec 18.
const THIS_WEEK = { from: '2026-12-14', to: '2026-12-18' };
const NEXT_WEEK = { from: '2026-12-21', to: '2026-12-25' };

function absence(name: string, startDate: string, endDate: string) {
  const id = `e-${name.toLowerCase()}`;
  return {
    __typename: 'Absence',
    id: `a-${id}-${startDate}`,
    startDate,
    endDate,
    employee: {
      __typename: 'Employee',
      id,
      displayName: name,
      initials: name.slice(0, 2).toUpperCase(),
      avatarColor: '#60a5fa',
    },
  } as const;
}

function whosOutMock(
  scope: AbsenceScope,
  absences: ReturnType<typeof absence>[],
  week = THIS_WEEK,
): MockLink.MockedResponse {
  return {
    request: { query: WhosOutQuery, variables: { ...week, scope } },
    result: { data: { whosOut: absences } },
  };
}

function renderWidget(mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks}>
      <MemoryRouter>
        <WhosOutWidget />
      </MemoryRouter>
    </MockedProvider>,
  );
}

const card = (title = "Who's out this week") => screen.getByRole('region', { name: title });
const rows = () =>
  within(card())
    .getAllByRole('listitem')
    .map((row) => `${within(row).getByRole('link').textContent}: ${row.lastChild?.textContent}`);
const scope = (name: string) => within(card()).getByRole('radio', { name });

const TEAM = [
  absence('Sam', '2026-12-10', '2026-12-16'),
  absence('Nina', '2026-12-17', '2026-12-17'),
  absence('Nina', '2026-12-14', '2026-12-14'),
];

describe('WhosOutWidget', () => {
  afterEach(() => vi.useRealTimers());

  it('is registered in the main column for everyone', () => {
    expect(DASHBOARD_WIDGETS).toContainEqual({
      id: 'whos-out',
      area: 'main',
      order: 20,
      component: WhosOutWidget,
    });
    expect(DASHBOARD_WIDGETS.find((w) => w.id === 'whos-out')?.roles).toBeUndefined();
  });

  it("shows the team's week by default: one row per person, the days clipped to the week", async () => {
    pinToday();
    renderWidget([whosOutMock('MY_TEAM', TEAM)]);
    expect(card().querySelector('[aria-busy="true"]')).not.toBeNull();

    await within(card()).findByRole('list');
    expect(rows()).toEqual(['Nina: Mon, Thu', 'Sam: Mon – Wed']);
    expect(within(card()).getByRole('link', { name: 'Sam' })).toHaveAttribute(
      'href',
      '/employees/e-sam',
    );
    expect(scope('My team')).toBeChecked();
  });

  it('passes the axe checks once loaded', async () => {
    pinToday();
    renderWidget([whosOutMock('MY_TEAM', TEAM)]);
    await waitFor(() => expect(card().querySelector('[aria-busy="true"]')).toBeNull());
    await expectNoA11yViolations();
  });

  it('falls back to Everyone when nobody on the team is out, and switches on request', async () => {
    pinToday();
    renderWidget([
      whosOutMock('MY_TEAM', []),
      whosOutMock('COMPANY', [absence('Omar', '2026-12-14', '2026-12-18')]),
    ]);
    expect(await within(card()).findByText('All week')).toBeInTheDocument();
    expect(rows()).toEqual(['Omar: All week']);
    expect(scope('Everyone')).toBeChecked();

    // Picking My team keeps it, empty as it is.
    fireEvent.click(scope('My team'));
    expect(scope('My team')).toBeChecked();
    expect(within(card()).getByText("Everyone's in this week")).toBeInTheDocument();
  });

  it('shows at most 8 rows, then "+N more" as plain text', async () => {
    pinToday();
    const names = ['Ana', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'];
    renderWidget([
      whosOutMock(
        'MY_TEAM',
        names.map((name) => absence(name, '2026-12-15', '2026-12-15')),
      ),
    ]);
    await within(card()).findByRole('list');
    expect(within(card()).getAllByRole('listitem')).toHaveLength(8);
    const more = within(card()).getByText('+2 more');
    expect(more.closest('a')).toBeNull();
  });

  it('looks at next week from Friday afternoon, in its title and empty state', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T19:00:00Z')); // Fri Dec 18, 12:00 in Denver.
    renderWidget([whosOutMock('MY_TEAM', [], NEXT_WEEK), whosOutMock('COMPANY', [], NEXT_WEEK)]);
    expect(
      await within(card("Who's out next week")).findByText("Everyone's in next week"),
    ).toBeInTheDocument();
  });

  it('shows an error with Retry, which loads the week', async () => {
    pinToday();
    renderWidget([
      {
        request: { query: WhosOutQuery, variables: { ...THIS_WEEK, scope: 'MY_TEAM' } },
        error: new Error('Network down'),
      },
      whosOutMock('MY_TEAM', TEAM),
    ]);
    fireEvent.click(await within(card()).findByRole('button', { name: 'Retry' }));
    await within(card()).findByRole('list');
    expect(rows()).toEqual(['Nina: Mon, Thu', 'Sam: Mon – Wed']);
  });
});
