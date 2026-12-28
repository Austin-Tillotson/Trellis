import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { createCache } from '../../lib/apollo';
import {
  employeeRow,
  employeesMock,
  filterOptionsMock,
  GRAPHQL_SKILL,
  JORDAN_ID,
  NINA_ID,
  personSummary,
  profile,
  profileMock,
} from '../../test/employees';
import { orgChartMock, orgPersonMocks } from '../../test/orgChart';
import { viewerMock } from '../../test/viewer';
import { NARROW_SCREEN } from './ProfilePanel';
import { EmployeeProfileQuery } from './queries';
import { employeesRoutes } from '../../test/employeesRoutes';

// Her row agrees with her profile (same manager), as the API's data does: the cache shares one
// Employee entry between them, so a mismatch would make the profile look incomplete.
const JORDAN_AS_MANAGER = { __typename: 'Employee', id: JORDAN_ID, displayName: 'Jordan Reyes' };
const NINA_ROW = employeeRow(1, {
  id: NINA_ID,
  displayName: 'Nina Alvarez',
  manager: JORDAN_AS_MANAGER,
});
const JORDAN = profile({
  id: JORDAN_ID,
  displayName: 'Jordan Reyes',
  jobTitle: 'Engineering Manager',
  manager: null,
  directReports: [personSummary(NINA_ID, 'Nina Alvarez', 'Senior Software Engineer')],
  reportingChain: [],
});

