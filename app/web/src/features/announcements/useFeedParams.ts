import { useSearchParams } from 'react-router';
import type { AnnouncementFilter } from '../../gql/graphql';

/** The feed's filters, as the URL spells them. All is the default and isn't in the URL. */
const URL_FILTERS: Readonly<Record<string, AnnouncementFilter>> = {
  unread: 'UNREAD',
  mine: 'MINE',
};

/**
 * The feed filter from the URL's `?filter=`. Anything unknown is All, and so is Mine for someone
 * who can't post (they'd only ever see an empty list).
 */
export function parseFeedFilter(params: URLSearchParams, canPost: boolean): AnnouncementFilter {
  const filter = URL_FILTERS[params.get('filter') ?? ''] ?? 'ALL';
  return filter === 'MINE' && !canPost ? 'ALL' : filter;
}

/** The URL's search params with the filter set (All removes it). Other params are kept. */
export function withFeedFilter(
  params: URLSearchParams,
  filter: AnnouncementFilter,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (filter === 'ALL') next.delete('filter');
  else next.set('filter', filter.toLowerCase());
  return next;
}

/** A link to the feed or one post that keeps the filter, e.g. `/announcements/abc?filter=unread`. */
export function announcementsHref(params: URLSearchParams, id?: string): string {
  const filter = params.get('filter');
  const search = filter ? `?${new URLSearchParams({ filter }).toString()}` : '';
  return `/announcements${id ? `/${encodeURIComponent(id)}` : ''}${search}`;
}

export type FeedParams = {
  filter: AnnouncementFilter;
  /** Sets the filter as a new history entry, so Back undoes it. The open post stays open. */
  setFilter: (filter: AnnouncementFilter) => void;
  /** A link to a post (or, with no ID, the feed) keeping the filter. */
  hrefFor: (id?: string) => string;
};

/**
 * The feed's filter, kept in the URL so reload, Back and shared links show the same view.
 *
 * @param canPost - Whether the viewer may write posts (Mine is theirs only).
 */
export function useFeedParams(canPost: boolean): FeedParams {
  const [searchParams, setSearchParams] = useSearchParams();
  return {
    filter: parseFeedFilter(searchParams, canPost),
    setFilter: (filter) =>
      setSearchParams((current) => withFeedFilter(current, filter), { preventScrollReset: true }),
    hrefFor: (id) => announcementsHref(searchParams, id),
  };
}
