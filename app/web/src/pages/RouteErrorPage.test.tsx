import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, Outlet, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../test/a11y';
import { CHUNK_RELOAD_KEY, reloadForChunkError, resetChunkReloadForTest } from '../lib/chunkReload';
import { RouteErrorPage } from './RouteErrorPage';

/** Whether the test page throws when it renders. */
let crash = true;

function CrashingPage() {
  if (crash) throw new Error('Widget exploded');
  return <h1>Working page</h1>;
}

const CHUNK_ERROR = 'Failed to fetch dynamically imported module: /assets/ApprovalsView-abc.js';

const testRoutes: RouteObject[] = [
  {
    path: '/',
    element: <Outlet />,
    errorElement: <RouteErrorPage standalone />,
    children: [
      { path: 'crash', element: <CrashingPage /> },
      {
        path: 'missing',
        loader: () => {
          // Throwing a Response is how React Router signals an HTTP-style error such as a 404.
          // eslint-disable-next-line @typescript-eslint/only-throw-error
          throw new Response(null, { status: 404 });
        },
        element: <p>never</p>,
      },
      { path: 'stale', lazy: () => Promise.reject(new TypeError(CHUNK_ERROR)) },
    ],
  },
];

function renderAt(path: string) {
  const router = createMemoryRouter(testRoutes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  crash = true;
  // React and React Router both log the caught error; the tests check what the page shows.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  sessionStorage.clear();
  resetChunkReloadForTest();
});

describe('RouteErrorPage', () => {
  it('says something went wrong, in a main landmark, with focus on the heading', async () => {
    renderAt('/crash');
    const heading = await screen.findByRole('heading', { level: 1, name: 'Something went wrong' });
    expect(heading).toHaveFocus();
    expect(
      screen.getByText('This page hit an error. Try again, or go back to the home page.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('main')).toContainElement(heading);
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/');
  });

  it('passes the axe checks', async () => {
    renderAt('/crash');
    await screen.findByRole('heading', { level: 1, name: 'Something went wrong' });
    await expectNoA11yViolations();
  });

  it('runs the page again on Try again', async () => {
    const router = renderAt('/crash?tab=all');
    await screen.findByRole('heading', { name: 'Something went wrong' });

    crash = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Working page' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/crash');
    expect(router.state.location.search).toBe('?tab=all');
  });

  it('goes to the home page on Go home', async () => {
    const router = renderAt('/crash');
    fireEvent.click(await screen.findByRole('link', { name: 'Go home' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('shows the error and its stack in development only', async () => {
    renderAt('/crash');
    const details = await screen.findByText(/Error: Widget exploded/);
    expect(details.tagName).toBe('PRE');
  });

  it('hides the error in a production build', async () => {
    vi.stubEnv('DEV', false);
    renderAt('/crash');
    await screen.findByRole('heading', { name: 'Something went wrong' });
    expect(screen.queryByText(/Widget exploded/)).not.toBeInTheDocument();
  });

  it('shows the not-found page for a thrown 404', async () => {
    renderAt('/missing');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
  });

  it('passes the axe checks on the not-found page', async () => {
    renderAt('/missing');
    await screen.findByRole('heading', { level: 1, name: 'Page not found' });
    await expectNoA11yViolations();
  });

  it('says Trellis was updated when page code fails to load again within a minute', async () => {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now() - 5_000));
    renderAt('/stale');
    const heading = await screen.findByRole('heading', { level: 1, name: 'Trellis was updated' });
    expect(heading).toHaveFocus();
    expect(screen.getByText('Reload to get the latest version.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('shows nothing while the automatic reload is under way', async () => {
    // As in the moment between asking for the reload and the page going away.
    reloadForChunkError(vi.fn());
    const router = renderAt('/stale');
    await vi.waitFor(() => expect(router.state.errors).not.toBeNull());
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});
