// IMP-075: the admin pages' code loads only for admins. A route's own `lazy()` would run while
// the URL is matched, before RequireRole could stop it, so these mocks count module loads.
import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Role } from '../gql/graphql';
import { AuthProvider } from '../lib/auth/AuthProvider';
import { signInForTest } from '../test/auth';
import { viewerMock } from '../test/viewer';

const loaded = vi.hoisted(() => ({ list: 0, standIn: 0 }));

vi.mock('../features/admin/AdminEmployeesPage', () => {
  loaded.list += 1;
  return { AdminEmployeesPage: () => <h1>Admin list</h1> };
});

vi.mock('../features/admin/AdminEmployeeStandInPage', () => {
  loaded.standIn += 1;
  return { AdminEmployeeStandInPage: () => <h1>Admin editor</h1> };
});

// Imported after the mocks are registered (vi.mock is hoisted above every import).
const { routes } = await import('./router');

function renderAs(role: Role, path: string) {
  signInForTest();
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthProvider>
      <MockedProvider mocks={[viewerMock(role)]}>
        <RouterProvider router={router} />
      </MockedProvider>
    </AuthProvider>,
  );
}

// The non-admin cases run first, so the counts are still zero there.
describe('admin page code', () => {
  it.each<[Role, string]>([
    ['EMPLOYEE', '/admin/employees'],
    ['MANAGER', '/admin/employees'],
    ['EMPLOYEE', '/admin/employees/new'],
    ['MANAGER', '/admin/employees/some-id'],
  ])('is never loaded for %s at %s', async (role, path) => {
    renderAs(role, path);
    expect(
      await screen.findByRole('heading', { name: 'You don’t have access to this page' }),
    ).toBeInTheDocument();
    expect(loaded).toEqual({ list: 0, standIn: 0 });
  });

  it('loads the list for an admin', async () => {
    renderAs('ADMIN', '/admin/employees');
    expect(await screen.findByRole('heading', { name: 'Admin list' })).toBeInTheDocument();
    expect(loaded.list).toBe(1);
  });

  it('loads the editor stand-in for an admin', async () => {
    renderAs('ADMIN', '/admin/employees/new');
    expect(await screen.findByRole('heading', { name: 'Admin editor' })).toBeInTheDocument();
    expect(loaded.standIn).toBe(1);
  });
});
