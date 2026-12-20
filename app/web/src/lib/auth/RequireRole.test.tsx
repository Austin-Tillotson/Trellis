import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Role } from '../../gql/graphql';
import { viewerMock } from '../../test/viewer';
import { RequireRole } from './RequireRole';

function renderAs(role: Role, useOutlet = false, mocks = [viewerMock(role)]) {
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
    <MockedProvider mocks={mocks}>
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return { router, container };
}

describe('RequireRole', () => {
  it('shows a placeholder, not the page, while the viewer loads, then the page for an allowed role', async () => {
    const { container } = renderAs('ADMIN');
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.queryByText('Admin page')).not.toBeInTheDocument();
    expect(await screen.findByText('Admin page')).toBeInTheDocument();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeInTheDocument();
  });

  it('shows an error with Retry, not the page, if the viewer fails to load', async () => {
    renderAs('ADMIN', false, [
      { ...viewerMock('ADMIN'), result: undefined, error: new Error('Network error') },
      viewerMock('ADMIN'),
    ]);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your account");
    expect(screen.queryByText('Admin page')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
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
