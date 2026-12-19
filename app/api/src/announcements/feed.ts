// Reading announcements: the pinned list, the paged feed, the viewer's drafts, one post and the
// unread count. No GraphQL here; the resolvers validate input with `feedArgsSchema` and pass the
// result in. Drafts are only ever returned to their author.
import { and, count, desc, eq, isNotNull, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { announcementReads, announcements, type AnnouncementRow } from '../db/schema';
import {
  decodeFeedCursor,
  encodeFeedCursor,
  PUBLISHED_AT_TEXT_FORMAT,
  type FeedCursor,
} from './cursor';
import { canSee, type AnnouncementViewer } from './permissions';

export const DEFAULT_FEED_PAGE_SIZE = 20;
export const MAX_FEED_PAGE_SIZE = 50;

/**
 * Which published posts a list shows. `ALL`: every one. `UNREAD`: by someone else and not opened
 * by the viewer. `MINE`: by the viewer (empty for employees, who can't post).
 */
export type AnnouncementFilter = 'ALL' | 'UNREAD' | 'MINE';

/** Which page to fetch: up to `first` posts after the `after` cursor (or from the newest). */
export type FeedPage = {
  first: number;
  after: FeedCursor | null;
};

/** One page of the feed. */
export type AnnouncementPage = {
  edges: { cursor: string; node: AnnouncementRow }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

const filterSchema = z
  .enum(['ALL', 'UNREAD', 'MINE'])
  .nullish()
  .transform((value): AnnouncementFilter => value ?? 'ALL');

/** The `pinnedAnnouncements(filter)` arguments. */
export const pinnedArgsSchema = z.object({ filter: filterSchema });

/**
 * The `announcements(filter, first, after)` arguments, as sent by a client. Each problem is
 * reported against its argument (`first`, `after`).
 */
export const feedArgsSchema = z.object({
  filter: filterSchema,
  first: z
    .number()
    .int()
    .nullish()
    .transform((value) => value ?? DEFAULT_FEED_PAGE_SIZE)
    .refine((value) => value >= 1 && value <= MAX_FEED_PAGE_SIZE, {
      message: `"first" must be between 1 and ${MAX_FEED_PAGE_SIZE}.`,
    }),
  after: z
    .string()
    .nullish()
    .transform((value, ctx) => {
      if (value == null) return null;
      const cursor = decodeFeedCursor(value);
      if (!cursor) {
        ctx.addIssue({ code: 'custom', message: 'Invalid cursor' });
        return z.NEVER;
      }
      return cursor;
    }),
});

/** Published posts the viewer didn't write and has no read row for. */
export function unreadBy(viewerId: string): SQL {
  return and(
    isNotNull(announcements.publishedAt),
    ne(announcements.authorId, viewerId),
    sql`not exists (
      select 1 from ${announcementReads}
      where ${announcementReads.announcementId} = ${announcements.id}
        and ${announcementReads.employeeId} = ${viewerId}
    )`,
  )!;
}

/**
 * The WHERE clause for a filter, over published posts. Shared by the pinned list and the feed, so
 * they always agree on what a filter means.
 */
function filterWhere(viewerId: string, filter: AnnouncementFilter): SQL {
  switch (filter) {
    case 'ALL':
      return isNotNull(announcements.publishedAt);
    case 'UNREAD':
      return unreadBy(viewerId);
    case 'MINE':
      return and(isNotNull(announcements.publishedAt), eq(announcements.authorId, viewerId))!;
  }
}

/**
 * Pinned posts matching the filter, newest pin first. The API keeps it to three (2.4.5).
 *
 * @param db - The database.
 * @param viewerId - The signed-in employee.
 * @param filter - Which posts (see {@link AnnouncementFilter}).
 */
export function listPinned(
  db: Db,
  viewerId: string,
  filter: AnnouncementFilter,
): Promise<AnnouncementRow[]> {
  return db
    .select()
    .from(announcements)
    .where(and(filterWhere(viewerId, filter), isNotNull(announcements.pinnedAt)))
    .orderBy(desc(announcements.pinnedAt), desc(announcements.id));
}

/**
 * One page of published posts that aren't pinned, newest first.
 *
 * Fetches `first + 1` rows: the extra row only tells us there's another page. The next page
 * starts after the cursor with a row comparison on (published_at, id), which matches the sort
 * order exactly and uses `announcements_feed_idx`. The cursor holds each post's exact
 * `published_at`, written by the database as text, so microseconds survive however the post was
 * published. A post that is unpinned comes back into the feed at its `published_at`.
 *
 * @param db - The database.
 * @param viewerId - The signed-in employee.
 * @param filter - Which posts (see {@link AnnouncementFilter}).
 * @param page - How many posts, and the cursor to start after.
 */
export async function findFeedPage(
  db: Db,
  viewerId: string,
  filter: AnnouncementFilter,
  page: FeedPage,
): Promise<AnnouncementPage> {
  const conditions = [filterWhere(viewerId, filter), isNull(announcements.pinnedAt)];
  if (page.after) {
    conditions.push(
      sql`(${announcements.publishedAt}, ${announcements.id}) <
          (${page.after.publishedAt}::timestamptz, ${page.after.id}::uuid)`,
    );
  }

  const rows = await db
    .select({
      node: announcements,
      // Every row here is published (filterWhere), so this is never null.
      publishedAt: sql<string>`to_char(${announcements.publishedAt} at time zone 'UTC', ${PUBLISHED_AT_TEXT_FORMAT})`,
    })
    .from(announcements)
    .where(and(...conditions))
    .orderBy(desc(announcements.publishedAt), desc(announcements.id))
    .limit(page.first + 1);

  const edges = rows.slice(0, page.first).map(({ node, publishedAt }) => ({
    cursor: encodeFeedCursor({ publishedAt, id: node.id }),
    node,
  }));
  return {
    edges,
    pageInfo: { hasNextPage: rows.length > page.first, endCursor: edges.at(-1)?.cursor ?? null },
  };
}

/** The viewer's drafts, most recently saved first. Nobody else's, admins included. */
export function listDrafts(db: Db, viewerId: string): Promise<AnnouncementRow[]> {
  return db
    .select()
    .from(announcements)
    .where(and(eq(announcements.authorId, viewerId), isNull(announcements.publishedAt)))
    .orderBy(desc(announcements.updatedAt), desc(announcements.id));
}

/**
 * One post, or `null` if there's none with that ID or it's someone else's draft (so the answer
 * never reveals that a draft exists).
 *
 * @param id - Must be a UUID: the resolver checks, so Postgres never sees (and rejects) a bad one.
 */
export async function findAnnouncement(
  db: Db,
  viewer: AnnouncementViewer,
  id: string,
): Promise<AnnouncementRow | null> {
  const [row] = await db.select().from(announcements).where(eq(announcements.id, id));
  return row && canSee(viewer, row) ? row : null;
}

/** How many published posts by others the viewer hasn't opened: the nav badge and Unread tab. */
export async function countUnread(db: Db, viewerId: string): Promise<number> {
  const [row] = await db.select({ total: count() }).from(announcements).where(unreadBy(viewerId));
  return row?.total ?? 0;
}
