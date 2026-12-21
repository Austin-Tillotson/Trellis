import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../lib/auth/AuthProvider';
import { signInForTest } from '../test/auth';
import { employeeRows, employeesMock, filterOptionsMock } from '../test/employees';
import { adminEmployeesMock, adminFormOptionsMock, adminRows } from '../test/admin';
import { orgChartMock } from '../test/orgChart';
import { viewerMock } from '../test/viewer';
import type { Role } from '../gql/graphql';
import { routes } from './router';

/**
 * For the first wait on a page that loads lazily (a route `lazy()` or `lazyPage`): its first import
 * is cold, and under load (parallel test runs) it can take longer than findBy's 1-second default
 * (IMP-086). Kept under Vitest's 5-second test timeout, so a real failure still shows this wait.
 */
const LAZY_ROUTE = { timeout: 4000 };

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthProvider>
      <MockedProvider
        mocks={[
          viewerMock(),
          filterOptionsMock(),
          employeesMock({ rows: employeeRows(1, 2) }),
          orgChartMock(),
        ]}
      >
        <RouterProvider router={router} />
      </MockedProvider>
    </AuthProvider>,
  );
  return router;
}

describe('routes', () => {
  it('shows the 404 page for an unknown URL', async () => {
    renderAt('/this/does/not/exist');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
  });

  it('redirects to /login from / when signed out', async () => {
    const router = renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Pick a role to explore' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('shows the home page when signed in', async () => {
    signInForTest();
    renderAt('/');
    expect(await screen.findByRole('heading', { name: /^Good \w+, Sam$/ })).toBeInTheDocument();
  });

  it('shows the Employees page, with and without an open profile, under the Employees nav item', async () => {
    signInForTest();
    const router = renderAt('/employees');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Employees' }, LAZY_ROUTE),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
    const nav = screen.getAllByRole('link', { name: 'Employees' });
    expect(nav.some((link) => link.getAttribute('aria-current') === 'page')).toBe(true);

    await router.navigate('/employees/abc');
    expect(screen.getByRole('heading', { level: 1, name: 'Employees' })).toBeInTheDocument();
  });

  it('shows the Org chart tab at /employees/org, not a profile called "org"', async () => {
    signInForTest();
    renderAt('/employees/org');
    expect(await screen.findByRole('tree', { name: 'Org chart' }, LAZY_ROUTE)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Employees' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Org chart' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('table', { name: 'Employees' })).not.toBeInTheDocument();
  });

  it('shows the Announcements page under its nav item', async () => {
    signInForTest();
    renderAt('/announcements');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Announcements' }, LAZY_ROUTE),
    ).toBeInTheDocument();
    const nav = screen.getAllByRole('link', { name: 'Announcements' });
    expect(nav.some((link) => link.getAttribute('aria-current') === 'page')).toBe(true);
  });

  it('redirects /employees to /login when signed out', async () => {
    const router = renderAt('/employees');
    expect(await screen.findByRole('heading', { name: 'Pick a role to explore' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('redirects from /login to / when already signed in', async () => {
    signInForTest();
    const router = renderAt('/login');
    expect(await screen.findByRole('heading', { name: /^Good \w+, Sam$/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  describe('Admin › Employees', () => {
    /** The app signed in as `role` at `path`, recording the name of every query sent. */
    function renderAdminAs(role: Role, path: string) {
      signInForTest();
      const operations: string[] = [];
      const recorder = new ApolloLink((operation, forward) => {
        operations.push(operation.operationName ?? '');
        return forward(operation);
      });
      const mocks = [
        viewerMock(role),
        adminFormOptionsMock(),
        adminEmployeesMock({ rows: adminRows(1, 2) }),
      ];
      const router = createMemoryRouter(routes, { initialEntries: [path] });
      render(
        <AuthProvider>
          <MockedProvider link={ApolloLink.from([recorder, new MockLink(mocks)])}>
            <RouterProvider router={router} />
          </MockedProvider>
        </AuthProvider>,
      );
      return { router, operations };
    }

    it('shows admins the list under Admin › Employees', async () => {
      renderAdminAs('ADMIN', '/admin/employees');
      expect(await screen.findByRole('link', { name: 'Person 1' }, LAZY_ROUTE)).toBeInTheDocument();
      const nav = screen.getAllByRole('link', { name: 'Employees' });
      const current = nav.filter((link) => link.getAttribute('aria-current') === 'page');
      expect(current.map((link) => link.getAttribute('href'))).toEqual(['/admin/employees']);
    });

    it.each<[Role, string]>([
      ['EMPLOYEE', '/admin/employees'],
      ['MANAGER', '/admin/employees'],
      ['EMPLOYEE', '/admin/employees/new'],
      ['MANAGER', '/admin/employees/some-id'],
    ])(
      'shows %s the not-allowed page at %s, with no Admin nav and no admin queries',
      async (role, path) => {
        const { router, operations } = renderAdminAs(role, path);
        expect(
          await screen.findByRole('heading', { name: 'You don’t have access to this page' }),
        ).toBeInTheDocument();
        expect(router.state.location.pathname).toBe(path);
        expect(screen.queryByText('Admin')).not.toBeInTheDocument();
        expect(operations.filter((name) => name.startsWith('Admin'))).toEqual([]);
      },
    );
  });
});
