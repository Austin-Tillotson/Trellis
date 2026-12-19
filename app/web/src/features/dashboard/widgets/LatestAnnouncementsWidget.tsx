import { Megaphone, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { ButtonLink } from '../../../components/ui/ButtonLink';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { FeedItem } from '../../announcements/FeedItem';
import { useAnnouncementFeed } from '../../announcements/useAnnouncementFeed';
import { POSTER_ROLES, isVisibleTo } from '../../viewer/roles';
import { useViewer } from '../../viewer/useViewer';
import styles from './LatestAnnouncementsWidget.module.css';

/** Posts shown, pinned first. */
export const MAX_POSTS = 5;

/**
 * The dashboard's Announcements card: up to five posts, pinned first and then the latest, each
 * as on the Announcements page (unread dot, title, a line of the excerpt as plain text, author,
 * department and when, Pinned tag) and opening that post. View all opens the page. Empty, it
 * offers managers and admins New post.
 *
 * Reads the page's own All feed query, with the same variables, so they share one cached list:
 * a post read on the page loses its dot here too.
 */
export function LatestAnnouncementsWidget() {
  // Read once, so "4h" doesn't change under the reader while the card is open.
  const [now] = useState(() => new Date());
  const { viewer } = useViewer();
  const feed = useAnnouncementFeed('ALL');
  const posts = [...feed.pinned, ...feed.latest].slice(0, MAX_POSTS);

  let content;
  if (feed.error) {
    content = <ErrorState title="Couldn't load announcements" onRetry={feed.retry} />;
  } else if (feed.loading) {
    content = <LatestSkeleton />;
  } else if (posts.length === 0) {
    content = (
      <EmptyState
        icon={Megaphone}
        title="No announcements yet"
        action={
          isVisibleTo(POSTER_ROLES, viewer?.role) && (
            <ButtonLink to="/announcements?compose=new" variant="primary" size="sm" icon={Plus}>
              New post
            </ButtonLink>
          )
        }
      />
    );
  } else {
    content = (
      <ul className={styles['latest-announcements__list']}>
        {posts.map((post) => (
          <FeedItem
            key={post.id}
            post={post}
            to={`/announcements/${encodeURIComponent(post.id)}`}
            current={false}
            now={now}
            oneLine
          />
        ))}
      </ul>
    );
  }

  return (
    <Card
      title="Announcements"
      flush={!feed.error && !feed.loading && posts.length > 0}
      actions={
        <Link to="/announcements" className={styles['latest-announcements__view-all']}>
          View all
        </Link>
      }
    >
      <div aria-busy={feed.loading ? true : undefined}>{content}</div>
    </Card>
  );
}

/** Placeholder rows in the card's shape while the posts load. */
function LatestSkeleton() {
  return (
    <div className={styles['latest-announcements__skeleton']} aria-hidden="true">
      {[0, 1, 2].map((row) => (
        <span key={row} className={styles['latest-announcements__skeleton-row']}>
          <Skeleton width="60%" height={14} />
          <Skeleton width="90%" height={12} />
          <Skeleton width={140} height={10} />
        </span>
      ))}
    </div>
  );
}
