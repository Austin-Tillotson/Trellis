// Announcement posts and query mocks for web tests. Times are relative to the tests' pinned
// clock (Dec 15, 2026, 19:00 UTC; see `pinToday`).
import type { MockLink } from '@apollo/client/testing';
import {
  AnnouncementFeedQuery,
  AnnouncementQuery,
  CreateAnnouncementMutation,
  DeleteAnnouncementMutation,
  MarkAllAnnouncementsReadMutation,
  MarkAnnouncementReadMutation,
  PinnedAnnouncementIdsQuery,
  PublishAnnouncementMutation,
  SetAnnouncementPinnedMutation,
  UpdateAnnouncementMutation,
} from '../features/announcements/queries';
import type { AnnouncementFilter, AnnouncementInput } from '../gql/graphql';

const PRIYA = {
  __typename: 'Employee',
  id: 'e-priya',
  displayName: 'Priya Shah',
  initials: 'PS',
  avatarColor: '#4ade80',
  jobTitle: 'Head of People',
  department: { __typename: 'Department', id: 'd-people-ops', name: 'People Ops' },
} as const;

const MARCUS = {
  __typename: 'Employee',
  id: 'e-marcus',
  displayName: 'Marcus Lee',
  initials: 'ML',
  avatarColor: '#fb923c',
  jobTitle: 'VP Product',
  department: { __typename: 'Department', id: 'd-product', name: 'Product' },
} as const;

export const JORDAN_AUTHOR = {
  __typename: 'Employee',
  id: 'e-jordan',
  displayName: 'Jordan Reyes',
  initials: 'JR',
  avatarColor: '#7c83ff',
  jobTitle: 'Engineering Manager',
  department: { __typename: 'Department', id: 'd-engineering', name: 'Engineering' },
} as const;

export type Post = ReturnType<typeof post>;

/** A published post by Marcus, 4 hours old and unread, with `overrides`. */
export function post(id: string, overrides: Partial<Record<string, unknown>> = {}) {
  return {
    __typename: 'Announcement' as const,
    id,
    title: `Post ${id}`,
    excerpt: `The start of post ${id}.`,
    body: `The body of post ${id}.`,
    publishedAt: '2026-12-15T15:00:00.000000Z' as string | null,
    editedAt: null as string | null,
    updatedAt: '2026-12-15T15:00:00.000000Z',
    isPinned: false,
    isDraft: false,
    isRead: false,
    canEdit: false,
    canPin: false,
    canDelete: false,
    author: MARCUS as typeof MARCUS | typeof PRIYA | typeof JORDAN_AUTHOR,
    ...overrides,
  };
}

/** The demo feed: one pinned post by Priya, and two latest by Marcus (the second already read). */
export const PINNED = post('p-holidays', {
  title: 'Holiday schedule',
  excerpt: 'Offices close Dec 24 – Jan 1.',
  body: '## Key dates\n\n| Date | Status |\n| --- | --- |\n| Dec 24 | Holiday |\n\nSee [Time off](/time-off) or the [handbook](https://example.com/handbook).',
  publishedAt: '2026-11-29T17:00:00.000000Z',
  editedAt: '2026-11-30T17:00:00.000000Z',
  updatedAt: '2026-12-14T17:00:00.000000Z',
  isPinned: true,
  author: PRIYA,
});
export const PLANNING = post('p-planning', { title: 'Q1 planning kick-off' });
export const EXPENSES = post('p-expenses', {
  title: 'New expense tool',
  publishedAt: '2026-12-14T15:00:00.000000Z',
  isRead: true,
});

type FeedMockOptions = {
  pinned?: Post[];
  latest?: Post[];
  drafts?: Post[];
  after?: string;
  /** Cursor of the last post, when there's another page. */
  next?: string;
};

