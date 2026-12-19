import { MousePointerClick, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { classNames } from '../../lib/classNames';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { isVisibleTo, POSTER_ROLES } from '../viewer/roles';
import { useViewer } from '../viewer/useViewer';
import { AnnouncementFeed } from './AnnouncementFeed';
import { AnnouncementPost } from './AnnouncementPost';
import { ComposeDialog, type ComposeOutcome } from './ComposeDialog';
import { SAVED, useOpenedToPublish } from './feedFocus';
import styles from './AnnouncementsPage.module.css';
import { useAnnouncementFeed } from './useAnnouncementFeed';
import { useComposeTarget } from './useComposeTarget';
import { useFeedParams } from './useFeedParams';

/** Below this the page is one column: the feed, or the open post on its own. Matches the CSS. */
export const NARROW_ANNOUNCEMENTS = '(max-width: 1099px)';

/**
 * The Announcements page: the header (with New post for managers and admins), the feed, and the
 * open post (`/announcements/:announcementId`).
 *
 * Wide screens show both, side by side. With no post open, the feed's first post (first pinned,
 * else first latest; never a draft) is shown as a preview: the URL stays the same and it isn't
 * marked read. When there's nothing to preview, the post column stays with "Select a post to read
 * it", so the layout doesn't shift between filters.
 *
 * Narrow screens show the feed at `/announcements`, and only the post at
 * `/announcements/:announcementId`, with a link back that keeps the filter.
 *
 * New post sets `?compose=new`, which opens the compose dialog for managers and admins (anyone
 * else's is ignored); `?compose=<id>` opens it on a post they may edit (see useComposeTarget).
 * Closing it removes the parameter. After a save the page goes to the post
 * (a draft under Mine) and announces what happened.
 */
export function AnnouncementsPage() {
  const { announcementId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [announcement, setAnnouncement] = useState('');
  const { viewer, unreadAnnouncementCount } = useViewer();
  const canPost = isVisibleTo(POSTER_ROLES, viewer?.role);
  const { filter, setFilter, hrefFor } = useFeedParams(canPost);
  const narrow = useMediaQuery(NARROW_ANNOUNCEMENTS);
  const feed = useAnnouncementFeed(filter);
  // Read once per page view, so "4h" doesn't change under the reader while they look.
  const [now] = useState(() => new Date());

  const composeParams = new URLSearchParams(searchParams);
  composeParams.set('compose', 'new');
  const composeHref = `?${composeParams.toString()}`;

  const composeTarget = useComposeTarget(searchParams.get('compose'), canPost);
  const focusPublish = useOpenedToPublish();
  const closeCompose = () =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('compose');
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  const onSaved = (id: string, outcome: ComposeOutcome) => {
    setAnnouncement(SAVED_MESSAGES[outcome]);
    // A draft is only listed under Mine; an edit keeps the reader's filter; a new post is shown
    // under All. The title takes focus once it's shown (see AnnouncementPost).
    const path = `/announcements/${encodeURIComponent(id)}`;
    const href =
      outcome === 'draftSaved'
        ? `${path}?filter=mine`
        : outcome === 'changesSaved'
          ? hrefFor(id)
          : path;
    void navigate(href, { state: SAVED });
  };

  const previewId = narrow || announcementId ? undefined : feed.firstPostId;
  const postId = announcementId ?? previewId;
  const showFeed = !narrow || !announcementId;
  // Wide screens always have the post column; narrow ones only for an open post.
  const showPostColumn = !narrow || Boolean(announcementId);

  return (
    <div className={styles['announcements-page']}>
      <PageHeader
        title="Announcements"
        description="News and updates from across the company"
        actions={
          canPost && (
            <ButtonLink to={composeHref} variant="primary" icon={Plus}>
              New post
            </ButtonLink>
          )
        }
      />
      <div
        className={classNames(
          styles['announcements-page__split'],
          showFeed && showPostColumn && styles['announcements-page__split--two'],
        )}
      >
        {showFeed && (
          <AnnouncementFeed
            feed={feed}
            filter={filter}
            onFilterChange={setFilter}
            unreadCount={unreadAnnouncementCount}
            canPost={canPost}
            currentId={announcementId}
            hrefFor={hrefFor}
            composeHref={composeHref}
            now={now}
          />
        )}
        {postId ? (
          <AnnouncementPost
            id={postId}
            preview={!announcementId}
            backHref={hrefFor()}
            announce={setAnnouncement}
            now={now}
          />
        ) : (
          showPostColumn && (
            // Nothing to preview: the feed is empty for this filter, or Mine has only drafts.
            // Empty while the feed loads, so it doesn't flash before the preview appears.
            <div className={styles['announcements-page__no-post']}>
              {!feed.loading && (
                <EmptyState icon={MousePointerClick} title="Select a post to read it" />
              )}
            </div>
          )
        )}
      </div>
      <ComposeDialog
        open={composeTarget.kind !== 'none'}
        post={composeTarget.kind === 'edit' ? composeTarget.post : undefined}
        focusPublish={focusPublish}
        onClose={closeCompose}
        onSaved={(post, outcome) => onSaved(post.id, outcome)}
      />
      <p role="status" className="visually-hidden">
        {announcement}
      </p>
    </div>
  );
}

/** What the live region says after each kind of save. */
const SAVED_MESSAGES: Readonly<Record<ComposeOutcome, string>> = {
  published: 'Published',
  draftSaved: 'Draft saved',
  changesSaved: 'Changes saved',
};
