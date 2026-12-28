import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../lib/auth/AuthProvider';
import { RedirectIfSignedIn } from '../../lib/auth/RequireAuth';
import { readSession } from '../../lib/auth/session';
import { expectNoA11yViolations } from '../../test/a11y';
import { validSession } from '../../test/auth';
import { LoginPage } from './LoginPage';

const fetchMock = vi.fn<typeof fetch>();

function renderLogin() {
  const router = createMemoryRouter(
    [
      { element: <RedirectIfSignedIn />, children: [{ path: '/login', element: <LoginPage /> }] },
      { path: '/', element: <h1>Home</h1> },
    ],
    { initialEntries: ['/login'] },
  );
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
}

const roleButton = (name: string) => screen.getByRole('button', { name: new RegExp(name) });

const okResponse = () => Response.json(validSession());

beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('LoginPage', () => {
  it('shows the pitch as the page heading and three demo people to sign in as', () => {
    renderLogin();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Everything your team needs, in one place.',
    );
    const roles = within(screen.getByRole('main')).getAllByRole('button');
    expect(roles.map((button) => button.textContent)).toEqual([
      expect.stringContaining('Sam Chen'),
      expect.stringContaining('Jordan Reyes'),
      expect.stringContaining('Priya Shah'),
    ]);
    expect(roleButton('Jordan Reyes')).toHaveTextContent('Most to explore');
  });

  it('says under the demo people that the demo is shared and resets nightly at 3:00 am', () => {
    renderLogin();
    const notice = screen.getByText(/^This is a shared demo\./);
    expect(notice.closest('p')).toHaveTextContent(
      'This is a shared demo. Anything you change is visible to other visitors and resets every ' +
        'night at 3:00 am Mountain Time.',
    );
    // After the demo people, and the only note: it replaced "Data resets nightly."
    const lastRole = within(screen.getByRole('main')).getAllByRole('listitem').at(-1)!;
    expect(
      lastRole.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByText(/Data resets nightly/)).not.toBeInTheDocument();
  });

  it('leaves focus alone on a first load', () => {
    renderLogin();
    expect(document.body).toHaveFocus();
  });

  it('passes the axe checks', async () => {
    renderLogin();
    await expectNoA11yViolations();
  });

  it('signs in as the chosen role, then goes to the home page', async () => {
    fetchMock.mockResolvedValue(okResponse());
    renderLogin();

    fireEvent.click(roleButton('Jordan Reyes'));

    expect(roleButton('Jordan Reyes')).toHaveAttribute('aria-busy', 'true');
    expect(roleButton('Sam Chen')).toBeDisabled();
    expect(roleButton('Priya Shah')).toBeDisabled();
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/demo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'MANAGER' }),
    });
    expect(readSession()).toMatchObject({ accessToken: 'token' });
  });

  it('shows an error when sign-in fails, and "Try again" retries the same role', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 502 }));
    renderLogin();

    fireEvent.click(roleButton('Priya Shah'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t sign you in. The demo service may be waking up.');
    expect(roleButton('Sam Chen')).toBeEnabled();

    fetchMock.mockResolvedValueOnce(okResponse());
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/auth/demo',
      expect.objectContaining({ body: JSON.stringify({ role: 'ADMIN' }) }),
    );
  });

  it('shows the error and stores nothing when the response isn’t a valid session', async () => {
    const { expiresAt } = validSession();
    fetchMock.mockResolvedValue(Response.json({ expiresAt })); // no accessToken
    renderLogin();

    fireEvent.click(roleButton('Sam Chen'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t sign you in');
    expect(readSession()).toBeNull();
  });
});
