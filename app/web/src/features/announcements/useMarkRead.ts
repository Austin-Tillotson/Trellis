import { useMutation } from '@apollo/client/react';
import { useEffect, useRef } from 'react';
import { ViewerQuery } from '../viewer/queries';
import { MarkAnnouncementReadMutation } from './queries';

type Readable = { id: string; isRead: boolean; isDraft: boolean };

/**
 * Marks an opened post read, once, if it's unread. The cache changes at once (optimistically):
 * the post's dot goes, and the viewer's unread count (the nav badge and "Unread · N") drops by
 * one. The post stays in any list it's in, including Unread, until that list is loaded again,
 * so the item being read doesn't vanish from beside it.
 *
 * @param post - The open post, or `undefined` while loading, for a preview, or when not found.
 */
export function useMarkRead(post: Readable | undefined): void {
  const [markRead] = useMutation(MarkAnnouncementReadMutation);
  // The posts asked for in this page's life, so a re-render (or Strict Mode) can't ask twice.
  const asked = useRef(new Set<string>());
  const id = post && !post.isRead && !post.isDraft ? post.id : undefined;

  useEffect(() => {
    if (!id || asked.current.has(id)) return;
    asked.current.add(id);
    // The type name lets the cache find the post; the generated types leave it out.
    const read = { __typename: 'Announcement' as const, id, isRead: true };
    markRead({
      variables: { id },
      optimisticResponse: { markAnnouncementRead: read },
      // Runs for the optimistic answer and again for the real one, each on its own layer (the
      // optimistic one is dropped when the answer comes), so the count drops once.
      update(cache) {
        cache.updateQuery({ query: ViewerQuery }, (data) =>
          data
            ? {
                ...data,
                unreadAnnouncementCount: Math.max(0, data.unreadAnnouncementCount - 1),
              }
            : data,
        );
      },
    }).catch(() => {
      // Apollo rolls the optimistic change back, so the post shows as unread again. It's asked
      // again next time it's opened.
      asked.current.delete(id);
    });
  }, [id, markRead]);
}
