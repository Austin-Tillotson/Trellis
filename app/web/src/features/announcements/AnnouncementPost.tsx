import { useQuery } from '@apollo/client/react';
import { ArrowLeft, Megaphone } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router';
import { Avatar } from '../../components/ui/Avatar';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Icon } from '../../components/ui/Icon';
import { MarkdownView } from '../../components/ui/MarkdownView';
import { Pill } from '../../components/ui/Pill';
import { Skeleton } from '../../components/ui/Skeleton';
import { classNames } from '../../lib/classNames';
import styles from './AnnouncementPost.module.css';
import { type BackToFeedState, useOpenedFromFeed, useSaveKey } from './feedFocus';
import { PostActions } from './PostActions';
import { postDateLine } from './postFormat';
import { AnnouncementQuery } from './queries';
import { useMarkRead } from './useMarkRead';

type AnnouncementPostProps = {
  id: string;
  /**
   * Shown beside the feed because nothing is open yet, not opened by the reader: it isn't
   * marked read and has no back link.
   */
  preview?: boolean;
  /**
   * The feed's URL with its filter, for "← Announcements" (shown on narrow screens only) and
   * where deleting the post leaves the reader.
   */
  backHref: string;
  /** Says something in the page's live region, e.g. "Pinned" after a post action. */
  announce: (message: string) => void;
  /** The time the dates count back from. */
  now: Date;
  className?: string;
};

/**
 * One post: its tags and the viewer's actions on it, title, author and dates, then the body
 * rendered safely from Markdown.
 * Opening it (not a preview) marks it read. Moving from one post to another puts focus on the
 * new title, so screen reader and keyboard users land on what changed.
 */
export function AnnouncementPost({
  id,
  preview = false,
  backHref,
  announce,
  now,
  className,
}: AnnouncementPostProps) {
  const { data, loading, error, refetch } = useQuery(AnnouncementQuery, { variables: { id } });
  const post = data?.announcement;
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);

  useMarkRead(preview ? undefined : (post ?? undefined));

  // Focus the title, once loaded, when a post is opened in place of another (or of the preview),
  // opened from the feed on a narrow screen (where the post replaces the feed), or just saved in
  // the compose dialog, even if it's the post already open. Not on a direct load or reload,
  // where focus belongs at the top of the page.
  const openedFromFeed = useOpenedFromFeed();
  const saveKey = useSaveKey();
  const shown = post ? `${preview ? 'preview' : 'open'}:${post.id}` : undefined;
  const lastShown = useRef<string | undefined>(undefined);
  const lastSaveKey = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!shown) return;
    const justSaved = saveKey !== undefined && saveKey !== lastSaveKey.current;
    const moved =
      justSaved || (lastShown.current === undefined ? openedFromFeed : lastShown.current !== shown);
    lastShown.current = shown;
    lastSaveKey.current = saveKey;
    if (preview || !moved) return;
    // After this commit's other effects: a dialog closing in it (the compose dialog, after a
    // save) puts focus back where it was, and the title must win.
    const timer = setTimeout(() => titleRef.current?.focus());
    return () => clearTimeout(timer);
  }, [shown, preview, openedFromFeed, saveKey]);

  const back = !preview && (
    <Link
      to={backHref}
      state={{ returnTo: id } satisfies BackToFeedState}
      className={styles['announcement-post__back']}
    >
      <Icon icon={ArrowLeft} size={14} />
      Announcements
    </Link>
  );

  if (post) {
    return (
      <article
        aria-labelledby={titleId}
        className={classNames(styles['announcement-post'], className)}
      >
        {back}
        {(post.isPinned || post.isDraft || post.canPin || post.canEdit || post.canDelete) && (
          <div className={styles['announcement-post__top']}>
            {post.isPinned && <Pill tone="warning">Pinned</Pill>}
            {post.isDraft && <Pill>Draft</Pill>}
            <PostActions key={post.id} post={post} feedHref={backHref} announce={announce} />
          </div>
        )}
        <h2
          id={titleId}
          ref={titleRef}
          tabIndex={-1}
          className={styles['announcement-post__title']}
        >
          {post.title}
        </h2>
        <div className={styles['announcement-post__author']}>
          <Avatar initials={post.author.initials} color={post.author.avatarColor} />
          <div>
            <Link
              to={`/employees/${encodeURIComponent(post.author.id)}`}
              className={styles['announcement-post__author-name']}
            >
              {post.author.displayName}
            </Link>
            <span className={styles['announcement-post__author-meta']}>
              {post.author.jobTitle} · {postDateLine(post, now)}
            </span>
          </div>
        </div>
        <MarkdownView markdown={post.body} className={styles['announcement-post__body']} />
      </article>
    );
  }

  return (
    <div className={classNames(styles['announcement-post'], className)}>
      {back}
      {loading ? (
        <PostSkeleton />
      ) : error ? (
        <ErrorState
          title="Couldn't load this post"
          onRetry={() => void refetch().catch(() => undefined)}
        />
      ) : (
        <EmptyState
          icon={Megaphone}
          title="This post doesn't exist or was deleted"
          action={
            <ButtonLink to={backHref} size="sm">
              Back to Announcements
            </ButtonLink>
          }
        />
      )}
    </div>
  );
}

/** The post's shape while it loads. */
function PostSkeleton() {
  return (
    <div className={styles['announcement-post__skeleton']}>
      <span className="visually-hidden">Loading the post</span>
      <Skeleton width="70%" height={28} />
      <div className={styles['announcement-post__author']}>
        <Skeleton shape="circle" width={32} />
        <Skeleton width={180} />
      </div>
      <Skeleton />
      <Skeleton />
      <Skeleton width="60%" />
    </div>
  );
}
