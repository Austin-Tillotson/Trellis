import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../test/a11y';
import type { Role } from '../../../gql/graphql';
import { createCache } from '../../../lib/apollo';
import {
  EXPENSES,
  feedMock,
  markReadMock,
  PINNED,
  PLANNING,
  post,
} from '../../../test/announcements';
import { pinToday } from '../../../test/timeOff';
import { viewerMock } from '../../../test/viewer';
import { useMarkRead } from '../../announcements/useMarkRead';
import { LatestAnnouncementsWidget } from './LatestAnnouncementsWidget';
import { UnreadAnnouncementsWidget } from './UnreadAnnouncementsWidget';

beforeEach(pinToday);
afterEach(() => {
  vi.useRealTimers();
});

function renderWidgets(ui: React.ReactNode, mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks} cache={createCache()}>
      <MemoryRouter>{ui}</MemoryRouter>
    </MockedProvider>,
  );
}

/** A failed feed request under `filter`. */
const feedError = (filter: 'ALL' | 'UNREAD'): MockLink.MockedResponse => ({
  request: feedMock(filter).request,
  error: new Error('Network down'),
});

describe('UnreadAnnouncementsWidget', () => {
  const tile = () => screen.getByRole('link', { name: /Unread announcements/ });

  it('shows the unread count and the newest unread title, and opens Unread', async () => {
    renderWidgets(<UnreadAnnouncementsWidget />, [
      viewerMock('EMPLOYEE', 0, 2),
      feedMock('UNREAD', { pinned: [PINNED], latest: [PLANNING] }),
    ]);
    const region = screen.getByRole('region', { name: 'Unread announcements' });
    expect(region).toHaveAttribute('aria-busy', 'true');
    await waitFor(() =>
      expect(tile()).toHaveTextContent('Unread announcements2Latest: Q1 planning kick-off'),
    );
    expect(tile()).toHaveAttribute('href', '/announcements?filter=unread');
    expect(region).not.toHaveAttribute('aria-busy');
  });

  it('passes the axe checks once loaded', async () => {
    renderWidgets(<UnreadAnnouncementsWidget />, [
      viewerMock('EMPLOYEE', 0, 2),
      feedMock('UNREAD', { pinned: [PINNED], latest: [PLANNING] }),
    ]);
    await waitFor(() => expect(tile()).toHaveTextContent('Latest: Q1 planning kick-off'));
    await expectNoA11yViolations();
  });

  it("says you're all caught up with nothing unread", async () => {
    renderWidgets(<UnreadAnnouncementsWidget />, [
      viewerMock('EMPLOYEE', 0, 0),
      feedMock('UNREAD'),
    ]);
    await waitFor(() => expect(tile()).toHaveTextContent("0You're all caught up"));
  });

  it('shows an error with Retry, which loads it again', async () => {
    renderWidgets(<UnreadAnnouncementsWidget />, [
      viewerMock('EMPLOYEE', 0, 1),
      feedError('UNREAD'),
      feedMock('UNREAD', { latest: [PLANNING] }),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: /Retry/ }));
    await waitFor(() => expect(tile()).toHaveTextContent('Latest: Q1 planning kick-off'));
  });

  it('follows a post read elsewhere: the count drops and Latest moves on', async () => {
    const older = post('p-older', {
      title: 'Older news',
      publishedAt: '2026-12-10T10:00:00.000000Z',
    });
    /** Opens (reads) the Q1 post when asked, as the Announcements page would. */
    function Reader() {
      const [open, setOpen] = useState(false);
      useMarkRead(open ? { id: PLANNING.id, isRead: false, isDraft: false } : undefined);
      return (
        <button type="button" onClick={() => setOpen(true)}>
          Read it
        </button>
      );
    }
    renderWidgets(
      <>
        <UnreadAnnouncementsWidget />
        <Reader />
      </>,
      [
        viewerMock('EMPLOYEE', 0, 2),
        feedMock('UNREAD', { latest: [PLANNING, older] }),
        markReadMock(PLANNING.id),
      ],
    );
    await waitFor(() => expect(tile()).toHaveTextContent('2Latest: Q1 planning kick-off'));
    fireEvent.click(screen.getByRole('button', { name: 'Read it' }));
    await waitFor(() => expect(tile()).toHaveTextContent('1Latest: Older news'));
  });
});

describe('LatestAnnouncementsWidget', () => {
  const card = () => screen.getByRole('region', { name: 'Announcements' });

  it('passes the axe checks once loaded', async () => {
    renderWidgets(<LatestAnnouncementsWidget />, [
      viewerMock('EMPLOYEE'),
      feedMock('ALL', { pinned: [PINNED], latest: [PLANNING, EXPENSES] }),
    ]);
    await within(card()).findAllByRole('listitem');
    await expectNoA11yViolations();
  });

  it('lists up to five posts, pinned first, each opening its post', async () => {
    const latest = [PLANNING, EXPENSES, post('p-3'), post('p-4'), post('p-5')];
    renderWidgets(<LatestAnnouncementsWidget />, [
      viewerMock('EMPLOYEE'),
      feedMock('ALL', { pinned: [PINNED], latest }),
    ]);
    const items = await within(card()).findAllByRole('listitem');
    expect(items).toHaveLength(5);
    const links = items.map((item) => within(item).getByRole('link'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/announcements/p-holidays',
      '/announcements/p-planning',
      '/announcements/p-expenses',
      '/announcements/p-3',
      '/announcements/p-4',
    ]);
    // Pinned with its tag; unread posts say so; the excerpt is the API's plain text.
    expect(links[0]).toHaveTextContent('Pinned');
    expect(links[0]).toHaveTextContent('Offices close Dec 24 – Jan 1.');
    expect(within(links[1]!).getByText('Unread:')).toBeInTheDocument();
    expect(within(links[2]!).queryByText('Unread:')).not.toBeInTheDocument();
    expect(within(card()).getByRole('link', { name: 'View all' })).toHaveAttribute(
      'href',
      '/announcements',
    );
  });

  it.each([
    ['MANAGER', true],
    ['ADMIN', true],
    ['EMPLOYEE', false],
  ] as [Role, boolean][])('when empty, offers %s New post: %s', async (role, offered) => {
    renderWidgets(<LatestAnnouncementsWidget />, [viewerMock(role), feedMock('ALL')]);
    expect(await within(card()).findByText('No announcements yet')).toBeInTheDocument();
    await waitFor(() =>
      expect(Boolean(within(card()).queryByRole('link', { name: 'New post' }))).toBe(offered),
    );
    if (offered) {
      expect(within(card()).getByRole('link', { name: 'New post' })).toHaveAttribute(
        'href',
        '/announcements?compose=new',
      );
    }
  });

  it('shows placeholders while loading, then an error with Retry', async () => {
    renderWidgets(<LatestAnnouncementsWidget />, [
      viewerMock('EMPLOYEE'),
      feedError('ALL'),
      feedMock('ALL', { latest: [PLANNING] }),
    ]);
    expect(card().querySelector('[aria-busy="true"]')).not.toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /Retry/ }));
    expect(await within(card()).findByText('Q1 planning kick-off')).toBeInTheDocument();
  });
});
