// Pinning and unpinning against Postgres. The rule tests run in a transaction that is rolled back;
// the race tests need real commits on two connections, so they restore the posts they touch.
import assert from 'node:assert';
import { eq, inArray, isNotNull } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { createDb, getDb, type Db } from '../db/client';
import { announcements, type AnnouncementRow } from '../db/schema';
import { seedId } from '../db/seed/build';
import { describeOutcomes } from '../test/race-outcome';
import { findFeedPage, listPinned } from './feed';
import { DRAFT_CANT_BE_PINNED } from './input';
import type { AnnouncementViewer } from './permissions';
import {
  createAnnouncement,
  NOT_FOUND,
  NOT_YOURS,
  PINS_FULL,
  setAnnouncementPinned,
} from './posts';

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

const viewer = (key: string, role: AnnouncementViewer['role']): AnnouncementViewer => ({
  id: seedId('employee', key),
  role,
});
const sam = viewer('sam', 'EMPLOYEE');
const jordan = viewer('jordan', 'MANAGER');
const marcus = viewer('marcus', 'MANAGER');
const priya = viewer('priya', 'ADMIN');
const post = (key: string) => seedId('announcement', key);

/** The GraphQL error code and message a call rejected with. */
const rejection = (code: string, message: string) => ({ message, extensions: { code } });

async function stored(db: Db, id: string): Promise<AnnouncementRow | undefined> {
  const [row] = await db.select().from(announcements).where(eq(announcements.id, id));
  return row;
}

