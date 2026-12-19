// Read tracking: marking posts read for the signed-in employee. A read is a row in
// announcement_reads; an author's own posts are always read and need no row (see 2.4.1), so none
// is written for them. Both marks are safe to repeat: `ON CONFLICT DO NOTHING`.
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { announcementReads, announcements, type AnnouncementRow } from '../db/schema';
import { notFound } from '../graphql/errors';
import { unreadBy } from './feed';
import { NOT_FOUND } from './posts';

/**
 * Marks a published post read for the viewer. Marking it again, or marking your own post, changes
 * nothing.
 *
 * @param viewerId - The signed-in employee.
 * @param id - A post's ID (a UUID: the resolver checks).
 * @returns The post.
 * @throws `NOT_FOUND` for a missing post or any draft, the viewer's own included.
 */
export async function markAnnouncementRead(
  db: Db,
  viewerId: string,
  id: string,
): Promise<AnnouncementRow> {
  return db.transaction(async (tx) => {
    // FOR SHARE: the post can't be deleted or unpublished before the read row is written.
    const [post] = await tx
      .select()
      .from(announcements)
      .where(and(eq(announcements.id, id), isNotNull(announcements.publishedAt)))
      .for('share');
    if (!post) throw notFound(NOT_FOUND);
    if (post.authorId !== viewerId) {
      await tx
        .insert(announcementReads)
        .values({ announcementId: id, employeeId: viewerId })
        .onConflictDoNothing();
    }
    return post;
  });
}

/**
 * Marks every published post by someone else that the viewer hasn't read: exactly what
 * `countUnread` counts, so the result is the unread count the viewer saw. The viewer's own posts
 * are left out; they're always read and need no row. One `INSERT ... SELECT`, safe to run
 * while posts are deleted.
 *
 * @param viewerId - The signed-in employee.
 * @returns How many posts were newly marked: 0 when there was nothing to mark.
 */
export async function markAllAnnouncementsRead(db: Db, viewerId: string): Promise<number> {
  // FOR SHARE, as in markAnnouncementRead: a post deleted while this runs would otherwise still be
  // in the SELECT's snapshot and fail the foreign key (a 500). Locking makes the SELECT wait for
  // the delete; in read committed the deleted row is then skipped, and simply isn't counted.
  const result = await db.execute(sql`
    insert into ${announcementReads} (announcement_id, employee_id)
    select ${announcements.id}, ${viewerId}::uuid from ${announcements} where ${unreadBy(viewerId)}
    for share of ${announcements}
    on conflict do nothing`);
  return result.rowCount ?? 0;
}
