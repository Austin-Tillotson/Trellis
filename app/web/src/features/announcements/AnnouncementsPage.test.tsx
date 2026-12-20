import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import type { Role } from '../../gql/graphql';
import { createCache } from '../../lib/apollo';
import {
  demoFeedMock,
  EXPENSES,
  feedMock,
  JORDAN_AUTHOR,
  markAllMock,
  markReadMock,
  PINNED,
  PLANNING,
  post,
  postMock,
} from '../../test/announcements';
import { pinToday } from '../../test/timeOff';
import { viewerMock } from '../../test/viewer';
import { AnnouncementsPage, NARROW_ANNOUNCEMENTS } from './AnnouncementsPage';

beforeEach(pinToday);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/**
 * The page at `url`, signed in as `role` with `unread` posts unread. Returns the router, the
 * operations sent in order, and the cache.
 */
function renderAt(
  /** A URL, or an entry with router state (as after a reload, which keeps it). */
  url: string | { pathname: string; state: unknown },
  mocks: MockLink.MockedResponse[],
  role: Role = 'EMPLOYEE',
  unread = 3,
) {
  const router = createMemoryRouter(
    [{ path: '/announcements/:announcementId?', element: <AnnouncementsPage /> }],
    { initialEntries: [url] },
  );
  const operations: string[] = [];
  const recorder = new ApolloLink((operation, forward) => {
    operations.push(operation.operationName ?? '');
    return forward(operation);
  });
  const cache = createCache();
  render(
    <MockedProvider
      link={ApolloLink.from([recorder, new MockLink([viewerMock(role, 0, unread), ...mocks])])}
      cache={cache}
    >
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return { router, operations, cache };
}

const feed = () => screen.getByRole('region', { name: 'Posts' });
const feedLink = (title: string) => within(feed()).getByRole('link', { name: new RegExp(title) });
const narrowScreen = () => {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...matchMedia(query),
    matches: query === NARROW_ANNOUNCEMENTS,
  }));
};

