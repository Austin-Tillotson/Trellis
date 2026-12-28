import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import type { Role } from '../../gql/graphql';
import { createCache } from '../../lib/apollo';
import {
  deleteMock,
  feedMock,
  JORDAN_AUTHOR,
  PINNED,
  pinnedIdsMock,
  post,
  postMock,
  setPinnedMock,
} from '../../test/announcements';
import { pinToday } from '../../test/timeOff';
import { viewerMock } from '../../test/viewer';
import { AnnouncementsPage } from './AnnouncementsPage';
import { DELETE_FAILED, PIN_FAILED } from './PostActions';

beforeEach(pinToday);
afterEach(() => {
  vi.useRealTimers();
});

/** Jordan's own published post, which Jordan may pin, edit and delete. */
const MINE = post('p-mine', {
  title: 'Gateway migration',
  body: 'All done.',
  isRead: true,
  canEdit: true,
  canPin: true,
  canDelete: true,
  author: JORDAN_AUTHOR,
});
const OTHER = post('p-other', { title: 'Expense tool', isRead: true });

/** The page at `url` as `role`. Returns the router and the operations sent, with variables. */
function renderAt(url: string, mocks: MockLink.MockedResponse[], role: Role = 'MANAGER') {
  const router = createMemoryRouter(
    [{ path: '/announcements/:announcementId?', element: <AnnouncementsPage /> }],
    { initialEntries: [url] },
  );
  const operations: { name: string; variables: Record<string, unknown> }[] = [];
  const recorder = new ApolloLink((operation, forward) => {
    operations.push({ name: operation.operationName ?? '', variables: operation.variables });
    return forward(operation);
  });
  render(
    <MockedProvider
      link={ApolloLink.from([recorder, new MockLink([viewerMock(role), ...mocks])])}
      cache={createCache()}
    >
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return { router, operations };
}

const sent = (operations: { name: string; variables: Record<string, unknown> }[], name: string) =>
  operations.filter((operation) => operation.name === name);
const article = (name: string) => screen.findByRole('article', { name });
/** Waits for the problem beside the actions (its alert region is always there, empty). */
const expectProblem = (shown: HTMLElement, text: string) =>
  waitFor(() => expect(within(shown).getByRole('alert')).toHaveTextContent(text));

describe('PostActions', () => {
  it('shows nothing on a post the viewer can’t change', async () => {
    renderAt(
      '/announcements/p-other',
      [feedMock('ALL', { latest: [OTHER] }), postMock('p-other', OTHER)],
      'EMPLOYEE',
    );
    const shown = await article('Expense tool');
    expect(within(shown).queryByRole('button')).not.toBeInTheDocument();
    expect(within(shown).queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('pins the post: it moves to Pinned, says so, and focus stays on the button', async () => {
    const pinned = { ...MINE, isPinned: true };
    renderAt('/announcements/p-mine', [
      feedMock('ALL', { latest: [MINE] }),
      postMock('p-mine', MINE),
      setPinnedMock({ id: 'p-mine', pinned: true }, pinned),
      feedMock('ALL', { pinned: [pinned] }),
    ]);
    const shown = await article('Gateway migration');
    const pin = within(shown).getByRole('button', { name: 'Pin' });
    pin.focus();
    fireEvent.click(pin);

    expect(await screen.findByText('Pinned', { selector: '[role="status"]' })).toBeInTheDocument();
    expect(within(shown).getByRole('button', { name: 'Unpin' })).toHaveFocus();
    const feed = screen.getByRole('region', { name: 'Posts' });
    await waitFor(() =>
      expect(within(feed).getByRole('list', { name: 'Pinned' })).toHaveTextContent(
        'Gateway migration',
      ),
    );
    expect(within(feed).queryByRole('list', { name: 'Latest' })).not.toBeInTheDocument();
  });

  it('shows the conflict beside the actions when three are already pinned', async () => {
    renderAt('/announcements/p-mine', [
      feedMock('ALL', { pinned: [PINNED], latest: [MINE] }),
      postMock('p-mine', MINE),
      setPinnedMock(
        { id: 'p-mine', pinned: true },
        {
          message: 'Three posts are already pinned. Unpin one first.',
          extensions: { code: 'CONFLICT' },
        },
      ),
    ]);
    const shown = await article('Gateway migration');
    fireEvent.click(within(shown).getByRole('button', { name: 'Pin' }));
    await expectProblem(shown, 'Three posts are already pinned. Unpin one first.');
    expect(within(shown).getByRole('button', { name: 'Pin' })).toBeInTheDocument();
    expect(within(shown).queryByText('Pinned')).not.toBeInTheDocument();
  });

  it('says to try again when the pin fails for another reason', async () => {
    renderAt('/announcements/p-mine', [
      feedMock('ALL', { latest: [MINE] }),
      postMock('p-mine', MINE),
      {
        request: setPinnedMock({ id: 'p-mine', pinned: true }, MINE).request,
        error: new Error('Network down'),
      },
    ]);
    const shown = await article('Gateway migration');
    fireEvent.click(within(shown).getByRole('button', { name: 'Pin' }));
    await expectProblem(shown, PIN_FAILED);
  });

  it('opens the compose dialog for the post with Edit, keeping the filter', async () => {
    const { router } = renderAt('/announcements/p-mine?filter=mine', [
      feedMock('MINE', { latest: [MINE] }),
      postMock('p-mine', MINE),
    ]);
    const shown = await article('Gateway migration');
    fireEvent.click(within(shown).getByRole('link', { name: 'Edit' }));
    expect(await screen.findByRole('dialog', { name: 'Edit announcement' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?filter=mine&compose=p-mine');
  });

  it('shows Edit, Publish and Delete on a draft, but no Pin, and Publish focuses Publish', async () => {
    const draft = post('d-mine', {
      title: 'Offsite',
      isDraft: true,
      publishedAt: null,
      isRead: true,
      canEdit: true,
      canDelete: true,
      author: JORDAN_AUTHOR,
    });
    renderAt('/announcements/d-mine?filter=mine', [
      feedMock('MINE', { drafts: [draft] }),
      postMock('d-mine', draft),
      pinnedIdsMock(0),
    ]);
    const shown = await article('Offsite');
    expect(within(shown).getByRole('link', { name: 'Edit' })).toBeInTheDocument();
    expect(within(shown).getByRole('button', { name: 'Delete announcement' })).toBeInTheDocument();
    expect(within(shown).queryByRole('button', { name: /pin/i })).not.toBeInTheDocument();

    // Publish opens the same dialog as Edit, with focus on its Publish button.
    fireEvent.click(within(shown).getByRole('link', { name: 'Publish' }));
    const compose = await screen.findByRole('dialog', { name: 'Edit draft' });
    await waitFor(() =>
      expect(within(compose).getByRole('button', { name: 'Publish' })).toHaveFocus(),
    );
  });

  it('opens a draft from a reloaded Publish link as a plain Edit', async () => {
    const draft = post('d-mine', {
      title: 'Offsite',
      isDraft: true,
      publishedAt: null,
      isRead: true,
      canEdit: true,
      canDelete: true,
      author: JORDAN_AUTHOR,
    });
    const router = createMemoryRouter(
      [{ path: '/announcements/:announcementId?', element: <AnnouncementsPage /> }],
      // The state survives a reload in history, but a reload is a POP.
      {
        initialEntries: [
          {
            pathname: '/announcements/d-mine',
            search: '?filter=mine&compose=d-mine',
            state: { publishDraft: true },
          },
        ],
      },
    );
    render(
      <MockedProvider
        link={
          new MockLink([
            viewerMock('MANAGER'),
            feedMock('MINE', { drafts: [draft] }),
            postMock('d-mine', draft),
            postMock('d-mine', draft),
            pinnedIdsMock(0),
          ])
        }
        cache={createCache()}
      >
        <RouterProvider router={router} />
      </MockedProvider>,
    );
    const compose = await screen.findByRole('dialog', { name: 'Edit draft' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(within(compose).getByRole('button', { name: 'Publish' })).not.toHaveFocus();
  });
});

describe('PostActions, deleting', () => {
  /**
   * Opens the delete confirmation once the post and the feed have both loaded. Deleting earlier
   * races the page (IMP-072): until the viewer loads, the feed asks for All (unmocked here, so it
   * shows its error), and the Mine feed is first requested only after the delete. That request
   * takes the mock meant for before the delete, so the deleted post comes back and the empty or
   * next-post state never shows.
   */
  const openConfirm = async () => {
    const feed = await screen.findByRole('region', { name: 'Posts' });
    await within(feed).findByRole('link', { name: /Gateway migration/ });
    const shown = await article('Gateway migration');
    fireEvent.click(within(shown).getByRole('button', { name: 'Delete announcement' }));
    return screen.getByRole('dialog', { name: 'Delete this announcement?' });
  };

  it('passes the axe checks with the confirmation open', async () => {
    renderAt('/announcements/p-mine', [
      feedMock('ALL', { latest: [MINE] }),
      postMock('p-mine', MINE),
    ]);
    await openConfirm();
    await expectNoA11yViolations();
  });

  it('asks first, and Cancel deletes nothing', async () => {
    const { operations } = renderAt('/announcements/p-mine', [
      feedMock('ALL', { latest: [MINE] }),
      postMock('p-mine', MINE),
    ]);
    const confirm = await openConfirm();
    expect(confirm).toHaveTextContent("It will be removed for everyone. This can't be undone.");
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sent(operations, 'DeleteAnnouncement')).toHaveLength(0);
  });

  it('deletes, goes back to the feed with its filter, says so and focuses the first item', async () => {
    const { router, operations } = renderAt('/announcements/p-mine?filter=mine', [
      feedMock('MINE', { latest: [MINE, OTHER] }),
      postMock('p-mine', MINE),
      deleteMock('p-mine', 'p-mine'),
      feedMock('MINE', { latest: [OTHER] }),
      viewerMock('MANAGER'),
      { ...postMock('p-other', OTHER), delay: 20 },
    ]);
    const confirm = await openConfirm();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Announcement deleted')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/announcements');
    expect(router.state.location.search).toBe('?filter=mine');
    const feed = screen.getByRole('region', { name: 'Posts' });
    // The list can update a render after the announcement (as on a slower CI runner).
    await waitFor(() =>
      expect(within(feed).queryByText('Gateway migration')).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(within(feed).getByRole('link', { name: /Expense tool/ })).toHaveFocus(),
    );
    // The deleted post is never asked for again.
    expect(
      sent(operations, 'Announcement').filter(
        (operation) => operation.variables['id'] === 'p-mine',
      ),
    ).toHaveLength(1);
  });

  it('works on the preview too, which then previews the next first post', async () => {
    const { router } = renderAt('/announcements', [
      feedMock('ALL', { latest: [MINE, OTHER] }),
      postMock('p-mine', MINE),
      deleteMock('p-mine', 'p-mine'),
      feedMock('ALL', { latest: [OTHER] }),
      viewerMock('MANAGER'),
      postMock('p-other', OTHER),
    ]);
    const confirm = await openConfirm();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
    expect(await article('Expense tool')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/announcements');
    expect(screen.queryByRole('article', { name: 'Gateway migration' })).not.toBeInTheDocument();
  });

  it('focuses what the empty feed says after deleting the last post', async () => {
    renderAt('/announcements/p-mine?filter=mine', [
      feedMock('MINE', { latest: [MINE] }),
      postMock('p-mine', MINE),
      deleteMock('p-mine', 'p-mine'),
      feedMock('MINE'),
      viewerMock('MANAGER'),
    ]);
    const confirm = await openConfirm();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
    const empty = await screen.findByText("You haven't posted yet");
    await waitFor(() => expect(empty.closest('[data-feed-empty]')).toHaveFocus());
  });

  it('treats a post someone else already deleted as deleted', async () => {
    const { router } = renderAt('/announcements/p-mine', [
      feedMock('ALL', { latest: [MINE] }),
      postMock('p-mine', MINE),
      deleteMock('p-mine', {
        message: 'We couldn’t find that post.',
        extensions: { code: 'NOT_FOUND' },
      }),
    ]);
    const confirm = await openConfirm();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Announcement deleted')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/announcements');
  });

  it.each([
    [
      'the API’s message',
      { message: 'You can only change your own posts.', extensions: { code: 'FORBIDDEN' } },
      'You can only change your own posts.',
    ],
    [
      'a general message',
      { message: 'Something broke', extensions: { code: 'INTERNAL_SERVER_ERROR' } },
      DELETE_FAILED,
    ],
  ])('keeps the post and shows %s when the delete fails', async (_name, error, message) => {
    const { router } = renderAt('/announcements/p-mine', [
      feedMock('ALL', { latest: [MINE] }),
      postMock('p-mine', MINE),
      deleteMock('p-mine', error),
    ]);
    const shown = await article('Gateway migration');
    // A click focuses the button in a browser; the confirmation gives focus back to it.
    within(shown).getByRole('button', { name: 'Delete announcement' }).focus();
    const confirm = await openConfirm();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await expectProblem(shown, message);
    // The confirmation closes as the message shows, and gives focus back to Delete.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(within(shown).getByRole('button', { name: 'Delete announcement' })).toHaveFocus(),
    );
    expect(router.state.location.pathname).toBe('/announcements/p-mine');
  });
});
