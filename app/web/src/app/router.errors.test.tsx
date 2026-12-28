import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, type NonIndexRouteObject, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../lib/auth/AuthProvider';
import { signInForTest } from '../test/auth';
import { myTeamMock } from '../test/team';
import { viewerMock } from '../test/viewer';
import { routes, SIGNED_IN_ROUTE_ID } from './router';

/** Whether the test-only page throws when it renders. */
let crash = true;

function CrashingPage() {
  if (crash) throw new Error('Widget exploded');
  return <h1>Working page</h1>;
}

/** The app's routes with one extra route, added as a child of the route `parentId` names. */
function withTestRoute(table: RouteObject[], parentId: string, extra: RouteObject): RouteObject[] {
  return table.map((route): RouteObject => {
    if (route.index) return route; // Index routes have no children.
    const children = route.children ?? [];
    if (route.id === parentId) return { ...route, children: [...children, extra] };
    if (!route.children) return route;
    return { ...route, children: withTestRoute(children, parentId, extra) };
  });
}

function renderApp(table: RouteObject[], path: string) {
  const router = createMemoryRouter(table, { initialEntries: [path] });
  render(
    <AuthProvider>
      <MockedProvider mocks={[viewerMock('MANAGER'), myTeamMock()]}>
        <RouterProvider router={router} />
      </MockedProvider>
    </AuthProvider>,
  );
  return router;
}

beforeEach(() => {
  crash = true;
  // React and React Router log the caught error; these tests check what the page shows.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('route errors', () => {
  const signedIn = withTestRoute(routes, SIGNED_IN_ROUTE_ID, {
    path: 'test-crash',
    element: <CrashingPage />,
  });

  it('shows the error page inside the shell for a page that throws, with focus on the heading', async () => {
    signInForTest();
    renderApp(signedIn, '/test-crash');

    const heading = await screen.findByRole('heading', { level: 1, name: 'Something went wrong' });
    expect(heading).toHaveFocus();
    // The shell is still there, and the page sits in its one <main>.
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toContainElement(heading);
  });

  it('runs the page again on Try again', async () => {
    signInForTest();
    renderApp(signedIn, '/test-crash');
    await screen.findByRole('heading', { name: 'Something went wrong' });

    crash = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Working page' })).toBeInTheDocument();
  });

  it('goes to the home page on Go home, keeping the shell', async () => {
    signInForTest();
    const router = renderApp(signedIn, '/test-crash');
    fireEvent.click(await screen.findByRole('link', { name: 'Go home' }));

    expect(await screen.findByRole('heading', { name: /^Good \w+, Jordan$/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('shows the error page on its own, with a main landmark, for a crash outside the shell', async () => {
    const root = routes[0] as NonIndexRouteObject;
    const outside: RouteObject[] = [
      {
        ...root,
        children: [...(root.children ?? []), { path: 'test-crash', element: <CrashingPage /> }],
      },
    ];
    renderApp(outside, '/test-crash');

    const heading = await screen.findByRole('heading', { level: 1, name: 'Something went wrong' });
    expect(screen.getByRole('main')).toContainElement(heading);
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  });
});