/** The Employees page at `url`, with the directory answered and these extra mocks. */
function renderAt(url: string, mocks: MockLink.MockedResponse[]) {
  const router = createMemoryRouter(employeesRoutes, { initialEntries: [url] });
  render(
    <MockedProvider
      mocks={[filterOptionsMock(), employeesMock({ rows: [NINA_ROW] }), ...mocks]}
      cache={createCache()}
    >
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return router;
}

function panel() {
  return screen.getByRole('complementary');
}

afterEach(() => vi.restoreAllMocks());

describe('ProfilePanel', () => {
  it('offers admins "Edit in Admin" for the person shown', async () => {
    renderAt(`/employees/${NINA_ID}`, [profileMock(NINA_ID, profile()), viewerMock('ADMIN')]);
    const link = await within(
      await screen.findByRole('complementary', { name: 'Nina Alvarez' }),
    ).findByRole('link', { name: 'Edit in Admin' });
    expect(link).toHaveAttribute('href', `/admin/employees/${NINA_ID}`);
  });

  it('offers no "Edit in Admin" to anyone else', async () => {
    for (const role of ['EMPLOYEE', 'MANAGER'] as const) {
      renderAt(`/employees/${NINA_ID}`, [profileMock(NINA_ID, profile()), viewerMock(role)]);
      const shown = await screen.findByRole('complementary', { name: 'Nina Alvarez' });
      // Wait for the viewer, so the link isn't missing only because it hasn't loaded.
      await waitFor(() => expect(within(shown).getByRole('link', { name: 'Email' })).toBeVisible());
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
      expect(within(shown).queryByRole('link', { name: 'Edit in Admin' })).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('shows nothing without an employee in the URL', async () => {
    renderAt('/employees', []);
    await screen.findByRole('link', { name: 'Nina Alvarez' });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('shows a skeleton, then the profile, named by the person', async () => {
    renderAt(`/employees/${NINA_ID}`, [profileMock(NINA_ID, profile())]);
    expect(panel()).toHaveAccessibleName('Employee profile');
    expect(panel()).toHaveAttribute('aria-busy', 'true');

    expect(await within(panel()).findByRole('heading', { name: 'Nina Alvarez' })).toBeVisible();
    expect(screen.getByRole('complementary', { name: 'Nina Alvarez' })).not.toHaveAttribute(
      'aria-busy',
    );
  });

  it('passes the axe checks with a profile open', async () => {
    renderAt(`/employees/${NINA_ID}`, [profileMock(NINA_ID, profile())]);
    await within(panel()).findByRole('heading', { name: 'Nina Alvarez' });
    await expectNoA11yViolations();
  });

  it('leaves focus alone on a page opened at a profile', async () => {
    renderAt(`/employees/${NINA_ID}`, [profileMock(NINA_ID, profile())]);
    const heading = await within(panel()).findByRole('heading', { name: 'Nina Alvarez' });
    expect(heading).not.toHaveFocus();
  });

  it('opens the manager, moving focus to them, and Back returns to the person before', async () => {
    const router = renderAt(`/employees/${NINA_ID}?q=al`, [
      profileMock(NINA_ID, profile()),
      profileMock(JORDAN_ID, JORDAN),
      employeesMock({ filter: { search: 'al' }, rows: [NINA_ROW] }),
    ]);
    const reportsTo = await screen.findByRole('region', { name: 'Reports to' });
    fireEvent.click(within(reportsTo).getByRole('link', { name: 'Jordan Reyes' }));

    expect(router.state.location.pathname).toBe(`/employees/${JORDAN_ID}`);
    expect(router.state.location.search).toBe('?q=al');
    const jordan = await within(panel()).findByRole('heading', { name: 'Jordan Reyes' });
    await waitFor(() => expect(jordan).toHaveFocus());
    expect(screen.queryByRole('region', { name: 'Reports to' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Direct reports · 1' })).toBeInTheDocument();

    await router.navigate(-1);
    const nina = await within(panel()).findByRole('heading', { name: 'Nina Alvarez' });
    await waitFor(() => expect(nina).toHaveFocus());
  });

  it('opens the org chart from In org chart, with the person selected', async () => {
    // The org chart test data's Nina has the ID "nina".
    const router = renderAt('/employees/nina', [
      profileMock('nina', profile({ id: 'nina' })),
      viewerMock('EMPLOYEE'),
      orgChartMock(),
      ...orgPersonMocks(),
    ]);
    const inChart = await within(panel()).findByRole('link', { name: 'In org chart' });
    expect(inChart).toHaveAttribute('href', '/employees/org/nina');

    fireEvent.click(inChart);
    expect(router.state.location.pathname).toBe('/employees/org/nina');
    const nina = await screen.findByRole('treeitem', { name: 'Nina Alvarez' });
    expect(nina).toHaveAttribute('aria-selected', 'true');
    // Phone-sized in tests, so the person card is the drawer.
    expect(screen.getByRole('dialog', { name: 'Nina Alvarez' })).toBeInTheDocument();
  });

  it('filters the directory by a skill from the profile, keeping it open', async () => {
    const router = renderAt(`/employees/${NINA_ID}`, [
      profileMock(NINA_ID, profile()),
      employeesMock({ filter: { skillIds: [GRAPHQL_SKILL.id] }, rows: [NINA_ROW] }),
    ]);
    const skills = await screen.findByRole('region', { name: 'Skills' });
    fireEvent.click(within(skills).getByRole('link', { name: 'Show employees with GraphQL' }));

    expect(router.state.location.pathname).toBe(`/employees/${NINA_ID}`);
    expect(router.state.location.search).toBe(`?skill=${GRAPHQL_SKILL.id}`);
    expect(await screen.findByRole('button', { name: 'Remove GraphQL' })).toBeInTheDocument();
  });

  it('closes to the directory with the filters kept, focusing the row it was opened from', async () => {
    const router = renderAt('/employees?q=al', [
      employeesMock({ filter: { search: 'al' }, rows: [NINA_ROW] }),
      profileMock(NINA_ID, profile()),
    ]);
    const row = await screen.findByRole('link', { name: 'Nina Alvarez' });
    row.focus();
    fireEvent.click(row);
    fireEvent.click(await within(panel()).findByRole('button', { name: 'Close profile' }));

    expect(router.state.location.pathname).toBe('/employees');
    expect(router.state.location.search).toBe('?q=al');
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nina Alvarez' })).toHaveFocus();
  });

  it('says when the employee does not exist, with a way back', async () => {
    renderAt('/employees/not-an-id?q=al', [
      profileMock('not-an-id', null),
      employeesMock({ filter: { search: 'al' }, rows: [NINA_ROW] }),
    ]);
    expect(
      await within(panel()).findByText("This employee doesn't exist or has left"),
    ).toBeInTheDocument();
    expect(within(panel()).getByRole('link', { name: 'Back to all employees' })).toHaveAttribute(
      'href',
      '/employees?q=al',
    );
    expect(within(panel()).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an error with Retry, which loads again', async () => {
    renderAt(`/employees/${NINA_ID}`, [
      {
        request: { query: EmployeeProfileQuery, variables: { id: NINA_ID } },
        error: new Error('down'),
      },
      profileMock(NINA_ID, profile()),
    ]);
    const alert = await within(panel()).findByRole('alert');
    expect(alert).toHaveTextContent("Couldn't load this profile");
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await within(panel()).findByRole('heading', { name: 'Nina Alvarez' })).toBeVisible();
  });

  it('opens in a drawer on narrow screens, closed by the drawer', async () => {
    const matchMedia = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...matchMedia(query),
      matches: query === NARROW_SCREEN,
    }));
    const router = renderAt(`/employees/${NINA_ID}`, [profileMock(NINA_ID, profile())]);

    const drawer = await screen.findByRole('dialog', { name: 'Employee profile' });
    expect(await within(drawer).findByRole('heading', { name: 'Nina Alvarez' })).toBeVisible();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    // The drawer has its own close button, so the profile's isn't shown.
    expect(within(drawer).queryByRole('button', { name: 'Close profile' })).not.toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Close' }));
    expect(router.state.location.pathname).toBe('/employees');
    await waitFor(() =>
      expect((document.querySelector('dialog') as HTMLDialogElement).open).toBe(false),
    );
  });
});
