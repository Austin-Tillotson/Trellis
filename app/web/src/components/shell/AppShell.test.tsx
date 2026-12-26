import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { ViewerQuery } from '../../features/viewer/queries';
import { AuthProvider } from '../../lib/auth/AuthProvider';
import { readSession } from '../../lib/auth/session';
import { routes } from '../../app/router';
import { signInForTest } from '../../test/auth';
import { myTeamMock } from '../../test/team';
import { VIEWERS, viewerMock } from '../../test/viewer';

/** Signs in and renders the app at `/` with the given `me` answer. */
function renderShell(mocks: MockLink.MockedResponse[] = [viewerMock('MANAGER'), myTeamMock()]) {
  signInForTest();
  const router = createMemoryRouter(routes, { initialEntries: ['/'] });
  render(
    <AuthProvider>
      <MockedProvider mocks={mocks}>
        <RouterProvider router={router} />
      </MockedProvider>
    </AuthProvider>,
  );
  return router;
}

const accountButton = () => screen.getByRole('button', { name: /^Account$|account menu/ });

describe('AppShell', () => {
  it.each([
    ['EMPLOYEE', 'Employee'],
    ['MANAGER', 'Manager'],
    ['ADMIN', 'Admin'],
  ] as const)('shows the %s demo person and their role', async (role, label) => {
    const viewer = VIEWERS[role];
    renderShell([viewerMock(role)]);

    // The sidebar's user card.
    expect(await screen.findByText(viewer.displayName)).toBeInTheDocument();
    expect(screen.getByText(viewer.jobTitle)).toBeInTheDocument();

    // The account menu.
    fireEvent.click(
      screen.getByRole('button', {
        name: `${viewer.initials}, account menu for ${viewer.displayName}`,
      }),
    );
    expect(screen.getByText(`Signed in as ${label}`)).toBeVisible();
  });

  it('has the landmarks, and marks Home as the current page', async () => {
    renderShell();
    await screen.findByText('Jordan Reyes');

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  });

  it('passes the axe checks with the nav, badges and account menu open', async () => {
    renderShell([viewerMock('MANAGER', 3, 2), myTeamMock()]);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    await within(nav).findByRole('link', { name: 'Time off, 3 waiting for approval' });
    fireEvent.click(accountButton());
    await expectNoA11yViolations();
  });

  it('passes the axe checks with the nav drawer open', async () => {
    renderShell();
    await screen.findAllByText('Jordan Reyes');
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    await expectNoA11yViolations();
  });

  it('starts with a skip link that moves focus to the page', async () => {
    renderShell();
    await screen.findByText('Jordan Reyes');

    const skip = screen.getByRole('link', { name: 'Skip to content' });
    fireEvent.click(skip);
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('closes the account menu on Escape and returns focus to its button', async () => {
    renderShell();
    await screen.findByText('Jordan Reyes');

    const button = accountButton();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const signOut = screen.getByRole('button', { name: 'Sign out' });
    signOut.focus();

    fireEvent.keyDown(signOut, { key: 'Escape' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('signs out to the login page, with focus on its heading', async () => {
    const router = renderShell();
    await screen.findByText('Jordan Reyes');

    fireEvent.click(accountButton());
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('heading', { name: 'Pick a role to explore' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/login');
    expect(readSession()).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('still offers Sign out when the profile fails to load', async () => {
    renderShell([{ request: { query: ViewerQuery }, error: new Error('Network down') }]);

    expect(await screen.findByText('Couldn’t load your profile.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Account' }));
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeVisible();
  });

  it('offers Retry in the sidebar when the profile fails to load', async () => {
    renderShell([
      { request: { query: ViewerQuery }, error: new Error('Network down') },
      viewerMock('MANAGER'),
      myTeamMock(),
    ]);
    const sidebar = screen.getByRole('navigation', { name: 'Main' }).parentElement!;
    await within(sidebar).findByText('Couldn’t load your profile.');

    fireEvent.click(within(sidebar).getByRole('button', { name: 'Retry' }));
    expect(await within(sidebar).findByText('Jordan Reyes')).toBeInTheDocument();
    expect(within(sidebar).queryByText('Couldn’t load your profile.')).not.toBeInTheDocument();
  });

  it('opens the nav as a drawer, which closes when a link is followed', async () => {
    renderShell();
    await screen.findAllByText('Jordan Reyes');

    const menuButton = screen.getByRole('button', { name: 'Open navigation' });
    fireEvent.click(menuButton);
    const drawer = screen.getByRole('dialog', { name: 'Navigation' });
    expect(drawer).toHaveAttribute('open');
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(within(drawer).getByRole('link', { name: 'Home' }));
    expect(drawer).not.toHaveAttribute('open');
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes the drawer with its close button', async () => {
    renderShell();
    await screen.findAllByText('Jordan Reyes');

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    const drawer = screen.getByRole('dialog', { name: 'Navigation' });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Close navigation' }));
    expect(drawer).not.toHaveAttribute('open');
  });

  it('badges Time off with the approvals waiting, named for screen readers', async () => {
    renderShell([viewerMock('MANAGER', 3), myTeamMock()]);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    const timeOff = await within(nav).findByRole('link', {
      name: 'Time off, 3 waiting for approval',
    });
    expect(timeOff).toHaveTextContent(/^Time off3$/);
  });

  it('leaves the badge off at zero', async () => {
    renderShell([viewerMock('MANAGER', 0), myTeamMock()]);
    await screen.findByText('Jordan Reyes');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Time off' })).toHaveTextContent(/^Time off$/);
  });

  it('badges Announcements with the posts unread, named for screen readers', async () => {
    renderShell([viewerMock('EMPLOYEE', 0, 3)]);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    const link = await within(nav).findByRole('link', { name: 'Announcements, 3 unread' });
    expect(link).toHaveTextContent(/^Announcements3$/);
    expect(link).toHaveAttribute('href', '/announcements');
  });

  it("refreshes an employee's unread count when the window comes back into view", async () => {
    renderShell([viewerMock('EMPLOYEE', 0, 3), viewerMock('EMPLOYEE', 0, 5)]);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    await within(nav).findByRole('link', { name: 'Announcements, 3 unread' });
    fireEvent(document, new Event('visibilitychange'));
    expect(
      await within(nav).findByRole('link', { name: 'Announcements, 5 unread' }),
    ).toBeInTheDocument();
  });

  it('keeps the page, nav and counts when the refresh fails', async () => {
    renderShell([
      viewerMock('MANAGER', 3),
      myTeamMock(),
      { request: { query: ViewerQuery }, error: new Error('Network down') },
    ]);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    await within(nav).findByRole('link', { name: 'Time off, 3 waiting for approval' });

    fireEvent(document, new Event('visibilitychange'));
    // Let the failed refresh settle.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(
      within(nav).getByRole('link', { name: 'Time off, 3 waiting for approval' }),
    ).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: /^Good \w+, Jordan$/ })).toBeVisible();
    expect(screen.queryByText('Couldn’t load your profile.')).not.toBeInTheDocument();
    expect(screen.queryByText('Couldn’t load your dashboard.')).not.toBeInTheDocument();
  });

  it('asks for the count again when the window comes back into view', async () => {
    renderShell([viewerMock('MANAGER', 3), myTeamMock(), viewerMock('MANAGER', 1)]);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    await within(nav).findByRole('link', { name: 'Time off, 3 waiting for approval' });
    fireEvent(document, new Event('visibilitychange'));
    expect(
      await within(nav).findByRole('link', { name: 'Time off, 1 waiting for approval' }),
    ).toBeInTheDocument();
  });
});
