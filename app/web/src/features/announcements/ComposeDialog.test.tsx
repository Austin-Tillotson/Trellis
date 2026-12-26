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
  createMock,
  feedMock,
  JORDAN_AUTHOR,
  pinnedIdsMock,
  post,
  postMock,
  publishMock,
  updateMock,
} from '../../test/announcements';
import { pinToday } from '../../test/timeOff';
import { viewerMock } from '../../test/viewer';
import { AnnouncementsPage } from './AnnouncementsPage';

beforeEach(pinToday);
afterEach(() => {
  vi.useRealTimers();
});

const NEW_POST = post('p-new', {
  title: 'Offsite',
  body: 'In **Denver**.',
  isRead: true,
  canEdit: true,
  author: JORDAN_AUTHOR,
});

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

const dialog = () => screen.getByRole('dialog', { name: 'New announcement' });
const title = () => within(dialog()).getByRole('textbox', { name: 'Title' });
const body = () => within(dialog()).getByRole('textbox', { name: 'Body' });
const fill = (titleText: string, bodyText: string) => {
  fireEvent.change(title(), { target: { value: titleText } });
  fireEvent.change(body(), { target: { value: bodyText } });
};
const sent = (operations: { name: string }[], name: string) =>
  operations.filter((operation) => operation.name === name);

