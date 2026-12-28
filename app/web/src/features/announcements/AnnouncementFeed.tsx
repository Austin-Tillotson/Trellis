import { useMutation } from '@apollo/client/react';
import { CheckCheck, Megaphone, Plus } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { SegmentedControl, type SegmentedOption } from '../../components/ui/SegmentedControl';
import { Skeleton } from '../../components/ui/Skeleton';
import type { AnnouncementFilter, FeedItemFieldsFragment } from '../../gql/graphql';
import { classNames } from '../../lib/classNames';
import { useLoadMoreFocus } from '../../lib/useLoadMoreFocus';
import { ViewerQuery } from '../viewer/queries';
import styles from './AnnouncementFeed.module.css';
import { useDeleteKey, useReturnedFrom } from './feedFocus';
import { FeedItem } from './FeedItem';
import {
  AnnouncementFeedQuery,
  AnnouncementQuery,
  MarkAllAnnouncementsReadMutation,
} from './queries';
import type { FeedState } from './useAnnouncementFeed';

type AnnouncementFeedProps = {
  feed: FeedState;
  filter: AnnouncementFilter;
  onFilterChange: (filter: AnnouncementFilter) => void;
  /** Posts by others the viewer hasn't opened: "Unread · N" and whether Mark all shows. */
  unreadCount: number;
  /** Managers and admins: they get Mine, and New post in the empty states. */
  canPost: boolean;
  /** The open post (from the URL), highlighted. Not the wide-screen preview. */
  currentId: string | undefined;
  /** A post's URL, keeping the filter. */
  hrefFor: (id: string) => string;
  /** The New post link's URL (`?compose=new`). */
  composeHref: string;
  /** The time "4h" counts back from. */
  now: Date;
  className?: string;
};

/**
 * The list of posts: the filter (All, Unread · N, and Mine for posters), Mark all as read, then
 * the Drafts (Mine only), Pinned and Latest groups, with Load more under Latest. Empty groups
 * aren't shown.
 */
