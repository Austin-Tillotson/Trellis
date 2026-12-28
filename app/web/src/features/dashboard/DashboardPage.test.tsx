import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import type { Role } from '../../gql/graphql';
import { viewerMock } from '../../test/viewer';
import { ViewerQuery } from '../viewer/queries';
import { DashboardPage } from './DashboardPage';
import type { DashboardWidget } from './widgets';

/** Renders the dashboard with these widgets: none by default, so the real ones load no data. */
function renderDashboard(mocks: MockLink.MockedResponse[], widgets: DashboardWidget[] = []) {
  return render(
    <MockedProvider mocks={mocks}>
      <DashboardPage widgets={widgets} />
    </MockedProvider>,
  );
}

/** A widget that just names itself, so tests can see where it was put. */
function testWidget(
  id: string,
  area: DashboardWidget['area'],
  order = 1,
  roles?: readonly Role[],
): DashboardWidget {
  return { id, area, order, roles, component: () => <p data-testid={id}>{id}</p> };
}

const EMPTY_TITLE = 'Your dashboard is just getting started';

// A Wednesday morning, in local time.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 9, 9, 30));
});
afterEach(() => vi.useRealTimers());

describe('DashboardPage', () => {
  it.each([
    ['EMPLOYEE', 'Good morning, Sam', 'Software Engineer · Engineering · Wednesday, December 9'],
    [
      'MANAGER',
      'Good morning, Jordan',
      'Engineering Manager · Engineering · Wednesday, December 9',
    ],
    ['ADMIN', 'Good morning, Priya', 'Head of People · People Ops · Wednesday, December 9'],
  ] as const)(
    'greets the %s demo person with their title and department',
    async (role, greeting, subtitle) => {
      renderDashboard([viewerMock(role)]);

      expect(await screen.findByRole('heading', { level: 1, name: greeting })).toBeInTheDocument();
      expect(screen.getByText(subtitle)).toBeInTheDocument();
    },
  );

  it('greets by the time of day', async () => {
    vi.setSystemTime(new Date(2026, 11, 9, 19, 0));
    renderDashboard([viewerMock('MANAGER')]);
    expect(
      await screen.findByRole('heading', { name: 'Good evening, Jordan' }),
    ).toBeInTheDocument();
  });

  it('shows the empty state when there are no widgets', async () => {
    renderDashboard([viewerMock()], []);
    expect(await screen.findByText(EMPTY_TITLE)).toBeInTheDocument();
  });

  it('shows a placeholder while loading', () => {
    renderDashboard([viewerMock()]);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your dashboard');
    expect(screen.queryByText(EMPTY_TITLE)).not.toBeInTheDocument();
  });

  it('shows an error with Try again, which reloads', async () => {
    renderDashboard([
      { request: { query: ViewerQuery }, error: new Error('Network down') },
      viewerMock('ADMIN'),
    ]);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t load your dashboard.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { name: 'Good morning, Priya' })).toBeInTheDocument();
  });

  it('passes the axe checks with widgets in every area', async () => {
    renderDashboard(
      [viewerMock('MANAGER')],
      [testWidget('balance', 'stats'), testWidget('news', 'main'), testWidget('team', 'side')],
    );
    await screen.findByTestId('balance');
    await expectNoA11yViolations();
  });

  it('puts registry widgets in their areas, in order, instead of the empty state', async () => {
    const { container } = renderDashboard(
      [viewerMock('MANAGER')],
      [
        testWidget('balance', 'stats'),
        testWidget('news', 'main', 2),
        testWidget('approvals', 'main', 1, ['MANAGER']),
        testWidget('team', 'side'),
      ],
    );

    await screen.findByTestId('balance');
    expect(screen.queryByText(EMPTY_TITLE)).not.toBeInTheDocument();
    const area = (name: string) => container.querySelector(`[class*="dashboard__${name}"]`);
    expect(area('stats')).toContainElement(screen.getByTestId('balance'));
    expect(area('side')).toContainElement(screen.getByTestId('team'));
    expect(
      [...(area('main')?.querySelectorAll('[data-testid]') ?? [])].map((el) => el.textContent),
    ).toEqual(['approvals', 'news']);
  });

  it("hides widgets meant for other roles, and shows the empty state if that's all of them", async () => {
    renderDashboard([viewerMock('EMPLOYEE')], [testWidget('approvals', 'main', 1, ['MANAGER'])]);

    expect(await screen.findByText(EMPTY_TITLE)).toBeInTheDocument();
    expect(screen.queryByTestId('approvals')).not.toBeInTheDocument();
  });
});
