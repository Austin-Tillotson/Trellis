import type { FeedItemFieldsFragment } from '../../../gql/graphql';

/**
 * The newest post still unread, pinned or not, by when it was published. A post read since the
 * list loaded is skipped (its `isRead` is updated in the cache at once).
 */
export function newestUnread(
  posts: readonly FeedItemFieldsFragment[],
): FeedItemFieldsFragment | undefined {
  return posts
    .filter((post) => !post.isRead)
    .toSorted((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))[0];
}
