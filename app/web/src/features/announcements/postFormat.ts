// The words around a post: its meta line in the feed and its dates in the post view.
import { formatMomentDate, formatRelativeTime } from '../../lib/dates';

type Dated = {
  publishedAt?: string | null;
  updatedAt: string;
  isDraft: boolean;
};

/**
 * When a feed item's "4h" counts from: the publish time, or for a draft the last save (drafts
 * have no publish time).
 */
export function feedMoment(post: Dated): string {
  return post.publishedAt ?? post.updatedAt;
}

/**
 * The post view's date line: "Posted Nov 29", plus " · Edited Nov 30" once the text changed
 * after publishing (`editedAt`, never `updatedAt`, which also moves for a pin). A draft says when
 * it was last saved instead: "Draft · last saved 2h ago".
 */
export function postDateLine(
  post: Dated & { editedAt?: string | null },
  now: Date = new Date(),
): string {
  if (post.isDraft || !post.publishedAt)
    return `Draft · last saved ${savedAgo(post.updatedAt, now)}`;
  const posted = `Posted ${formatMomentDate(post.publishedAt, now)}`;
  return post.editedAt ? `${posted} · Edited ${formatMomentDate(post.editedAt, now)}` : posted;
}

/** "just now", "5m ago", "2d ago", or past four weeks the date ("Nov 3"). */
function savedAgo(iso: string, now: Date): string {
  const relative = formatRelativeTime(iso, now);
  if (relative === 'now') return 'just now';
  return /^\d/.test(relative) ? `${relative} ago` : relative;
}
