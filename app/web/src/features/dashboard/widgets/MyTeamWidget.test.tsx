import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../../test/a11y';
import { JORDAN, LEO, MARCUS, myTeamMock, NINA, SAM, teamPerson } from '../../../test/team';
import { DASHBOARD_WIDGETS } from '../widgets';
import { MyTeamWidget } from './MyTeamWidget';
import { MyTeamQuery } from './queries';

function renderWidget(mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks}>
      <MemoryRouter>
        <MyTeamWidget />
      </MemoryRouter>
    </MockedProvider>,
  );
}

const card = () => screen.getByRole('region', { name: 'My team' });
const section = (name: string) => within(card()).getByRole('region', { name });
const names = (element: HTMLElement) =>
  within(element)
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('MyTeamWidget', () => {
  it('is registered in the side column for everyone', () => {
    expect(DASHBOARD_WIDGETS).toContainEqual({
      id: 'my-team',
      area: 'side',
      order: 10,
      component: MyTeamWidget,
    });
    expect(DASHBOARD_WIDGETS.find((w) => w.id === 'my-team')?.roles).toBeUndefined();
  });

  it('shows an employee their manager and teammates, all linking to profiles', async () => {
    renderWidget([myTeamMock(SAM.id, { manager: JORDAN, directReports: [], peers: [NINA, LEO] })]);
    const reportsTo = await screen.findByRole('region', { name: 'Reports to' });
    expect(within(reportsTo).getByRole('link', { name: 'Jordan Reyes' })).toHaveAttribute(
      'href',
      `/employees/${JORDAN.id}`,
    );
    expect(names(section('Your team'))).toEqual(['Nina Alvarez', 'Leo Park']);
    expect(within(section('Your team')).getByRole('link', { name: 'Leo Park' })).toHaveAttribute(
      'href',
      `/employees/${LEO.id}`,
    );
    // The org chart on their manager, whose team (theirs) opens beneath them.
    expect(within(card()).getByRole('link', { name: 'View team' })).toHaveAttribute(
      'href',
      `/employees/org/${JORDAN.id}`,
    );
  });

  it('shows a manager their reports, with View team on themselves in the org chart', async () => {
    renderWidget([myTeamMock()]);
    expect(await screen.findByRole('region', { name: 'Reports to' })).toHaveTextContent(
      'Marcus Lee',
    );
    expect(names(section('Your team'))).toEqual(['Nina Alvarez', 'Sam Chen', 'Leo Park']);
    expect(within(card()).getByRole('link', { name: 'View team' })).toHaveAttribute(
      'href',
      `/employees/org/${JORDAN.id}`,
    );
  });

  it('passes the axe checks once loaded', async () => {
    renderWidget([myTeamMock()]);
    await screen.findByRole('region', { name: 'Reports to' });
    await expectNoA11yViolations();
  });

  it('shows the CEO only their team', async () => {
    renderWidget([myTeamMock('e-helen', { manager: null, directReports: [MARCUS], peers: [] })]);
    await screen.findByRole('region', { name: 'Your team' });
    expect(screen.queryByRole('region', { name: 'Reports to' })).not.toBeInTheDocument();
    expect(names(section('Your team'))).toEqual(['Marcus Lee']);
    expect(within(card()).getByRole('link', { name: 'View team' })).toHaveAttribute(
      'href',
      '/employees/org/e-helen',
    );
  });

  it('lists five, then "+N more" linking to the profile that lists the whole team', async () => {
    const team = Array.from({ length: 7 }, (_, i) => teamPerson(`p${i}`, `Person ${i}`));
    renderWidget([myTeamMock(JORDAN.id, { directReports: team })]);
    const yourTeam = await screen.findByRole('region', { name: 'Your team' });
    expect(within(yourTeam).getAllByRole('listitem')).toHaveLength(5);
    expect(within(yourTeam).getByRole('link', { name: '+2 more on your team' })).toHaveAttribute(
      'href',
      `/employees/${JORDAN.id}`,
    );
  });

  it('shows a skeleton while loading', () => {
    renderWidget([myTeamMock()]);
    expect(card()).toBeInTheDocument();
    expect(within(card()).queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows an error with Retry, which loads again', async () => {
    renderWidget([{ request: { query: MyTeamQuery }, error: new Error('down') }, myTeamMock()]);
    const alert = await within(card()).findByRole('alert');
    expect(alert).toHaveTextContent("Couldn't load your team");
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('region', { name: 'Your team' })).toBeInTheDocument();
  });
});
