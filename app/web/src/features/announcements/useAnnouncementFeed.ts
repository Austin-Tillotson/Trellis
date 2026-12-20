import { NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { useState } from 'react';
import type { AnnouncementFilter, FeedItemFieldsFragment } from '../../gql/graphql';
import { AnnouncementFeedQuery } from './queries';

/** How many latest posts a page of the feed holds. */
export const FEED_PAGE_SIZE = 20;

export type FeedState = {
  /** The viewer's drafts, most recently saved first. Under Mine only; empty otherwise. */
  drafts: FeedItemFieldsFragment[];
  /** Pinned posts, newest pin first (at most 3). */
  pinned: FeedItemFieldsFragment[];
  /** The rest, newest first, as far as loaded. */
  latest: FeedItemFieldsFragment[];
  /** True before the first answer for this filter (not while loading more). */
  loading: boolean;
  error: Error | undefined;
  retry: () => void;
  /** Whether "Load more" has more to load. */
  hasMore: boolean;
  loadingMore: boolean;
  /** The last "Load more" failed; the posts already shown stay. */
  loadMoreFailed: boolean;
  loadMore: () => void;
  /** The first post in the feed (first pinned, else first latest), for the wide-screen preview. */
  firstPostId: string | undefined;
};

/**
 * The feed for a filter: drafts (under Mine), pinned posts and the latest page, from one query.
 * Each filter is loaded again when it's shown (cache-and-network), so a post read under Unread
 * stays in that list until the filter is changed or the page reloads.
 */
export function useAnnouncementFeed(filter: AnnouncementFilter): FeedState {
  const { data, error, refetch, fetchMore, networkStatus } = useQuery(AnnouncementFeedQuery, {
    variables: { filter, first: FEED_PAGE_SIZE, withDrafts: filter === 'MINE' },
    fetchPolicy: 'cache-and-network',
    notifyOnNetworkStatusChange: true,
  });
  const pinned = data?.pinnedAnnouncements ?? [];
  const latest = data?.announcements.edges.map((edge) => edge.node) ?? [];
  const pageInfo = data?.announcements.pageInfo;
  const loadingMore = networkStatus === NetworkStatus.fetchMore;

  // A failed "Load more" belongs to the filter it happened under, and is forgotten when the
  // filter changes (during render, so no render shows it under another filter).
  const [failedFilter, setFailedFilter] = useState<AnnouncementFilter | null>(null);
  if (failedFilter !== null && failedFilter !== filter) setFailedFilter(null);

  return {
    drafts: data?.myAnnouncementDrafts ?? [],
    pinned,
    latest,
    loading: !data && networkStatus !== NetworkStatus.error,
    error: data ? undefined : error,
    // A failed retry shows up in `error` on the next render, so its promise can be ignored.
    retry: () => void refetch().catch(() => undefined),
    hasMore: pageInfo?.hasNextPage ?? false,
    loadingMore,
    loadMoreFailed: failedFilter === filter,
    loadMore: () => {
      if (!pageInfo?.endCursor || loadingMore) return;
      setFailedFilter(null);
      fetchMore({ variables: { after: pageInfo.endCursor } }).catch(() => setFailedFilter(filter));
    },
    firstPostId: pinned[0]?.id ?? latest[0]?.id,
  };
}