/** A mock for the feed query under `filter`. */
export function feedMock(
  filter: AnnouncementFilter,
  { pinned = [], latest = [], drafts = [], after, next }: FeedMockOptions = {},
): MockLink.MockedResponse {
  const withDrafts = filter === 'MINE';
  return {
    request: {
      query: AnnouncementFeedQuery,
      variables: { filter, first: 20, withDrafts, ...(after ? { after } : {}) },
    },
    result: {
      data: {
        pinnedAnnouncements: pinned,
        announcements: {
          __typename: 'AnnouncementConnection',
          edges: latest.map((node) => ({
            __typename: 'AnnouncementEdge',
            cursor: `c-${node.id}`,
            node,
          })),
          pageInfo: {
            __typename: 'PageInfo',
            hasNextPage: next !== undefined,
            endCursor: next ?? (latest.length ? `c-${latest.at(-1)!.id}` : null),
          },
        },
        ...(withDrafts ? { myAnnouncementDrafts: drafts } : {}),
      },
    },
  };
}

/** The demo feed under All. */
export const demoFeedMock = () =>
  feedMock('ALL', { pinned: [PINNED], latest: [PLANNING, EXPENSES] });

/** A mock for one post (null: not found). */
export function postMock(id: string, result: Post | null): MockLink.MockedResponse {
  return {
    request: { query: AnnouncementQuery, variables: { id } },
    result: { data: { announcement: result } },
  };
}

/** A mock for marking `id` read, answered after `delay` milliseconds. */
export function markReadMock(id: string, delay = 0): MockLink.MockedResponse {
  return {
    request: { query: MarkAnnouncementReadMutation, variables: { id } },
    result: { data: { markAnnouncementRead: { __typename: 'Announcement', id, isRead: true } } },
    delay,
  };
}

/** A mock for Mark all as read, marking `count` posts. */
export function markAllMock(count: number): MockLink.MockedResponse {
  return {
    request: { query: MarkAllAnnouncementsReadMutation },
    result: { data: { markAllAnnouncementsRead: count } },
  };
}

/** A mock for the pin-limit check: `count` posts pinned. */
export function pinnedIdsMock(count: number): MockLink.MockedResponse {
  return {
    request: { query: PinnedAnnouncementIdsQuery },
    result: {
      data: {
        pinnedAnnouncements: Array.from({ length: count }, (_, index) => ({
          __typename: 'Announcement',
          id: `pin-${index}`,
        })),
      },
    },
  };
}

/** The GraphQL error a mutation mock answers with. */
type MockError = { message: string; extensions: Record<string, unknown> };

/** The answer to a save: the post, or a GraphQL error. */
function saveResult(field: string, result: Post | MockError) {
  return 'message' in result ? { errors: [result] } : { data: { [field]: result } };
}

/** A mock for creating a post. */
export function createMock(
  variables: { input: AnnouncementInput; publish: boolean; pinned: boolean },
  result: Post | MockError,
): MockLink.MockedResponse {
  return {
    request: { query: CreateAnnouncementMutation, variables },
    result: saveResult('createAnnouncement', result),
  };
}

/** A mock for saving a post's title and body. */
export function updateMock(
  variables: { id: string; input: AnnouncementInput },
  result: Post | MockError,
): MockLink.MockedResponse {
  return {
    request: { query: UpdateAnnouncementMutation, variables },
    result: saveResult('updateAnnouncement', result),
  };
}

/** A mock for pinning or unpinning a post. */
export function setPinnedMock(
  variables: { id: string; pinned: boolean },
  result: Post | MockError,
): MockLink.MockedResponse {
  return {
    request: { query: SetAnnouncementPinnedMutation, variables },
    result: saveResult('setAnnouncementPinned', result),
  };
}

/** A mock for deleting a post: its ID back, or a GraphQL error. */
export function deleteMock(id: string, result: string | MockError): MockLink.MockedResponse {
  return {
    request: { query: DeleteAnnouncementMutation, variables: { id } },
    result:
      typeof result === 'string' ? { data: { deleteAnnouncement: result } } : { errors: [result] },
  };
}

/** A mock for publishing a draft. */
export function publishMock(
  variables: { id: string; input: AnnouncementInput; pinned: boolean },
  result: Post | MockError,
): MockLink.MockedResponse {
  return {
    request: { query: PublishAnnouncementMutation, variables },
    result: saveResult('publishAnnouncement', result),
  };
}
