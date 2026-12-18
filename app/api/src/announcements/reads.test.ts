// Marking posts read against Postgres, as the seeded demo users. Every test runs in a transaction
// that is rolled back, so the seed is unchanged afterwards.
import { and, count, eq, notInArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { createDb, getDb, type Db } from '../db/client';
import { announcementReads, announcements } from '../db/schema';
import { seedId } from '../db/seed/build';
import { countUnread } from './feed';
import { NOT_FOUND } from './posts';
import { markAllAnnouncementsRead, markAnnouncementRead } from './reads';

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

const sam = seedId('employee', 'sam');
const jordan = seedId('employee', 'jordan');
const priya = seedId('employee', 'priya');
const post = (key: string) => seedId('announcement', key);

/** The viewer's read rows for one post. */
async function readsOf(db: Db, employeeId: string, id: string) {
  return db
    .select()
    .from(announcementReads)
    .where(
      and(eq(announcementReads.employeeId, employeeId), eq(announcementReads.announcementId, id)),
    );
}

describe.runIf(config.DATABASE_URL)('markAnnouncementRead (integration)', () => {
  it('marks an unread post read and lowers the count by one; repeating changes nothing', () =>
    withRollback(async (db) => {
      expect(await countUnread(db, sam)).toBe(3);
      const row = await markAnnouncementRead(db, sam, post('q1-planning'));
      expect(row.id).toBe(post('q1-planning'));
      expect(await countUnread(db, sam)).toBe(2);
      const [first] = await readsOf(db, sam, post('q1-planning'));
      expect(first).toBeDefined();

      await markAnnouncementRead(db, sam, post('q1-planning'));
      expect(await countUnread(db, sam)).toBe(2);
      // The first read time stays.
      expect(await readsOf(db, sam, post('q1-planning'))).toEqual([first]);
    }));

  it('changes nothing for a post already read', () =>
    withRollback(async (db) => {
      const before = await readsOf(db, sam, post('benefits-enrollment'));
      expect(before).toHaveLength(1);
      await markAnnouncementRead(db, sam, post('benefits-enrollment'));
      expect(await readsOf(db, sam, post('benefits-enrollment'))).toEqual(before);
      expect(await countUnread(db, sam)).toBe(3);
    }));

  it('allows marking your own post, and writes no row for it', () =>
    withRollback(async (db) => {
      const row = await markAnnouncementRead(db, jordan, post('gateway-migration'));
      expect(row.authorId).toBe(jordan);
      expect(await readsOf(db, jordan, post('gateway-migration'))).toEqual([]);
      expect(await countUnread(db, jordan)).toBe(2);
    }));

  it.each([
    ['a missing post', sam, 'nothing'],
    ["someone else's draft", sam, 'offsite-draft'],
    ['your own draft', jordan, 'offsite-draft'],
  ])('gives NOT_FOUND for %s, writing nothing', (_name, who, key) =>
    withRollback(async (db) => {
      await expect(markAnnouncementRead(db, who, post(key))).rejects.toMatchObject({
        message: NOT_FOUND,
        extensions: { code: 'NOT_FOUND' },
      });
      expect(await readsOf(db, who, post(key))).toEqual([]);
    }),
  );
});

describe.runIf(config.DATABASE_URL)('markAllAnnouncementsRead (integration)', () => {
  /** How many read rows the employee has. */
  async function readRows(db: Db, employeeId: string) {
    const [row] = await db
      .select({ total: count() })
      .from(announcementReads)
      .where(eq(announcementReads.employeeId, employeeId));
    return row?.total ?? 0;
  }

  it.each([
    ['Sam', sam, 3],
    ['Jordan', jordan, 2],
    ['Priya', priya, 1],
  ])(
    "returns %s's unread count, leaves it at 0, and returns 0 the second time",
    (_name, who, unread) =>
      withRollback(async (db) => {
        expect(await countUnread(db, who)).toBe(unread);
        const rowsBefore = await readRows(db, who);
        expect(await markAllAnnouncementsRead(db, who)).toBe(unread);
        expect(await countUnread(db, who)).toBe(0);
        // One row per newly read post, and none for the viewer's own posts.
        expect(await readRows(db, who)).toBe(rowsBefore + unread);
        expect(await markAllAnnouncementsRead(db, who)).toBe(0);
      }),
  );

  it("writes no row for the viewer's own posts or for drafts", () =>
    withRollback(async (db) => {
      await markAllAnnouncementsRead(db, jordan);
      expect(await readsOf(db, jordan, post('gateway-migration'))).toEqual([]);
      expect(await readsOf(db, jordan, post('offsite-draft'))).toEqual([]);
      await markAllAnnouncementsRead(db, sam);
      expect(await readsOf(db, sam, post('offsite-draft'))).toEqual([]);
    }));

  it('keeps the read times already recorded', () =>
    withRollback(async (db) => {
      const before = await readsOf(db, sam, post('benefits-enrollment'));
      await markAllAnnouncementsRead(db, sam);
      expect(await readsOf(db, sam, post('benefits-enrollment'))).toEqual(before);
    }));
});

describe.runIf(config.DATABASE_URL)('markAllAnnouncementsRead, racing a delete', () => {
  let a: { db: Db; pool: pg.Pool };
  let b: { db: Db; pool: pg.Pool };
  const extra = seedId('announcement', 'race-deleted');
  let samReadsBefore: string[] = [];

  beforeAll(() => {
    a = createDb(config.DATABASE_URL!);
    b = createDb(config.DATABASE_URL!);
  });
  // Put the seed back: the extra post gone, and none of the reads this test gave Sam.
  afterEach(async () => {
    await getDb().delete(announcements).where(eq(announcements.id, extra));
    await getDb()
      .delete(announcementReads)
      .where(
        and(
          eq(announcementReads.employeeId, sam),
          notInArray(announcementReads.announcementId, samReadsBefore),
        ),
      );
  });
  afterAll(async () => {
    await a.pool.end();
    await b.pool.end();
  });

  /** Waits until some session is blocked waiting on a lock (up to 5 seconds). */
  async function waitForLockWaiter() {
    for (let i = 0; i < 100; i++) {
      const { rows } = await getDb().execute<{ waiting: string }>(
        `select count(*) as waiting from pg_locks where not granted`,
      );
      if (Number(rows[0]?.waiting) > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Mark all read never waited on the deleted post');
  }

  it('skips a post deleted while it runs, with no error', async () => {
    samReadsBefore = (
      await getDb()
        .select({ id: announcementReads.announcementId })
        .from(announcementReads)
        .where(eq(announcementReads.employeeId, sam))
    ).map((row) => row.id);
    // An unread post for Sam, committed: his count is now 4.
    await getDb()
      .insert(announcements)
      .values({
        id: extra,
        authorId: seedId('employee', 'marcus'),
        title: 'Soon deleted',
        body: 'x',
        publishedAt: new Date(),
      });
    expect(await countUnread(getDb(), sam)).toBe(4);

    let marking: Promise<number> | undefined;
    await a.db.transaction(async (tx) => {
      await tx.delete(announcements).where(eq(announcements.id, extra));
      // The delete holds the row; mark all read must wait for it, not read past it.
      marking = markAllAnnouncementsRead(b.db, sam);
      marking.catch(() => {}); // Checked below; don't count it as unhandled meanwhile.
      await waitForLockWaiter();
    });

    // The delete committed: the post is skipped, so only the 3 seeded unread posts count.
    await expect(marking).resolves.toBe(3);
    expect(await countUnread(getDb(), sam)).toBe(0);
    expect(await readsOf(getDb(), sam, extra)).toEqual([]);
  });
});
