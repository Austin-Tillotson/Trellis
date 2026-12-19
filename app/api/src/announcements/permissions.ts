// Who may do what with announcements. Pure functions of the viewer and the post, so the rules are
// stated once and tested without a database. The resolvers expose them as canEdit, canPin and
// canDelete, and the mutations (2.4.4, 2.4.5) check the same functions.
import type { AnnouncementRow, EmployeeRow } from '../db/schema';

/** The parts of the signed-in employee the rules look at. */
export type AnnouncementViewer = Pick<EmployeeRow, 'id' | 'role'>;

/** The parts of a post the rules look at. */
export type AnnouncementTarget = Pick<AnnouncementRow, 'authorId' | 'publishedAt'>;

const isAuthor = (viewer: AnnouncementViewer, post: AnnouncementTarget) =>
  post.authorId === viewer.id;

const isPublished = (post: AnnouncementTarget) => post.publishedAt !== null;

/** Managers and admins post; employees only read. */
export function canCreate(viewer: AnnouncementViewer): boolean {
  return viewer.role === 'MANAGER' || viewer.role === 'ADMIN';
}

/**
 * Whether the viewer may see the post at all. Published posts are company-wide; a draft is only
 * ever shown to its author, admins included.
 */
export function canSee(viewer: AnnouncementViewer, post: AnnouncementTarget): boolean {
  return isPublished(post) || isAuthor(viewer, post);
}

/** The author, for any of their posts; an admin, for anyone's published post. */
export function canEdit(viewer: AnnouncementViewer, post: AnnouncementTarget): boolean {
  return isAuthor(viewer, post) || (viewer.role === 'ADMIN' && isPublished(post));
}

/** The same people as editing, and only once it's published: drafts can't be pinned. */
export function canPin(viewer: AnnouncementViewer, post: AnnouncementTarget): boolean {
  return isPublished(post) && canEdit(viewer, post);
}

/** The same people as editing. */
export function canDelete(viewer: AnnouncementViewer, post: AnnouncementTarget): boolean {
  return canEdit(viewer, post);
}