describe('ComposeDialog, writing a new post', () => {
  it('opens wide from ?compose=new for a manager, with the fields and footer', async () => {
    renderAt('/announcements?compose=new', [feedMock('ALL'), pinnedIdsMock(1)]);
    const compose = await screen.findByRole('dialog', { name: 'New announcement' });
    expect(compose.className).toMatch(/dialog--wide/);
    // The demo notice describes the dialog, so it's read on opening though focus goes to Title.
    expect(compose).toHaveAccessibleDescription(
      'Posts are visible to every visitor and reset every night.',
    );
    expect(
      within(compose)
        .getByText('Posts are visible to every visitor and reset every night.')
        .compareDocumentPosition(title()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(title()).toHaveValue('');
    expect(within(compose).getByRole('toolbar', { name: 'Formatting' })).toBeInTheDocument();
    expect(within(compose).getByText(/Markdown supported/)).toBeInTheDocument();
    const pin = within(compose).getByRole('switch', { name: 'Pin to top' });
    expect(pin).not.toBeChecked();
    expect(pin).toHaveAccessibleDescription('Stays first until unpinned');
    expect(
      within(compose)
        .getAllByRole('button')
        .map((button) => button.textContent)
        .slice(-3),
    ).toEqual(['Save draft', 'Cancel', 'Publish']);
  });

  it('passes the axe checks while open', async () => {
    renderAt('/announcements?compose=new', [feedMock('ALL'), pinnedIdsMock(1)]);
    await screen.findByRole('dialog', { name: 'New announcement' });
    await expectNoA11yViolations();
  });

  it('ignores ?compose=new for an employee', async () => {
    renderAt('/announcements?compose=new', [feedMock('ALL')], 'EMPLOYEE');
    expect(await screen.findByText('No announcements yet')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sends nothing with problems showing, and focuses the first', async () => {
    const { operations } = renderAt('/announcements?compose=new', [
      feedMock('ALL'),
      pinnedIdsMock(0),
    ]);
    await screen.findByRole('dialog', { name: 'New announcement' });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Publish' }));
    expect(title()).toHaveFocus();
    expect(title()).toHaveAccessibleDescription(/Add a title\./);
    expect(within(dialog()).getByText('Write something.')).toBeInTheDocument();
    expect(within(dialog()).getByRole('button', { name: 'Publish' })).toBeEnabled();
    fireEvent.change(title(), { target: { value: 'x'.repeat(121) } });
    expect(sent(operations, 'CreateAnnouncement')).toHaveLength(0);
  });

  it('publishes, pinned when asked, then goes to the post and says so', async () => {
    const { router, operations } = renderAt('/announcements?compose=new', [
      feedMock('ALL'),
      pinnedIdsMock(1),
      createMock(
        { input: { title: 'Offsite', body: 'In **Denver**.' }, publish: true, pinned: true },
        { ...NEW_POST, isPinned: true },
      ),
      postMock('p-new', { ...NEW_POST, isPinned: true }),
      feedMock('ALL', { pinned: [{ ...NEW_POST, isPinned: true }] }),
    ]);
    await screen.findByRole('dialog', { name: 'New announcement' });
    fill('Offsite', 'In **Denver**.');
    fireEvent.click(within(dialog()).getByRole('switch', { name: 'Pin to top' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Publish' }));

    expect(await screen.findByText('Published')).toBeInTheDocument();
    // The announcement can come a moment before the navigation finishes.
    await waitFor(() => expect(router.state.location.pathname).toBe('/announcements/p-new'));
    expect(router.state.location.search).toBe('');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'New announcement' })).not.toBeInTheDocument(),
    );
    expect(sent(operations, 'CreateAnnouncement')).toHaveLength(1);
    const heading = await screen.findByRole('heading', { level: 2, name: 'Offsite' });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it('saves a draft and opens it under Mine', async () => {
    const draft = { ...NEW_POST, isDraft: true, publishedAt: null };
    const { router } = renderAt('/announcements?compose=new', [
      feedMock('ALL'),
      pinnedIdsMock(0),
      createMock(
        { input: { title: 'Offsite', body: 'In **Denver**.' }, publish: false, pinned: false },
        draft,
      ),
      postMock('p-new', draft),
      feedMock('MINE', { drafts: [draft] }),
    ]);
    await screen.findByRole('dialog', { name: 'New announcement' });
    fill('Offsite', 'In **Denver**.');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved')).toBeInTheDocument();
    // The announcement can come a moment before the navigation finishes.
    await waitFor(() => expect(router.state.location.pathname).toBe('/announcements/p-new'));
    expect(router.state.location.search).toBe('?filter=mine');
  });

  it('disables Pin to top, saying why, when three posts are pinned', async () => {
    renderAt('/announcements?compose=new', [feedMock('ALL'), pinnedIdsMock(3)]);
    await screen.findByRole('dialog', { name: 'New announcement' });
    const pin = within(dialog()).getByRole('switch', { name: 'Pin to top' });
    await waitFor(() => expect(pin).toBeDisabled());
    expect(pin).toHaveAccessibleDescription('Three posts are already pinned');
  });

  it("shows the API's refusals: fieldErrors under fields, a conflict as a banner", async () => {
    const input = { title: 'Offsite', body: 'In **Denver**.' };
    renderAt('/announcements?compose=new', [
      feedMock('ALL'),
      pinnedIdsMock(2),
      createMock(
        { input, publish: true, pinned: true },
        { message: 'Three posts are already pinned.', extensions: { code: 'CONFLICT' } },
      ),
      createMock(
        { input, publish: true, pinned: false },
        {
          message: 'Keep the title to 120 characters or fewer.',
          extensions: {
            code: 'BAD_USER_INPUT',
            fieldErrors: { title: 'Keep the title to 120 characters or fewer.' },
          },
        },
      ),
    ]);
    await screen.findByRole('dialog', { name: 'New announcement' });
    fill(input.title, input.body);
    fireEvent.click(within(dialog()).getByRole('switch', { name: 'Pin to top' }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Publish' }));
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(
      'Three posts are already pinned.',
    );

    fireEvent.click(within(dialog()).getByRole('switch', { name: 'Pin to top' }));
    expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Publish' }));
    expect(
      await within(dialog()).findByText('Keep the title to 120 characters or fewer.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(title()).toHaveFocus());
  });

  it('asks before discarding what was written, and closing removes the parameter', async () => {
    const { router } = renderAt('/announcements?compose=new', [feedMock('ALL'), pinnedIdsMock(0)]);
    await screen.findByRole('dialog', { name: 'New announcement' });
    fireEvent.change(title(), { target: { value: 'Half a thought' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));

    const confirm = screen.getByRole('dialog', { name: 'Discard this post?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(title()).toHaveValue('Half a thought');

    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Discard this post?' })).getByRole('button', {
        name: 'Discard',
      }),
    );
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.queryByRole('dialog', { name: 'New announcement' })).not.toBeInTheDocument();
  });

  it('closes without asking when nothing was written', async () => {
    const { router } = renderAt('/announcements?compose=new', [feedMock('ALL'), pinnedIdsMock(0)]);
    await screen.findByRole('dialog', { name: 'New announcement' });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.queryByRole('dialog', { name: 'Discard this post?' })).not.toBeInTheDocument();
  });
});

describe('ComposeDialog, the pin on a draft', () => {
  it('refuses to save a pinned draft, on the switch, and saves once Pin is off', async () => {
    const draft = { ...NEW_POST, isDraft: true, publishedAt: null };
    const { operations } = renderAt('/announcements?compose=new', [
      feedMock('ALL'),
      pinnedIdsMock(0),
      createMock(
        { input: { title: 'Offsite', body: 'In **Denver**.' }, publish: false, pinned: false },
        draft,
      ),
      postMock('p-new', draft),
      feedMock('MINE', { drafts: [draft] }),
    ]);
    await screen.findByRole('dialog', { name: 'New announcement' });
    fill('Offsite', 'In **Denver**.');
    const pin = within(dialog()).getByRole('switch', { name: 'Pin to top' });
    fireEvent.click(pin);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Save draft' }));

    expect(pin).toHaveFocus();
    expect(pin).toHaveAttribute('aria-invalid', 'true');
    expect(pin).toHaveAccessibleDescription(
      "Stays first until unpinned Drafts can't be pinned. Publish it to pin it.",
    );
    expect(sent(operations, 'CreateAnnouncement')).toHaveLength(0);

    fireEvent.click(pin);
    expect(pin).not.toHaveAttribute('aria-invalid');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved')).toBeInTheDocument();
  });
});

describe('ComposeDialog, editing from ?compose=<id>', () => {
  const PUBLISHED = post('p-mine', {
    title: 'Gateway migration',
    body: 'All done.',
    isRead: true,
    canEdit: true,
    author: JORDAN_AUTHOR,
  });
  const DRAFT = post('d-mine', {
    title: 'Offsite',
    body: 'Save the date.',
    isDraft: true,
    publishedAt: null,
    isRead: true,
    canEdit: true,
    author: JORDAN_AUTHOR,
  });
  const editDialog = (name: string) => screen.getByRole('dialog', { name });

  it('edits a published post: no pin, a note, and Save changes keeps the filter', async () => {
    const edited = {
      ...PUBLISHED,
      title: 'Gateway migration complete',
      editedAt: '2026-12-15T19:00:00.000000Z',
    };
    const { router } = renderAt('/announcements/p-mine?filter=mine&compose=p-mine', [
      feedMock('MINE', { latest: [PUBLISHED] }),
      postMock('p-mine', PUBLISHED),
      postMock('p-mine', PUBLISHED),
      updateMock(
        { id: 'p-mine', input: { title: 'Gateway migration complete', body: 'All done.' } },
        edited,
      ),
      feedMock('MINE', { latest: [edited] }),
      postMock('p-mine', edited),
    ]);
    const compose = await screen.findByRole('dialog', { name: 'Edit announcement' });
    expect(compose).toHaveAccessibleDescription(
      'Posts are visible to every visitor and reset every night.',
    );
    expect(within(compose).getByText('Readers will see it as edited.')).toBeInTheDocument();
    expect(within(compose).getByRole('textbox', { name: 'Title' })).toHaveValue(
      'Gateway migration',
    );
    expect(within(compose).getByRole('textbox', { name: 'Body' })).toHaveValue('All done.');
    expect(within(compose).queryByRole('switch')).not.toBeInTheDocument();
    expect(within(compose).queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument();

    fireEvent.change(within(compose).getByRole('textbox', { name: 'Title' }), {
      target: { value: 'Gateway migration complete' },
    });
    fireEvent.click(within(compose).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved')).toBeInTheDocument();
    // The announcement can come a moment before the navigation finishes.
    await waitFor(() => expect(router.state.location.pathname).toBe('/announcements/p-mine'));
    expect(router.state.location.search).toBe('?filter=mine');
    // The post was already open: focus still goes to its title, not back to the page.
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: /^Gateway migration/ })).toHaveFocus(),
    );
  });

  it('focuses the title after publishing the draft that is open', async () => {
    const published = {
      ...DRAFT,
      isDraft: false,
      publishedAt: '2026-12-15T19:00:00.000000Z',
    };
    renderAt('/announcements/d-mine?filter=mine&compose=d-mine', [
      feedMock('MINE', { drafts: [DRAFT] }),
      postMock('d-mine', DRAFT),
      postMock('d-mine', DRAFT),
      pinnedIdsMock(0),
      publishMock(
        { id: 'd-mine', input: { title: 'Offsite', body: 'Save the date.' }, pinned: false },
        published,
      ),
      postMock('d-mine', published),
      postMock('d-mine', published),
      feedMock('ALL', { latest: [published] }),
    ]);
    const compose = await screen.findByRole('dialog', { name: 'Edit draft' });
    expect(compose).toHaveAccessibleDescription(
      'Posts are visible to every visitor and reset every night.',
    );
    expect(await screen.findByRole('article', { name: 'Offsite' })).toBeInTheDocument();
    fireEvent.click(within(compose).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Published')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: 'Offsite' })).toHaveFocus(),
    );
  });

  it("publishes a draft with the form's title and body in one call", async () => {
    const published = {
      ...DRAFT,
      title: 'Q1 offsite',
      isDraft: false,
      publishedAt: '2026-12-15T19:00:00.000000Z',
      isPinned: true,
    };
    const { router, operations } = renderAt('/announcements?filter=mine&compose=d-mine', [
      feedMock('MINE', { drafts: [DRAFT] }),
      postMock('d-mine', DRAFT),
      pinnedIdsMock(0),
      publishMock(
        { id: 'd-mine', input: { title: 'Q1 offsite', body: 'Save the date.' }, pinned: true },
        published,
      ),
      postMock('d-mine', published),
      feedMock('ALL', { pinned: [published] }),
    ]);
    const compose = await screen.findByRole('dialog', { name: 'Edit draft' });
    fireEvent.change(within(compose).getByRole('textbox', { name: 'Title' }), {
      target: { value: 'Q1 offsite' },
    });
    fireEvent.click(within(compose).getByRole('switch', { name: 'Pin to top' }));
    fireEvent.click(within(compose).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Published')).toBeInTheDocument();
    // The announcement can come a moment before the navigation finishes.
    await waitFor(() => expect(router.state.location.pathname).toBe('/announcements/d-mine'));
    expect(router.state.location.search).toBe('');
    expect(sent(operations, 'PublishAnnouncement')).toHaveLength(1);
    expect(sent(operations, 'UpdateAnnouncement')).toHaveLength(0);
  });

  it('asks "Discard your changes?" when closing an edit with changes', async () => {
    renderAt('/announcements?filter=mine&compose=d-mine', [
      feedMock('MINE', { drafts: [DRAFT] }),
      postMock('d-mine', DRAFT),
      pinnedIdsMock(0),
    ]);
    const compose = await screen.findByRole('dialog', { name: 'Edit draft' });
    fireEvent.change(within(compose).getByRole('textbox', { name: 'Body' }), {
      target: { value: 'Changed' },
    });
    fireEvent.click(within(compose).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('dialog', { name: 'Discard your changes?' })).toBeInTheDocument();
    expect(editDialog('Edit draft')).toBeInTheDocument();
  });

  it.each([
    [
      "a post they can't edit",
      post('p-other', { title: 'Not mine', canEdit: false, isRead: true }),
    ],
    ["a missing post or someone else's draft", null],
  ])('opens nothing for %s', async (_name, result) => {
    renderAt('/announcements?compose=p-other', [
      feedMock('ALL', { latest: [post('p-1', { title: 'First', isRead: true })] }),
      postMock('p-other', result),
      // Later than the post asked to edit, so that one has certainly loaded by the check.
      { ...postMock('p-1', post('p-1', { title: 'First', isRead: true })), delay: 100 },
    ]);
    await screen.findByRole('article', { name: 'First' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("doesn't even load the post for an employee", async () => {
    const { operations } = renderAt(
      '/announcements?compose=p-other',
      [feedMock('ALL')],
      'EMPLOYEE',
    );
    await screen.findByText('No announcements yet');
    expect(sent(operations, 'Announcement')).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
