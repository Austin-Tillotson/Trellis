// The feed functions against Postgres, with the seed loaded by the test setup. Seeded posts are
// placed relative to the day the tests run, but their order and who has read what are fixed, so
// expectations name posts by their seed key. Tests that change data roll it back.
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { getDb, type Db } from '../db/client';
import { announcements } from '../db/schema';
import { seedId } from '../db/seed/build';
import { seedAnnouncements } from '../db/seed/data/announcements';
import {
  countUnread,
  findAnnouncement,
  findFeedPage,
  listDrafts,
  listPinned,
  type AnnouncementFilter,
} from './feed';
import { decodeFeedCursor } from './cursor';
import type { AnnouncementViewer } from './permissions';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

/** Runs `body` against a transaction that is always rolled back. */
async function withRollback(body: (db: Db) => Promise<void>): Promise<void> {
  await expect(
    getDb().transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

const id = (key: string) => seedId('employee', key);
const viewer = (key: string, role: AnnouncementViewer['role']): AnnouncementViewer => ({
  id: id(key),
  role,
});
const sam = viewer('sam', 'EMPLOYEE');
const jordan = viewer('jordan', 'MANAGER');
const priya = viewer('priya', 'ADMIN');

/** Seed keys by post ID, so results read as names. */
const keyOf = new Map(
  seedAnnouncements.map((post) => [seedId('announcement', post.key), post.key]),
);
const keys = (rows: readonly { id: string }[]) => rows.map((row) => keyOf.get(row.id) ?? row.id);

/** Every post of a filter's feed, fetched `first` at a time. */
async function wholeFeed(db: Db, viewerId: string, filter: AnnouncementFilter, first: number) {
  const pages: string[][] = [];
  let after = null;
  for (;;) {
    const page = await findFeedPage(db, viewerId, filter, { first, after });
    pages.push(keys(page.edges.map((edge) => edge.node)));
    if (!page.pageInfo.hasNextPage) return pages;
    expect(page.pageInfo.endCursor).toBe(page.edges.at(-1)?.cursor);
    after = decodeFeedCursor(page.pageInfo.endCursor!);
  }
}

/** The unpinned published seed posts, newest first: what the ALL feed should list. */
const LATEST = [
  'q1-planning',
  'expense-tool',
  'welcome-design-hires',
  'gateway-migration',
  'all-hands-recap',
  'roadmap-update',
  'sales-kickoff',
  'on-call-rotation',
  'design-critique',
  'security-training',
  // By Rachel, a former employee: older than the rest.
  'west-region-wins',
];

describe.runIf(config.DATABASE_URL)('announcement feed (integration)', () => {
  it('lists the pinned posts, newest pin first', async () => {
    expect(keys(await listPinned(getDb(), sam.id, 'ALL'))).toEqual([
      'holiday-schedule',
      'benefits-enrollment',
    ]);
  });

  it('pages through every unpinned published post once, newest first', async () => {
    const pages = await wholeFeed(getDb(), sam.id, 'ALL', 5);
    expect(pages).toEqual([LATEST.slice(0, 5), LATEST.slice(5, 10), LATEST.slice(10)]);
    expect((await wholeFeed(getDb(), sam.id, 'ALL', 3)).flat()).toEqual(LATEST);
    expect(await wholeFeed(getDb(), sam.id, 'ALL', 50)).toEqual([LATEST]);
  });

  it("filters to the viewer's unread posts, pinned and latest", async () => {
    expect(keys(await listPinned(getDb(), sam.id, 'UNREAD'))).toEqual(['holiday-schedule']);
    expect(await wholeFeed(getDb(), sam.id, 'UNREAD', 20)).toEqual([
      ['q1-planning', 'expense-tool'],
    ]);
    expect(await wholeFeed(getDb(), jordan.id, 'UNREAD', 20)).toEqual([
      ['q1-planning', 'welcome-design-hires'],
    ]);
  });

  it("filters to the viewer's own published posts, and gives employees nothing", async () => {
    expect(await wholeFeed(getDb(), jordan.id, 'MINE', 20)).toEqual([['gateway-migration']]);
    expect(keys(await listPinned(getDb(), priya.id, 'MINE'))).toEqual([
      'holiday-schedule',
      'benefits-enrollment',
    ]);
    expect(await wholeFeed(getDb(), priya.id, 'MINE', 20)).toEqual([[]]);
    expect(await listPinned(getDb(), sam.id, 'MINE')).toEqual([]);
    expect(await wholeFeed(getDb(), sam.id, 'MINE', 20)).toEqual([[]]);
  });

  it('counts unread posts by others: Sam 3, Jordan 2, Priya 1', async () => {
    expect(await countUnread(getDb(), sam.id)).toBe(3);
    expect(await countUnread(getDb(), jordan.id)).toBe(2);
    expect(await countUnread(getDb(), priya.id)).toBe(1);
  });

  it('shows drafts only to their author', async () => {
    expect(keys(await listDrafts(getDb(), jordan.id))).toEqual(['offsite-draft']);
    expect(await listDrafts(getDb(), priya.id)).toEqual([]);
    const draftId = seedId('announcement', 'offsite-draft');
    expect((await findAnnouncement(getDb(), jordan, draftId))?.id).toBe(draftId);
    expect(await findAnnouncement(getDb(), sam, draftId)).toBeNull();
    expect(await findAnnouncement(getDb(), priya, draftId)).toBeNull();
  });

  it('never lists drafts in the feed or the pinned list, not even for the author', async () => {
    const all = [
      ...(await listPinned(getDb(), jordan.id, 'MINE')),
      ...(await findFeedPage(getDb(), jordan.id, 'MINE', { first: 50, after: null })).edges.map(
        (edge) => edge.node,
      ),
    ];
    expect(keys(all)).not.toContain('offsite-draft');
  });

  it('finds a published post for anyone, and nothing for an unknown ID', async () => {
    const holiday = seedId('announcement', 'holiday-schedule');
    expect((await findAnnouncement(getDb(), sam, holiday))?.title).toBe(
      'Holiday schedule & office closures',
    );
    expect(await findAnnouncement(getDb(), sam, seedId('announcement', 'nothing'))).toBeNull();
  });

  it('puts an unpinned post back in the feed by its publish time', () =>
    withRollback(async (db) => {
      await db.execute(
        sql`update ${announcements} set pinned_at = null
            where id = ${seedId('announcement', 'holiday-schedule')}`,
      );
      expect(keys(await listPinned(db, sam.id, 'ALL'))).toEqual(['benefits-enrollment']);
      // Published 5 days ago: after the 3-day-old gateway post, before the 8-day-old recap.
      expect((await wholeFeed(db, sam.id, 'ALL', 50)).flat()).toEqual([
        ...LATEST.slice(0, 4),
        'holiday-schedule',
        ...LATEST.slice(4),
      ]);
    }));

  it('breaks ties on the publish time by ID, across pages', () =>
    withRollback(async (db) => {
      // Two posts published at the same instant as the newest one.
      const [newest] = await db
        .select()
        .from(announcements)
        .where(sql`${announcements.id} = ${seedId('announcement', 'q1-planning')}`);
      const twins = ['tie-a', 'tie-b'].map((key) => ({
        id: seedId('announcement', key),
        authorId: id('marcus'),
        title: key,
        body: key,
        publishedAt: newest!.publishedAt,
      }));
      await db.insert(announcements).values(twins);
      // Same time, so the order is by ID, descending; one per page, so the cursor must hold it.
      const ordered = [newest!.id, ...twins.map((t) => t.id)].sort().reverse();
      const pages = await wholeFeed(db, sam.id, 'ALL', 1);
      expect(pages.slice(0, 3).flat()).toEqual(
        ordered.map((postId) => keyOf.get(postId) ?? postId),
      );
      expect(pages.flat()).toHaveLength(LATEST.length + 2);
    }));

  it("pages exactly through posts published with the database's clock, within a millisecond", () =>
    withRollback(async (db) => {
      // Four posts a few microseconds apart inside one millisecond of now(), as a bulk insert
      // using the database's clock could give. A millisecond cursor would skip all but one.
      const micro = ['micro-1', 'micro-2', 'micro-3', 'micro-4'];
      for (const [i, key] of micro.entries()) {
        await db.execute(sql`
          insert into ${announcements} (id, author_id, title, body, published_at)
          values (${seedId('announcement', key)}, ${id('marcus')}, ${key}, ${key},
                  date_trunc('milliseconds', now()) + ${i + 1} * interval '1 microsecond')`);
      }
      const stored = await db.execute<{ us: string }>(sql`
        select to_char(published_at, 'US') as us from ${announcements}
        where id = ${seedId('announcement', 'micro-1')}`);
      expect(Number(stored.rows[0]?.us) % 1000).toBe(1); // Microseconds really are stored.

      const pages = await wholeFeed(db, sam.id, 'ALL', 1);
      // Newest first: micro-4 (4 µs) down to micro-1, then the seeded posts, each exactly once.
      expect(pages.flat()).toEqual([
        ...micro.map((key) => seedId('announcement', key)).reverse(),
        ...LATEST,
      ]);
    }));
});
