import { sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';
import { employees } from './employees';

/**
 * The longest title, in characters. The check below and the API's post input rules use it; the web
 * form keeps a mirrored copy (as `profileRules.ts` does for the profile limits).
 */
export const MAX_ANNOUNCEMENT_TITLE_LENGTH = 120;

/**
 * The longest body (Markdown), in characters. The check below and the API's post input rules use
 * it; the web form keeps a mirrored copy (as `profileRules.ts` does for the profile limits).
 */
export const MAX_ANNOUNCEMENT_BODY_LENGTH = 10_000;

/**
 * The most posts pinned at once. The API checks it under an advisory lock (there's no constraint
 * for it), and the seed checks its own posts against it.
 */
export const MAX_PINNED_ANNOUNCEMENTS = 3;

/**
 * A company-wide post, written in Markdown by a manager or an admin.
 *
 * - **Draft or published:** a draft has no `published_at` and is only ever shown to its author.
 * - **Edited:** `edited_at` is the last change to the title or body after publishing.
 * - **Pinned:** `pinned_at` is when it was pinned; pinned posts show first, newest pin first. The
 *   limit of three pinned posts ({@link MAX_PINNED_ANNOUNCEMENTS}) is the API's, checked under an
 *   advisory lock, not the database's.
 *
 * Drafts can't be pinned or edited, and the author has no cascade: a post outlives an author who
 * is deactivated (employees are deactivated, not deleted).
 */
export const announcements = pgTable(
  'announcements',
  {
    id: id(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => employees.id),
    title: text('title').notNull(),
    body: text('body').notNull(), // Markdown
    publishedAt: timestamp('published_at', { withTimezone: true }), // null = draft
    editedAt: timestamp('edited_at', { withTimezone: true }),
    pinnedAt: timestamp('pinned_at', { withTimezone: true }), // null = not pinned
    ...timestamps,
  },
  (table) => [
    // Indexes below say NULLS FIRST, Postgres's default for DESC, so they match queries that sort
    // with Drizzle's desc() (drizzle-kit would otherwise write DESC NULLS LAST, which they don't).
    // The feed: published posts, newest first, with the ID breaking ties (the cursor's order).
    index('announcements_feed_idx')
      .on(table.publishedAt.desc().nullsFirst(), table.id.desc().nullsFirst())
      .where(sql`${table.publishedAt} IS NOT NULL`),
    // The pinned list, newest pin first.
    index('announcements_pinned_idx')
      .on(table.pinnedAt.desc().nullsFirst())
      .where(sql`${table.pinnedAt} IS NOT NULL`),
    // An author's drafts, most recently saved first.
    index('announcements_drafts_idx')
      .on(table.authorId, table.updatedAt.desc().nullsFirst())
      .where(sql`${table.publishedAt} IS NULL`),
    check(
      'announcements_title_length_check',
      sql`char_length(${table.title}) BETWEEN 1 AND ${sql.raw(String(MAX_ANNOUNCEMENT_TITLE_LENGTH))}`,
    ),
    check(
      'announcements_body_length_check',
      sql`char_length(${table.body}) BETWEEN 1 AND ${sql.raw(String(MAX_ANNOUNCEMENT_BODY_LENGTH))}`,
    ),
    // Drafts can't be pinned...
    check(
      'announcements_pinned_published_check',
      sql`${table.pinnedAt} IS NULL OR ${table.publishedAt} IS NOT NULL`,
    ),
    // ...and a draft's changes aren't edits: only a published post can be "edited".
    check(
      'announcements_edited_published_check',
      sql`${table.editedAt} IS NULL OR ${table.publishedAt} IS NOT NULL`,
    ),
  ],
);

/**
 * Who has opened which post: one row per person per post. A post with no row for the viewer is
 * unread, except the viewer's own posts, which always count as read (and need no row). Rows go
 * when the post or the person is deleted.
 */
export const announcementReads = pgTable(
  'announcement_reads',
  {
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.announcementId, table.employeeId] }),
    // "Which of these posts has the viewer read", and the unread count.
    index('announcement_reads_employee_idx').on(table.employeeId),
  ],
);

export type AnnouncementRow = typeof announcements.$inferSelect;
export type AnnouncementReadRow = typeof announcementReads.$inferSelect;
