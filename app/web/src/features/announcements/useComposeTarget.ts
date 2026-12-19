import { skipToken, useQuery } from '@apollo/client/react';
import type { PostFieldsFragment } from '../../gql/graphql';
import { AnnouncementQuery } from './queries';

export type ComposeTarget =
  { kind: 'none' } | { kind: 'new' } | { kind: 'edit'; post: PostFieldsFragment };

/**
 * What `?compose=` asks the dialog to open, for someone who may post: `new` writes a new post;
 * a post's ID edits it once it has loaded, if the viewer may edit it. Anything else (no
 * parameter, a missing post, someone else's draft, `canEdit` false, a failed load, or still
 * loading) opens nothing: the parameter is ignored, as it is for an employee.
 *
 * @param compose - The URL's `compose` parameter.
 * @param canPost - Whether the viewer is a manager or an admin.
 */
export function useComposeTarget(compose: string | null, canPost: boolean): ComposeTarget {
  const editId = canPost && compose && compose !== 'new' ? compose : undefined;
  const { data } = useQuery(AnnouncementQuery, editId ? { variables: { id: editId } } : skipToken);
  if (!canPost || !compose) return { kind: 'none' };
  if (compose === 'new') return { kind: 'new' };
  const post = data?.announcement;
  return post && post.id === editId && post.canEdit ? { kind: 'edit', post } : { kind: 'none' };
}