describe('AnnouncementsPage', () => {
  it('shows the feed in groups, and previews the first pinned post without marking it read', async () => {
    const { operations } = renderAt('/announcements', [
      demoFeedMock(),
      postMock(PINNED.id, PINNED),
    ]);
    expect(screen.getByRole('heading', { level: 1, name: 'Announcements' })).toBeInTheDocument();
    expect(screen.getByText('News and updates from across the company')).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: 'Pinned' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Pinned' })).getAllByRole('listitem'),
    ).toHaveLength(1);
    expect(
      within(screen.getByRole('list', { name: 'Latest' })).getAllByRole('listitem'),
    ).toHaveLength(2);

    const preview = await screen.findByRole('article', { name: 'Holiday schedule' });
    expect(
      within(preview).getByRole('heading', { level: 2, name: 'Holiday schedule' }),
    ).toBeInTheDocument();
    // A preview: no back link, nothing highlighted in the feed, and not marked read.
    expect(within(preview).queryByRole('link', { name: 'Announcements' })).not.toBeInTheDocument();
    expect(feedLink('Holiday schedule')).not.toHaveAttribute('aria-current');
    expect(feedLink('Holiday schedule')).toHaveTextContent(/^Unread:/);
    expect(operations).not.toContain('MarkAnnouncementRead');
  });

  it('passes the axe checks with the feed and an open post', async () => {
    renderAt('/announcements/p-holidays', [
      demoFeedMock(),
      postMock(PINNED.id, PINNED),
      markReadMock(PINNED.id),
    ]);
    await screen.findByRole('article', { name: 'Holiday schedule' });
    await expectNoA11yViolations();
  });

  it('shows each item with its dot, excerpt, author, department, age and tag', async () => {
    renderAt('/announcements', [demoFeedMock(), postMock(PINNED.id, PINNED)]);
    const planning = await screen.findByRole('link', { name: /Q1 planning kick-off/ });
    expect(within(planning).getByRole('heading', { level: 3 })).toHaveTextContent(
      'Q1 planning kick-off',
    );
    expect(planning).toHaveTextContent('Unread: Q1 planning kick-off');
    expect(planning).toHaveTextContent('The start of post p-planning.');
    expect(planning).toHaveTextContent('Marcus Lee · Product · 4h');
    expect(feedLink('New expense tool')).not.toHaveTextContent('Unread');
    expect(feedLink('New expense tool')).toHaveTextContent('Marcus Lee · Product · 1d');
    expect(within(feedLink('Holiday schedule')).getByText('Pinned')).toBeInTheDocument();
    expect(planning).toHaveAttribute('href', '/announcements/p-planning');
  });

  it('gives employees All and Unread with its count, and no New post', async () => {
    renderAt('/announcements', [demoFeedMock(), postMock(PINNED.id, PINNED)]);
    await screen.findByRole('list', { name: 'Pinned' });
    const filter = screen.getByRole('radiogroup', { name: 'Show' });
    // The count comes from the viewer, which can answer after the feed.
    await waitFor(() =>
      expect(
        within(filter)
          .getAllByRole('radio')
          .map((radio) => radio.closest('label')?.textContent),
      ).toEqual(['All', 'Unread · 3']),
    );
    expect(screen.queryByRole('link', { name: 'New post' })).not.toBeInTheDocument();
  });

  it('gives managers Mine and New post, which opens the compose parameter', async () => {
    renderAt(
      '/announcements?filter=mine',
      [
        feedMock('MINE', {
          drafts: [
            post('d-1', {
              title: 'My draft',
              isDraft: true,
              publishedAt: null,
              isRead: true,
              author: JORDAN_AUTHOR,
            }),
          ],
          latest: [post('p-mine', { title: 'My post', isRead: true, author: JORDAN_AUTHOR })],
        }),
        postMock(
          'p-mine',
          post('p-mine', { title: 'My post', isRead: true, author: JORDAN_AUTHOR }),
        ),
      ],
      'MANAGER',
      0,
    );
    expect(await screen.findByRole('list', { name: 'Drafts' })).toBeInTheDocument();
    expect(within(feedLink('My draft')).getByText('Draft')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Mine' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Unread' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New post' })).toHaveAttribute(
      'href',
      '/announcements?filter=mine&compose=new',
    );
    // Drafts aren't previewed: the first published post is.
    expect(await screen.findByRole('article', { name: 'My post' })).toBeInTheDocument();
  });

  it('treats Mine as All for an employee', async () => {
    renderAt('/announcements?filter=mine', [demoFeedMock(), postMock(PINNED.id, PINNED)]);
    expect(await screen.findByRole('list', { name: 'Pinned' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
  });

  it('marks an opened post read at once: its dot goes and the count drops before the answer', async () => {
    const { operations } = renderAt('/announcements/p-planning', [
      demoFeedMock(),
      // After the viewer, as in the app, where the shell has loaded it first.
      { ...postMock(PLANNING.id, PLANNING), delay: 50 },
      markReadMock(PLANNING.id, 500),
    ]);
    const article = await screen.findByRole('article', { name: 'Q1 planning kick-off' });
    expect(feedLink('Q1 planning kick-off')).toHaveAttribute('aria-current', 'true');
    await waitFor(() => expect(feedLink('Q1 planning kick-off')).not.toHaveTextContent('Unread'));
    expect(screen.getByRole('radio', { name: 'Unread · 2' })).toBeInTheDocument();
    expect(operations.filter((name) => name === 'MarkAnnouncementRead')).toHaveLength(1);
    expect(within(article).getByRole('link', { name: 'Marcus Lee' })).toHaveAttribute(
      'href',
      '/employees/e-marcus',
    );
    expect(article).toHaveTextContent('VP Product · Posted Dec 15');
  });

  it("doesn't mark a post that's already read", async () => {
    const { operations } = renderAt('/announcements/p-expenses', [
      demoFeedMock(),
      postMock(EXPENSES.id, EXPENSES),
    ]);
    await screen.findByRole('article', { name: 'New expense tool' });
    await screen.findByRole('list', { name: 'Latest' });
    expect(await screen.findByRole('radio', { name: 'Unread · 3' })).toBeInTheDocument();
    expect(operations).not.toContain('MarkAnnouncementRead');
  });

  it('shows "Edited" from editedAt and renders the body safely, with internal links in the app', async () => {
    renderAt('/announcements/p-holidays', [
      demoFeedMock(),
      postMock(PINNED.id, PINNED),
      markReadMock(PINNED.id),
    ]);
    const article = await screen.findByRole('article', { name: 'Holiday schedule' });
    // updatedAt (Dec 14, a pin) is not an edit.
    expect(article).toHaveTextContent('Head of People · Posted Nov 29 · Edited Nov 30');
    expect(within(article).getByText('Pinned')).toBeInTheDocument();
    expect(
      within(article).getByRole('heading', { level: 2, name: 'Key dates' }),
    ).toBeInTheDocument();
    expect(within(article).getByRole('table')).toBeInTheDocument();
    expect(within(article).getByRole('link', { name: 'Time off' })).toHaveAttribute(
      'href',
      '/time-off',
    );
    expect(within(article).getByRole('link', { name: /handbook/ })).toHaveAttribute(
      'target',
      '_blank',
    );
  });

  it('moves focus to the title when another post is opened', async () => {
    const { router } = renderAt('/announcements/p-planning', [
      demoFeedMock(),
      postMock(PLANNING.id, PLANNING),
      markReadMock(PLANNING.id),
      postMock(EXPENSES.id, EXPENSES),
    ]);
    await screen.findByRole('article', { name: 'Q1 planning kick-off' });
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(await screen.findByRole('link', { name: /New expense tool/ }));
    const title = await screen.findByRole('heading', { level: 2, name: 'New expense tool' });
    await waitFor(() => expect(title).toHaveFocus());
    expect(router.state.location.pathname).toBe('/announcements/p-expenses');
  });

  it('keeps the filter in the URL, in item links and through Back', async () => {
    const { router } = renderAt('/announcements', [
      demoFeedMock(),
      postMock(PINNED.id, PINNED),
      feedMock('UNREAD', { latest: [PLANNING] }),
      postMock(PLANNING.id, PLANNING),
      demoFeedMock(),
    ]);
    await screen.findByRole('list', { name: 'Pinned' });
    fireEvent.click(await screen.findByRole('radio', { name: 'Unread · 3' }));
    expect(router.state.location.search).toBe('?filter=unread');
    const planning = await screen.findByRole('link', { name: /Q1 planning kick-off/ });
    expect(planning).toHaveAttribute('href', '/announcements/p-planning?filter=unread');
    expect(screen.queryByRole('list', { name: 'Pinned' })).not.toBeInTheDocument();

    await act(() => router.navigate(-1));
    expect(router.state.location.search).toBe('');
    expect(await screen.findByRole('list', { name: 'Pinned' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
  });

  it('marks everything read, then loads the feed and count again', async () => {
    const { operations } = renderAt('/announcements', [
      demoFeedMock(),
      postMock(PINNED.id, PINNED),
      markAllMock(2),
      viewerMock('EMPLOYEE', 0, 0),
      feedMock('ALL', {
        pinned: [{ ...PINNED, isRead: true }],
        latest: [{ ...PLANNING, isRead: true }, EXPENSES],
      }),
      postMock(PINNED.id, { ...PINNED, isRead: true }),
    ]);
    await screen.findByRole('article', { name: 'Holiday schedule' });
    // Shown once the viewer's count loads, which can be after the post.
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all as read' }));
    expect(await screen.findByText('All announcements marked as read.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark all as read' })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Unread' })).toBeInTheDocument();
    expect(feedLink('Q1 planning kick-off')).not.toHaveTextContent('Unread');
    expect(operations).toContain('MarkAllAnnouncementsRead');
  });

  it('keeps the posts and shows the error under the list when Load more fails', async () => {
    const failedPage = { ...feedMock('ALL', { latest: [EXPENSES], after: 'c-p-planning' }) };
    delete failedPage.result;
    renderAt('/announcements', [
      feedMock('ALL', { latest: [PLANNING], next: 'c-p-planning' }),
      postMock(PLANNING.id, PLANNING),
      { ...failedPage, error: new Error('Network error') },
      feedMock('ALL', { latest: [EXPENSES], after: 'c-p-planning' }),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load more announcements.");
    expect(feedLink('Q1 planning kick-off')).toBeInTheDocument();

    // Try again loads the page, and the error goes away.
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /New expense tool/ })).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load more announcements.")).not.toBeInTheDocument();
  });

  it('shows a failed Mark all as read beside the button, which stays for another try', async () => {
    renderAt('/announcements', [
      demoFeedMock(),
      postMock(PINNED.id, PINNED),
      { ...markAllMock(2), result: undefined, error: new Error('Network error') },
    ]);
    await screen.findByRole('article', { name: 'Holiday schedule' });
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all as read' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't mark them as read. Try again.",
    );
    expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeInTheDocument();
    expect(feedLink('Q1 planning kick-off')).toHaveTextContent('Unread');
  });

  it('loads more latest posts under the list, then focuses the first new one', async () => {
    renderAt('/announcements', [
      feedMock('ALL', { latest: [PLANNING], next: 'c-p-planning' }),
      postMock(PLANNING.id, PLANNING),
      feedMock('ALL', { latest: [EXPENSES], after: 'c-p-planning' }),
    ]);
    const button = await screen.findByRole('button', { name: 'Load more' });
    button.focus();
    fireEvent.click(button);
    const added = await screen.findByRole('link', { name: /New expense tool/ });
    expect(
      within(screen.getByRole('list', { name: 'Latest' })).getAllByRole('listitem'),
    ).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    // The button went away with focus on it: focus moves to the post it added.
    expect(added).toHaveFocus();
  });

  it.each([
    ['ALL', '/announcements', 'No announcements yet'],
    ['UNREAD', '/announcements?filter=unread', "You're all caught up"],
  ] as const)('says when %s is empty, keeping the post column', async (filter, url, message) => {
    renderAt(url, [feedMock(filter)], 'EMPLOYEE', 0);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.getByText('Select a post to read it')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New post' })).not.toBeInTheDocument();
  });

  it("doesn't preview a draft: with only drafts under Mine, the post column says to pick one", async () => {
    const draft = post('d-1', {
      title: 'My draft',
      isDraft: true,
      publishedAt: null,
      isRead: true,
      author: JORDAN_AUTHOR,
    });
    const { operations } = renderAt(
      '/announcements?filter=mine',
      [feedMock('MINE', { drafts: [draft] })],
      'MANAGER',
      0,
    );
    expect(await screen.findByRole('list', { name: 'Drafts' })).toBeInTheDocument();
    expect(screen.getByText('Select a post to read it')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(operations).not.toContain('Announcement');
  });

  it('keeps a post read under Unread in the list, without its dot, until the filter changes', async () => {
    const { router } = renderAt('/announcements?filter=unread', [
      feedMock('UNREAD', { latest: [PLANNING, post('p-other', { title: 'Another post' })] }),
      { ...postMock('p-other', post('p-other', { title: 'Another post' })), delay: 50 },
      postMock(PLANNING.id, PLANNING),
      markReadMock(PLANNING.id),
      feedMock('ALL', { latest: [{ ...PLANNING, isRead: true }] }),
      postMock(PLANNING.id, { ...PLANNING, isRead: true }),
      feedMock('UNREAD', { latest: [post('p-other', { title: 'Another post' })] }),
    ]);
    fireEvent.click(await screen.findByRole('link', { name: /Q1 planning kick-off/ }));
    await screen.findByRole('article', { name: 'Q1 planning kick-off' });
    await waitFor(() => expect(feedLink('Q1 planning kick-off')).not.toHaveTextContent('Unread'));
    expect(feedLink('Q1 planning kick-off')).toHaveAttribute('aria-current', 'true');
    expect(router.state.location.search).toBe('?filter=unread');

    // To All and back to Unread: loaded again, so the read post has gone from Unread.
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    await screen.findByRole('radio', { name: 'All', checked: true });
    fireEvent.click(screen.getByRole('radio', { name: /^Unread/ }));
    await waitFor(() =>
      expect(
        within(feed()).queryByRole('link', { name: /Q1 planning kick-off/ }),
      ).not.toBeInTheDocument(),
    );
    expect(feedLink('Another post')).toBeInTheDocument();
  });

  it('offers a manager New post when they have nothing of their own', async () => {
    renderAt('/announcements?filter=mine', [feedMock('MINE')], 'MANAGER', 0);
    expect(await screen.findByText("You haven't posted yet")).toBeInTheDocument();
    expect(within(feed()).getByRole('link', { name: 'New post' })).toHaveAttribute(
      'href',
      '/announcements?filter=mine&compose=new',
    );
  });

  it('shows an error with Retry when the feed fails', async () => {
    renderAt('/announcements', [
      {
        request: {
          query: demoFeedMock().request.query,
          variables: demoFeedMock().request.variables,
        },
        error: new Error('down'),
      },
      demoFeedMock(),
      postMock(PINNED.id, PINNED),
    ]);
    expect(await screen.findByText("Couldn't load announcements")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('list', { name: 'Pinned' })).toBeInTheDocument();
  });

  it("says when a post doesn't exist, with a way back", async () => {
    renderAt('/announcements/gone?filter=unread', [
      feedMock('UNREAD', { latest: [PLANNING] }),
      postMock('gone', null),
    ]);
    expect(await screen.findByText("This post doesn't exist or was deleted")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Announcements' })).toHaveAttribute(
      'href',
      '/announcements?filter=unread',
    );
  });

  describe('on a narrow screen', () => {
    beforeEach(narrowScreen);

    it('shows the feed alone, with no preview', async () => {
      const { operations } = renderAt('/announcements', [demoFeedMock()]);
      expect(await screen.findByRole('list', { name: 'Pinned' })).toBeInTheDocument();
      expect(screen.queryByRole('article')).not.toBeInTheDocument();
      expect(operations).not.toContain('Announcement');
    });

    it('shows an open post alone, with a link back that keeps the filter', async () => {
      renderAt('/announcements/p-planning?filter=unread', [
        postMock(PLANNING.id, PLANNING),
        markReadMock(PLANNING.id),
      ]);
      const article = await screen.findByRole('article', { name: 'Q1 planning kick-off' });
      expect(within(article).getByRole('link', { name: 'Announcements' })).toHaveAttribute(
        'href',
        '/announcements?filter=unread',
      );
      expect(screen.queryByRole('region', { name: 'Posts' })).not.toBeInTheDocument();
    });

    it('focuses the title of a post opened from the feed, then the item on the way back', async () => {
      const { router } = renderAt('/announcements', [
        demoFeedMock(),
        postMock(PLANNING.id, PLANNING),
        markReadMock(PLANNING.id),
        demoFeedMock(),
      ]);
      fireEvent.click(await screen.findByRole('link', { name: /Q1 planning kick-off/ }));
      const title = await screen.findByRole('heading', { level: 2, name: 'Q1 planning kick-off' });
      await waitFor(() => expect(title).toHaveFocus());

      fireEvent.click(screen.getByRole('link', { name: 'Announcements' }));
      expect(router.state.location.pathname).toBe('/announcements');
      await waitFor(() => expect(feedLink('Q1 planning kick-off')).toHaveFocus());
    });

    it("focuses the chosen filter on the way back from a post that isn't listed", async () => {
      renderAt('/announcements/p-other', [
        postMock('p-other', post('p-other', { title: 'Another post', isRead: true })),
        demoFeedMock(),
      ]);
      await screen.findByRole('article', { name: 'Another post' });
      fireEvent.click(screen.getByRole('link', { name: 'Announcements' }));
      await screen.findByRole('list', { name: 'Pinned' });
      await waitFor(() => expect(screen.getByRole('radio', { name: 'All' })).toHaveFocus());
    });

    it("doesn't move focus on a direct load or a reload, even with the state kept", async () => {
      renderAt({ pathname: '/announcements/p-expenses', state: { fromFeed: true } }, [
        postMock(EXPENSES.id, EXPENSES),
      ]);
      await screen.findByRole('article', { name: 'New expense tool' });
      expect(document.body).toHaveFocus();
    });

    it("doesn't move focus when the feed is reloaded after coming back", async () => {
      renderAt({ pathname: '/announcements', state: { returnTo: PLANNING.id } }, [demoFeedMock()]);
      await screen.findByRole('list', { name: 'Pinned' });
      expect(document.body).toHaveFocus();
    });
  });
});
