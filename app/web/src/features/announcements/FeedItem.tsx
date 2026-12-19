import { Link } from 'react-router';
import { Pill } from '../../components/ui/Pill';
import type { FeedItemFieldsFragment } from '../../gql/graphql';
import { classNames } from '../../lib/classNames';
import { formatDateTime, formatRelativeTime } from '../../lib/dates';
import { FROM_FEED } from './feedFocus';
import styles from './FeedItem.module.css';
import { feedMoment } from './postFormat';

type FeedItemProps = {
  post: FeedItemFieldsFragment;
  /** The post's URL, keeping the feed's filter. */
  to: string;
  /** Whether it's the post open beside the feed (not a preview). */
  current: boolean;
  /** The time "4h" counts back from. */
  now: Date;
  /** One line of excerpt instead of two, for a short list such as the dashboard's. */
  oneLine?: boolean;
};

/**
 * One post in the feed: a link to it holding the unread dot, the title, a two-line excerpt (the
 * API's plain text, so no Markdown here), the author, their department and how long ago, and a
 * Pinned or Draft tag.
 */
export function FeedItem({ post, to, current, now, oneLine = false }: FeedItemProps) {
  const unread = !post.isRead;
  const moment = feedMoment(post);
  const department = post.author.department?.name;
  return (
    <li>
      <Link
        to={to}
        state={FROM_FEED}
        data-post-id={post.id}
        aria-current={current ? 'true' : undefined}
        className={classNames(
          styles['feed-item'],
          unread && styles['feed-item--unread'],
          current && styles['feed-item--current'],
          oneLine && styles['feed-item--one-line'],
        )}
      >
        <span className={styles['feed-item__dot']} aria-hidden="true" />
        <span className={styles['feed-item__content']}>
          {unread && <span className="visually-hidden">Unread: </span>}
          <h3 className={styles['feed-item__title']}>{post.title}</h3>
          <span className={styles['feed-item__excerpt']}>{post.excerpt}</span>
          <span className={styles['feed-item__meta']}>
            {post.isPinned && <Pill tone="warning">Pinned</Pill>}
            {post.isDraft && <Pill>Draft</Pill>}
            <span>
              {post.author.displayName}
              {department && ` · ${department}`}
              {' · '}
              <time dateTime={moment} title={formatDateTime(moment)}>
                {formatRelativeTime(moment, now)}
              </time>
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}
