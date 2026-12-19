import { Megaphone } from 'lucide-react';
import { useId } from 'react';
import { ErrorState } from '../../../components/ui/ErrorState';
import { useAnnouncementFeed } from '../../announcements/useAnnouncementFeed';
import { useViewer } from '../../viewer/useViewer';
import { StatTile, StatTileSkeleton } from './StatTile';
import styles from './UnreadAnnouncementsWidget.module.css';
import { newestUnread } from './unreadAnnouncements';

/** The Announcements page with the Unread filter. */
const UNREAD_PATH = '/announcements?filter=unread';

/**
 * The dashboard's Unread announcements tile, the stats row's fourth: how many posts by others
 * the viewer hasn't opened (the nav badge's count), and the newest one's title, or "You're all
 * caught up". Opens the Announcements page on Unread.
 *
 * Reads the page's own Unread feed query, with the same variables, so they share one cached
 * list, and reading a post there updates the tile (the read post drops out of "Latest").
 */
export function UnreadAnnouncementsWidget() {
  const headingId = useId();
  const { unreadAnnouncementCount: count } = useViewer();
  const feed = useAnnouncementFeed('UNREAD');
  const newest = feed.loading ? undefined : newestUnread([...feed.pinned, ...feed.latest]);

  let content;
  if (feed.error) {
    content = (
      <div className={styles['unread-announcements__error']}>
        <ErrorState title="Couldn't load announcements" onRetry={feed.retry} />
      </div>
    );
  } else if (feed.loading) {
    content = <StatTileSkeleton />;
  } else {
    content = (
      <StatTile to={UNREAD_PATH} icon={Megaphone} label="Unread announcements" value={count}>
        {count === 0 ? (
          "You're all caught up"
        ) : newest ? (
          <span className={styles['unread-announcements__latest']}>Latest: {newest.title}</span>
        ) : undefined}
      </StatTile>
    );
  }

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={feed.loading ? true : undefined}
      className={styles['unread-announcements']}
    >
      {/* Not "Announcements": that's the Announcements card's region below. */}
      <h2 id={headingId} className="visually-hidden">
        Unread announcements
      </h2>
      {content}
    </section>
  );
}
