import type { ApolloCache, Reference } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { IconButton } from '../../components/ui/IconButton';
import type { PostFieldsFragment } from '../../gql/graphql';
import { ViewerQuery } from '../viewer/queries';
import styles from './PostActions.module.css';
import { DELETED, PUBLISH_DRAFT } from './feedFocus';
import {
  AnnouncementFeedQuery,
  AnnouncementQuery,
  DeleteAnnouncementMutation,
  PinnedAnnouncementIdsQuery,
  SetAnnouncementPinnedMutation,
} from './queries';

/** Error codes whose message the API words for the reader. */
const READABLE_CODES = new Set(['CONFLICT', 'FORBIDDEN', 'NOT_FOUND']);

export const PIN_FAILED = "Couldn't change the pin. Check your connection and try again.";
export const DELETE_FAILED = "Couldn't delete the post. Check your connection and try again.";

/** The API's message for a reader-facing error code, or `fallback` for anything else. */
function messageFor(error: unknown, fallback: string): string {
  if (!CombinedGraphQLErrors.is(error)) return fallback;
  const readable = error.errors.find((e) => READABLE_CODES.has(String(e.extensions?.['code'])));
  return readable?.message ?? fallback;
}

/** Whether the API said the post doesn't exist (any more). */
function isNotFound(error: unknown): boolean {
  return (
    CombinedGraphQLErrors.is(error) &&
    error.errors.some((e) => e.extensions?.['code'] === 'NOT_FOUND')
  );
}

type PostActionsProps = {
  post: PostFieldsFragment;
  /** The feed's URL with its filter, where a deleted post leaves the reader. */
  feedHref: string;
  /** Says something in the page's live region, which outlives this post (after a delete). */
  announce: (message: string) => void;
};

/**
 * What the viewer may do to a post, from its `canPin`, `canEdit` and `canDelete`: Pin or Unpin
 * (published posts), Edit (the compose dialog, through `?compose=<id>`), Publish (drafts: the
 * same dialog, focused on its Publish button) and Delete (after a confirmation). Nothing shows
 * when the viewer can do none of them. A failure shows beside the buttons until the next action.
 */
export function PostActions({ post, feedHref, announce }: PostActionsProps) {
  const navigate = useNavigate();
  const client = useApolloClient();
  const [searchParams] = useSearchParams();
  const [problem, setProblem] = useState('');
  const [confirming, setConfirming] = useState(false);

  const [setPinned, { loading: pinning }] = useMutation(SetAnnouncementPinnedMutation, {
    // The post moves between the Pinned and Latest groups; the compose dialog's limit follows.
    refetchQueries: [AnnouncementFeedQuery, PinnedAnnouncementIdsQuery],
  });
  const [deletePost, { loading: deleting }] = useMutation(DeleteAnnouncementMutation, {
    refetchQueries: [AnnouncementFeedQuery, PinnedAnnouncementIdsQuery, ViewerQuery],
  });

  if (!post.canPin && !post.canEdit && !post.canDelete) return null;

  const togglePin = () => {
    // Stays enabled (and focused) while it saves; a second press meanwhile is ignored.
    if (pinning) return;
    setProblem('');
    const pinned = !post.isPinned;
    setPinned({ variables: { id: post.id, pinned } }).then(
      () => announce(pinned ? 'Pinned' : 'Unpinned'),
      (error: unknown) => setProblem(messageFor(error, PIN_FAILED)),
    );
  };

  const editParams = new URLSearchParams(searchParams);
  editParams.set('compose', post.id);

  /** Leaves the post for the feed, which focuses its first item, and forgets the post. */
  const leaveDeleted = () => {
    setConfirming(false);
    announce('Announcement deleted');
    // Rendered at once, so the post's view has gone before the cache forgets it (it would
    // otherwise show "doesn't exist" for a moment).
    void navigate(feedHref, { state: DELETED, flushSync: true });
    // Forget it. Its own query first reads null (as the API would now answer), so nothing that
    // still watches it asks the server again.
    const { cache } = client;
    cache.writeQuery({
      query: AnnouncementQuery,
      variables: { id: post.id },
      data: { announcement: null },
    });
    cache.evict({ id: cache.identify({ __typename: 'Announcement', id: post.id }) });
    cache.gc();
  };

  const confirmDelete = () => {
    deletePost({
      variables: { id: post.id },
      // Off the lists at once, so the feed (and the post shown beside it) never offers it again
      // while they refetch. The post itself stays until its view has gone (leaveDeleted).
      update: (cache) => removeFromLists(cache, post.id),
    }).then(leaveDeleted, (error: unknown) => {
      // Someone else deleted it first: the outcome the reader asked for.
      if (isNotFound(error)) {
        removeFromLists(client.cache, post.id);
        leaveDeleted();
        return;
      }
      setConfirming(false);
      setProblem(messageFor(error, DELETE_FAILED));
    });
  };

  return (
    <div className={styles['post-actions']}>
      <div className={styles['post-actions__buttons']}>
        {post.canPin && (
          <Button
            variant="ghost"
            size="sm"
            icon={post.isPinned ? PinOff : Pin}
            aria-busy={pinning || undefined}
            onClick={togglePin}
          >
            {post.isPinned ? 'Unpin' : 'Pin'}
          </Button>
        )}
        {post.canEdit && (
          <ButtonLink
            to={`?${editParams.toString()}`}
            variant="ghost"
            size="sm"
            icon={Pencil}
            onClick={() => setProblem('')}
          >
            Edit
          </ButtonLink>
        )}
        {post.isDraft && post.canEdit && (
          // The same dialog as Edit, with focus starting on its Publish button.
          <ButtonLink
            to={`?${editParams.toString()}`}
            state={PUBLISH_DRAFT}
            variant="ghost"
            size="sm"
            onClick={() => setProblem('')}
          >
            Publish
          </ButtonLink>
        )}
        {post.canDelete && (
          <IconButton
            variant="ghost"
            size="sm"
            icon={Trash2}
            label="Delete announcement"
            onClick={() => {
              setProblem('');
              setConfirming(true);
            }}
          />
        )}
      </div>
      <p role="alert" className={styles['post-actions__problem']}>
        {problem}
      </p>
      <ConfirmDialog
        open={confirming}
        title="Delete this announcement?"
        confirmLabel="Delete"
        tone="danger"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setConfirming(false)}
      >
        It will be removed for everyone. This can&apos;t be undone.
      </ConfirmDialog>
    </div>
  );
}

type CachedConnection = { edges?: readonly { node: Reference }[] };

/** Takes a post off every cached list: pinned, the feed's pages (any filter) and drafts. */
function removeFromLists(cache: ApolloCache, id: string) {
  cache.modify({
    id: 'ROOT_QUERY',
    fields: {
      pinnedAnnouncements: (refs, { readField }) =>
        (refs as readonly Reference[]).filter((ref) => readField('id', ref) !== id),
      myAnnouncementDrafts: (refs, { readField }) =>
        (refs as readonly Reference[]).filter((ref) => readField('id', ref) !== id),
      announcements: (value, { readField }) => {
        const connection = value as CachedConnection;
        return {
          ...connection,
          edges: connection.edges?.filter((edge) => readField('id', edge.node) !== id),
        };
      },
    },
  });
}
