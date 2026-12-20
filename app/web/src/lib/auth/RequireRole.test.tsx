import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Role } from '../../gql/graphql';
import { viewerMock } from '../../test/viewer';
import { RequireRole } from './RequireRole';

function renderAs(role: Role, useOutlet = false) {
  const page = <p>Admin page</p>;
  const router = createMemoryRouter(
    [
      {
        path: '/admin',
        element: useOutlet ? (
          <RequireRole roles={['ADMIN']} />
        ) : (
          <RequireRole roles={['ADMIN']}>{page}</RequireRole>
        ),
        children: useOutlet ? [{ index: true, element: page }] : undefined,
      },
    ],
    { initialEntries: ['/admin'] },
  );
  const { container } = render(
    <MockedProvider mocks={[viewerMock(role)]}>
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return { router, container };
}

describe('RequireRole', () => {
  it('shows nothing while the viewer loads, then the page for an allowed role', async () => {
    const { container } = renderAs('ADMIN');
    expect(container).toBeEmptyDOMElement();
    expect(await screen.findByText('Admin page')).toBeInTheDocument();
  });

  it('shows the child routes when used as a route element', async () => {
    renderAs('ADMIN', true);
    expect(await screen.findByText('Admin page')).toBeInTheDocument();
  });

  it.each<Role>(['EMPLOYEE', 'MANAGER'])(
    'shows %s the not-allowed page at the same URL',
    async (role) => {
      const { router } = renderAs(role, true);
      expect(
        await screen.findByRole('heading', { name: 'You don’t have access to this page' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute(
        'href',
        '/',
      );
      expect(screen.queryByText('Admin page')).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/admin');
    },
  );
});
