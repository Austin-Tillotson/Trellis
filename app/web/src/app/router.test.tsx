import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../lib/auth/AuthProvider';
import { signInForTest } from '../test/auth';
import { viewerMock } from '../test/viewer';
import { routes } from './router';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthProvider>
      <MockedProvider mocks={[viewerMock()]}>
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

  it('redirects from /login to / when already signed in', async () => {
    signInForTest();
    const router = renderAt('/login');
    expect(await screen.findByRole('heading', { name: /^Good \w+, Sam$/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});
