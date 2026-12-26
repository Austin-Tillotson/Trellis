import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useRef, useState } from 'react';
import { createMemoryRouter, Link, Outlet } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { useFocusPageHeading } from './useFocusPageHeading';

/** A shell like AppShell's: a nav outside `<main>`, the page inside it. */
function Shell() {
  const mainRef = useRef<HTMLElement>(null);
  useFocusPageHeading(mainRef);
  return (
    <>
      <nav aria-label="Main">
        <Link to="/">Home</Link>
        <Link to="/time-off">Time off</Link>
        <Link to="/late">Late</Link>
        <Link to="/time-off?when=all">All requests</Link>
      </nav>
      <main ref={mainRef}>
        <Outlet />
      </main>
    </>
  );
}

/** A page whose heading appears after a moment, like a lazy page. */
function LatePage() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 50);
    return () => clearTimeout(timer);
  }, []);
  return ready ? <h1>Late</h1> : <p>Loading</p>;
}

/** A page that places focus itself, like an announcement's title. */
function OwnFocusPage() {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <>
      <h1>Own focus</h1>
      <button ref={ref}>Chosen</button>
    </>
  );
}

function renderShell() {
  const router = createMemoryRouter(
    [
      {
        element: <Shell />,
        children: [
          { path: '/', element: <h1>Home</h1> },
          {
            path: '/time-off',
            element: (
              <>
                <h1>Time off</h1>
                <Link to="/own">Own focus</Link>
              </>
            ),
          },
          { path: '/late', element: <LatePage /> },
          { path: '/own', element: <OwnFocusPage /> },
        ],
      },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('useFocusPageHeading', () => {
  it('leaves focus alone on the first load', () => {
    renderShell();
    expect(document.body).toHaveFocus();
  });

  it('moves focus from a nav link to the new page heading', async () => {
    renderShell();
    const link = screen.getByRole('link', { name: 'Time off' });
    link.focus();
    fireEvent.click(link);
    const heading = await screen.findByRole('heading', { level: 1, name: 'Time off' });
    await waitFor(() => expect(heading).toHaveFocus());
    // Focusable from script only.
    expect(heading).toHaveAttribute('tabindex', '-1');
  });

  it('waits for a heading that appears later', async () => {
    renderShell();
    const link = screen.getByRole('link', { name: 'Late' });
    link.focus();
    fireEvent.click(link);
    const heading = await screen.findByRole('heading', { level: 1, name: 'Late' });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it('waits while a dialog has focus, then moves it once the dialog hands it back', async () => {
    renderShell();
    const dialog = document.createElement('dialog');
    const inside = document.createElement('button');
    dialog.append(inside);
    document.body.append(dialog);
    dialog.setAttribute('open', '');
    inside.focus();

    fireEvent.click(screen.getByRole('link', { name: 'Time off' }));
    const heading = await screen.findByRole('heading', { level: 1, name: 'Time off' });
    expect(inside).toHaveFocus();

    // Like the nav drawer closing: focus goes back to a button outside <main>.
    act(() => {
      dialog.removeAttribute('open');
      screen.getByRole('link', { name: 'Home' }).focus();
    });
    await waitFor(() => expect(heading).toHaveFocus());
    dialog.remove();
  });

  it('keeps focus a page placed itself', async () => {
    renderShell();
    fireEvent.click(screen.getByRole('link', { name: 'Time off' }));
    await screen.findByRole('heading', { level: 1, name: 'Time off' });
    fireEvent.click(screen.getByRole('link', { name: 'Own focus' }));
    const chosen = await screen.findByRole('button', { name: 'Chosen' });
    expect(chosen).toHaveFocus();
  });

  it('leaves focus on the link when only the query string changes', async () => {
    const router = renderShell();
    fireEvent.click(screen.getByRole('link', { name: 'Time off' }));
    const heading = await screen.findByRole('heading', { level: 1, name: 'Time off' });
    await waitFor(() => expect(heading).toHaveFocus());

    const filter = screen.getByRole('link', { name: 'All requests' });
    filter.focus();
    fireEvent.click(filter);
    await waitFor(() => expect(router.state.location.search).toBe('?when=all'));
    expect(filter).toHaveFocus();
  });
});