describe.runIf(config.DATABASE_URL)('setAnnouncementPinned (integration)', () => {
  it('pins a published post, without marking it edited, and takes it out of the feed', () =>
    withRollback(async (db) => {
      const before = await stored(db, post('gateway-migration'));
      const row = await setAnnouncementPinned(db, jordan, post('gateway-migration'), true);
      expect(row.pinnedAt).not.toBeNull();
      expect(row.editedAt).toBeNull();
      expect(row.publishedAt).toEqual(before!.publishedAt);
      expect(row.updatedAt.getTime()).toBeGreaterThan(before!.updatedAt.getTime());
      expect((await listPinned(db, sam.id, 'ALL'))[0]?.id).toBe(post('gateway-migration'));
      const feed = await findFeedPage(db, sam.id, 'ALL', { first: 50, after: null });
      expect(feed.edges.map((edge) => edge.node.id)).not.toContain(post('gateway-migration'));
    }));

  it('unpins, returning the post to the feed at its publish time', () =>
    withRollback(async (db) => {
      const row = await setAnnouncementPinned(db, priya, post('benefits-enrollment'), false);
      expect(row.pinnedAt).toBeNull();
      const feed = await findFeedPage(db, sam.id, 'ALL', { first: 50, after: null });
      const ids = feed.edges.map((edge) => edge.node.id);
      // Published 9 days ago: between all-hands-recap (8) and roadmap-update (13).
      expect(ids.indexOf(post('benefits-enrollment'))).toBe(
        ids.indexOf(post('all-hands-recap')) + 1,
      );
    }));

  it('changes nothing, not even updated_at, when the post is already as asked', () =>
    withRollback(async (db) => {
      for (const [who, key, pinned] of [
        [priya, 'holiday-schedule', true],
        [jordan, 'gateway-migration', false],
        // A draft is never pinned, so unpinning your own draft is a no-op too.
        [jordan, 'offsite-draft', false],
      ] as const) {
        const before = await stored(db, post(key));
        expect(await setAnnouncementPinned(db, who, post(key), pinned)).toEqual(before);
        expect(await stored(db, post(key))).toEqual(before);
      }
    }));

  it('re-pins an already-pinned post even when three are pinned', () =>
    withRollback(async (db) => {
      await createAnnouncement(db, marcus, {
        input: { title: 'Third', body: 'x' },
        publish: true,
        pinned: true,
      });
      await expect(
        setAnnouncementPinned(db, priya, post('holiday-schedule'), true),
      ).resolves.toBeDefined();
    }));

  it('gives CONFLICT for a fourth pin, and frees the slot on unpin', () =>
    withRollback(async (db) => {
      await setAnnouncementPinned(db, jordan, post('gateway-migration'), true);
      await expect(
        setAnnouncementPinned(db, marcus, post('q1-planning'), true),
      ).rejects.toMatchObject(rejection('CONFLICT', PINS_FULL));
      expect((await stored(db, post('q1-planning')))!.pinnedAt).toBeNull();
      await setAnnouncementPinned(db, priya, post('holiday-schedule'), false);
      await setAnnouncementPinned(db, marcus, post('q1-planning'), true);
    }));

  it("lets an admin pin and unpin anyone's published post", () =>
    withRollback(async (db) => {
      expect(
        (await setAnnouncementPinned(db, priya, post('gateway-migration'), true)).pinnedAt,
      ).not.toBeNull();
      expect(
        (await setAnnouncementPinned(db, priya, post('gateway-migration'), false)).pinnedAt,
      ).toBeNull();
    }));

  it.each<[string, AnnouncementViewer, string, boolean, string, string]>([
    ['a missing post', priya, 'nothing', true, 'NOT_FOUND', NOT_FOUND],
    ["someone else's draft, as an admin", priya, 'offsite-draft', true, 'NOT_FOUND', NOT_FOUND],
    ["someone else's draft, as an employee", sam, 'offsite-draft', false, 'NOT_FOUND', NOT_FOUND],
    [
      "someone else's post, as a manager",
      jordan,
      'holiday-schedule',
      false,
      'FORBIDDEN',
      NOT_YOURS,
    ],
    ["someone else's post, as an employee", sam, 'gateway-migration', true, 'FORBIDDEN', NOT_YOURS],
    ['their own draft, pinning', jordan, 'offsite-draft', true, 'CONFLICT', DRAFT_CANT_BE_PINNED],
  ])('rejects %s', (_name, who, key, pinned, code, message) =>
    withRollback(async (db) => {
      await expect(setAnnouncementPinned(db, who, post(key), pinned)).rejects.toMatchObject(
        rejection(code, message),
      );
    }),
  );

  it('checks FORBIDDEN before the pin limit', () =>
    withRollback(async (db) => {
      await setAnnouncementPinned(db, jordan, post('gateway-migration'), true);
      await expect(
        setAnnouncementPinned(db, jordan, post('q1-planning'), true),
      ).rejects.toMatchObject(rejection('FORBIDDEN', NOT_YOURS));
    }));

  describe('races, on two connections', () => {
    let a: { db: Db; pool: pg.Pool };
    let b: { db: Db; pool: pg.Pool };
    const touched = [post('q1-planning'), post('gateway-migration')];
    let originals: AnnouncementRow[] = [];

    beforeAll(async () => {
      a = createDb(config.DATABASE_URL!);
      b = createDb(config.DATABASE_URL!);
      originals = await getDb()
        .select()
        .from(announcements)
        .where(inArray(announcements.id, touched));
      expect(originals).toHaveLength(2);
    });
    // Put the two posts back exactly as seeded (pin and updated_at), for the tests after these.
    afterEach(async () => {
      for (const row of originals) {
        await getDb()
          .update(announcements)
          .set({ pinnedAt: row.pinnedAt, updatedAt: row.updatedAt })
          .where(eq(announcements.id, row.id));
      }
    });
    afterAll(async () => {
      await a.pool.end();
      await b.pool.end();
    });

    /** How many pinned posts there are now, committed. */
    async function pinnedCount() {
      return (await getDb().select().from(announcements).where(isNotNull(announcements.pinnedAt)))
        .length;
    }

    it('lets only one of two pins for the 3rd and 4th slots through', async () => {
      expect(await pinnedCount()).toBe(2);
      const results = await Promise.allSettled([
        setAnnouncementPinned(a.db, marcus, post('q1-planning'), true),
        setAnnouncementPinned(b.db, jordan, post('gateway-migration'), true),
      ]);
      const outcome = describeOutcomes(results, (row) => row.title);
      expect(
        results.filter((r) => r.status === 'fulfilled'),
        outcome,
      ).toHaveLength(1);
      const [failed] = results.flatMap((r) =>
        r.status === 'rejected' ? [r.reason as unknown] : [],
      );
      assert(failed instanceof GraphQLError, outcome);
      expect(failed.extensions['code'], outcome).toBe('CONFLICT');
      expect(await pinnedCount()).toBe(3);
    });

    it('makes the second pin wait on the lock until the first commits', async () => {
      let second: Promise<AnnouncementRow> | undefined;
      await a.db.transaction(async (tx) => {
        await setAnnouncementPinned(tx, marcus, post('q1-planning'), true);
        // The first pin's transaction is still open and holds the lock.
        second = setAnnouncementPinned(b.db, jordan, post('gateway-migration'), true);
        second.catch(() => {}); // Checked below; don't count it as unhandled meanwhile.
        await waitForLockWaiter();
      });
      await expect(second).rejects.toMatchObject(rejection('CONFLICT', PINS_FULL));
      expect(await pinnedCount()).toBe(3);
    });

    /** Waits until some session is waiting for an advisory lock (up to 5 seconds). */
    async function waitForLockWaiter() {
      for (let i = 0; i < 100; i++) {
        const { rows } = await getDb().execute<{ waiting: string }>(
          `select count(*) as waiting from pg_locks where locktype = 'advisory' and not granted`,
        );
        if (Number(rows[0]?.waiting) > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error('The second pin never waited on the pin lock');
    }
  });
});