export function AnnouncementFeed({
  feed,
  filter,
  onFilterChange,
  unreadCount,
  canPost,
  currentId,
  hrefFor,
  composeHref,
  now,
  className,
}: AnnouncementFeedProps) {
  const options: SegmentedOption<AnnouncementFilter>[] = [
    { value: 'ALL', label: 'All' },
    { value: 'UNREAD', label: unreadCount > 0 ? `Unread · ${unreadCount}` : 'Unread' },
  ];
  if (canPost) options.push({ value: 'MINE', label: 'Mine' });

  const baseId = useId();
  const sectionRef = useRef<HTMLElement>(null);

  // Back from a post ("← Announcements" on a narrow screen): once the feed has loaded, focus the
  // item of the post just left, or the chosen filter if it isn't listed (any more).
  const returnedFrom = useReturnedFrom();
  const refocused = useRef(false);
  useEffect(() => {
    if (!returnedFrom || feed.loading || refocused.current) return;
    refocused.current = true;
    const section = sectionRef.current;
    const item = Array.from(
      section?.querySelectorAll<HTMLAnchorElement>('a[data-post-id]') ?? [],
    ).find((link) => link.dataset['postId'] === returnedFrom);
    (item ?? section?.querySelector<HTMLElement>('input[type="radio"]:checked'))?.focus();
  }, [returnedFrom, feed.loading]);

  // After a post is deleted, once the feed has loaded: focus its first item, or what the empty
  // feed says. After the commit's other effects, so it wins over the closing confirmation
  // putting focus back on Delete.
  const deleteKey = useDeleteKey();
  const handledDelete = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!deleteKey || feed.loading || handledDelete.current === deleteKey) return;
    const timer = setTimeout(() => {
      handledDelete.current = deleteKey;
      const section = sectionRef.current;
      (
        section?.querySelector<HTMLElement>('a[data-post-id]') ??
        section?.querySelector<HTMLElement>('[data-feed-empty]')
      )?.focus();
    });
    return () => clearTimeout(timer);
  }, [deleteKey, feed.loading]);
  // After the last page of Latest loads, Load more goes away: focus the first new post.
  const latestRef = useRef<HTMLUListElement>(null);
  const findLatest = useCallback(
    (index: number) =>
      latestRef.current?.children[index]?.querySelector<HTMLElement>('a[data-post-id]'),
    [],
  );
  const beforeLoadMore = useLoadMoreFocus(feed.latest.length, findLatest);

  const [announcement, setAnnouncement] = useState('');
  const [markFailed, setMarkFailed] = useState(false);
  const [markAll, { loading: marking }] = useMutation(MarkAllAnnouncementsReadMutation, {
    // Everything on screen that shows read state: the badge and count, the feed, the open post.
    refetchQueries: [ViewerQuery, AnnouncementFeedQuery, AnnouncementQuery],
    awaitRefetchQueries: true,
  });
  const markAllRead = () => {
    setMarkFailed(false);
    setAnnouncement('');
    markAll().then(
      () => setAnnouncement('All announcements marked as read.'),
      // Shown beside the button (an alert), so it's seen as well as heard.
      () => setMarkFailed(true),
    );
  };

  // Each group is a list named by its label, an h2 under the page's h1; the items' titles are h3s.
  const group = (
    label: string,
    posts: FeedItemFieldsFragment[],
    after?: ReactNode,
    listRef?: Ref<HTMLUListElement>,
  ) =>
    posts.length > 0 && (
      <div>
        <h2 id={`${baseId}-${label}`} className={styles['announcement-feed__group-label']}>
          {label}
        </h2>
        <ul
          ref={listRef}
          aria-labelledby={`${baseId}-${label}`}
          className={styles['announcement-feed__list']}
        >
          {posts.map((post) => (
            <FeedItem
              key={post.id}
              post={post}
              to={hrefFor(post.id)}
              current={post.id === currentId}
              now={now}
            />
          ))}
        </ul>
        {after}
      </div>
    );

  const empty =
    !feed.loading &&
    !feed.error &&
    [feed.drafts, feed.pinned, feed.latest].every((posts) => posts.length === 0);

  return (
    <section
      ref={sectionRef}
      aria-label="Posts"
      className={classNames(styles['announcement-feed'], className)}
    >
      <div className={styles['announcement-feed__tools']}>
        <SegmentedControl
          label="Show"
          options={options}
          value={filter}
          onChange={onFilterChange}
          className={styles['announcement-feed__filter']}
        />
        {unreadCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            icon={CheckCheck}
            loading={marking}
            onClick={markAllRead}
          >
            Mark all as read
          </Button>
        )}
        {markFailed && (
          <p
            role="alert"
            className={classNames(
              styles['announcement-feed__problem'],
              styles['announcement-feed__problem--tools'],
            )}
          >
            Couldn&apos;t mark them as read. Try again.
          </p>
        )}
      </div>

      {feed.loading ? (
        <FeedSkeleton />
      ) : feed.error ? (
        <div className={styles['announcement-feed__state']}>
          <ErrorState title="Couldn't load announcements" onRetry={feed.retry} />
        </div>
      ) : empty ? (
        // Focusable only from code: where focus lands after the last post is deleted.
        <div data-feed-empty tabIndex={-1} className={styles['announcement-feed__state']}>
          <FeedEmpty filter={filter} canPost={canPost} composeHref={composeHref} />
        </div>
      ) : (
        <>
          {group('Drafts', feed.drafts)}
          {group('Pinned', feed.pinned)}
          {group(
            'Latest',
            feed.latest,
            (feed.hasMore || feed.loadMoreFailed) && (
              <div className={styles['announcement-feed__more']}>
                {feed.loadMoreFailed && (
                  <p role="alert" className={styles['announcement-feed__problem']}>
                    Couldn&apos;t load more announcements.
                  </p>
                )}
                <Button
                  size="sm"
                  loading={feed.loadingMore}
                  onClick={() => {
                    beforeLoadMore();
                    feed.loadMore();
                  }}
                >
                  {feed.loadMoreFailed ? 'Try again' : 'Load more'}
                </Button>
              </div>
            ),
            latestRef,
          )}
        </>
      )}
      <p role="status" className="visually-hidden">
        {announcement}
      </p>
    </section>
  );
}

/** What an empty feed says, by filter, with New post for those who can post. */
function FeedEmpty({
  filter,
  canPost,
  composeHref,
}: {
  filter: AnnouncementFilter;
  canPost: boolean;
  composeHref: string;
}) {
  const newPost = canPost && (
    <ButtonLink to={composeHref} variant="primary" size="sm" icon={Plus}>
      New post
    </ButtonLink>
  );
  if (filter === 'UNREAD') {
    return <EmptyState icon={CheckCheck} title="You're all caught up" />;
  }
  if (filter === 'MINE') {
    return <EmptyState icon={Megaphone} title="You haven't posted yet" action={newPost} />;
  }
  return <EmptyState icon={Megaphone} title="No announcements yet" action={newPost} />;
}

/** Placeholder items while the feed loads. */
function FeedSkeleton() {
  return (
    <ul className={styles['announcement-feed__list']} aria-busy="true">
      <li className="visually-hidden">Loading announcements</li>
      {[0, 1, 2, 3].map((index) => (
        <li key={index} className={styles['announcement-feed__skeleton']} aria-hidden="true">
          <Skeleton width="75%" />
          <Skeleton />
          <Skeleton width={140} />
        </li>
      ))}
    </ul>
  );
}
