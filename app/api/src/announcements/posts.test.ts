// Creating, editing and deleting posts against Postgres, as the seeded demo users. Every test runs
// in a transaction that is rolled back, so the seed is unchanged afterwards.
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { getDb, type Db } from '../db/client';
import { announcementReads, announcements } from '../db/schema';
import { seedId } from '../db/seed/build';
import { countUnread, findAnnouncement, listDrafts, listPinned } from './feed';
import { DRAFT_CANT_BE_PINNED } from './input';
import type { AnnouncementViewer } from './permissions';
import {
  ALREADY_PUBLISHED,
  CANT_POST,
  NOT_FOUND,
  NOT_YOURS,
  PINS_FULL,
  assertCanCreate,
  createAnnouncement,
  deleteAnnouncement,
  publishAnnouncement,
  updateAnnouncement,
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
const text = { title: 'Team lunch on Friday', body: 'Pizza at **noon**.' };

/** The GraphQL error code and message a call rejected with. */
const rejection = (code: string, message: string) => ({ message, extensions: { code } });

/** Input that fails both field rules. */
const bad = { title: ' ', body: '' };
const fieldErrors = {
  extensions: { code: 'BAD_USER_INPUT', fieldErrors: { title: 'Add a title.' } },
};

/** Fills the third pin slot (the seed pins two). */
async function fillPins(db: Db): Promise<void> {
  await createAnnouncement(db, marcus, { input: text, publish: true, pinned: true });
}

/** A post's row as stored. */
async function stored(db: Db, id: string) {
  const [row] = await db.select().from(announcements).where(eq(announcements.id, id));
  return row;
}

describe('assertCanCreate', () => {
  it('lets managers and admins post, and stops employees with FORBIDDEN', () => {
    expect(() => assertCanCreate(jordan)).not.toThrow();
    expect(() => assertCanCreate(priya)).not.toThrow();
    expect(() => assertCanCreate(sam)).toThrow(
      expect.objectContaining(rejection('FORBIDDEN', CANT_POST)),
    );
  });
});

describe.runIf(config.DATABASE_URL)('announcement posts (integration)', () => {
  describe('createAnnouncement', () => {
    it('saves a draft, unpublished and unpinned, that only the author sees', () =>
      withRollback(async (db) => {
        const draft = await createAnnouncement(db, jordan, {
          input: text,
          publish: false,
          pinned: false,
        });
        expect(draft).toMatchObject({
          ...text,
          authorId: jordan.id,
          publishedAt: null,
          pinnedAt: null,
          editedAt: null,
        });
        expect((await listDrafts(db, jordan.id)).map((row) => row.id)).toContain(draft.id);
        expect(await findAnnouncement(db, priya, draft.id)).toBeNull();
      }));

    it('publishes now, pinned if asked, with no read row for the author', () =>
      withRollback(async (db) => {
        const before = Date.now();
        const row = await createAnnouncement(db, jordan, {
          input: text,
          publish: true,
          pinned: true,
        });
        expect(row.publishedAt!.getTime()).toBeGreaterThanOrEqual(before);
        expect(row.pinnedAt).toEqual(row.publishedAt);
        const reads = await db
          .select()
          .from(announcementReads)
          .where(eq(announcementReads.announcementId, row.id));
        expect(reads).toEqual([]);
      }));

    it('gives CONFLICT when pinning with three already pinned, and creates nothing', () =>
      withRollback(async (db) => {
        // The seed pins two; a third fills the slots.
        await createAnnouncement(db, marcus, { input: text, publish: true, pinned: true });
        await expect(
          createAnnouncement(db, jordan, {
            input: { ...text, title: 'Fourth' },
            publish: true,
            pinned: true,
          }),
        ).rejects.toMatchObject(rejection('CONFLICT', PINS_FULL));
        const fourth = await db
          .select()
          .from(announcements)
          .where(eq(announcements.title, 'Fourth'));
        expect(fourth).toEqual([]);
        // Not pinning still works.
        await createAnnouncement(db, jordan, { input: text, publish: true, pinned: false });
      }));
  });

  describe('updateAnnouncement', () => {
    it('edits a draft without marking it edited', () =>
      withRollback(async (db) => {
        const row = await updateAnnouncement(db, jordan, post('offsite-draft'), text);
        expect(row).toMatchObject({ ...text, publishedAt: null, editedAt: null });
      }));

    it('marks a published post edited, keeping its publish time and pin', () =>
      withRollback(async (db) => {
        const [before] = await db
          .select()
          .from(announcements)
          .where(eq(announcements.id, post('holiday-schedule')));
        const row = await updateAnnouncement(db, priya, post('holiday-schedule'), text);
        expect(row).toMatchObject(text);
        expect(row.publishedAt).toEqual(before!.publishedAt);
        expect(row.pinnedAt).toEqual(before!.pinnedAt);
        expect(row.editedAt!.getTime()).toBeGreaterThan(before!.editedAt!.getTime());
      }));

    it("doesn't mark a published post edited when nothing changed", () =>
      withRollback(async (db) => {
        const [before] = await db
          .select()
          .from(announcements)
          .where(eq(announcements.id, post('gateway-migration')));
        const row = await updateAnnouncement(db, jordan, post('gateway-migration'), {
          title: before!.title,
          body: before!.body,
        });
        expect(row.editedAt).toBeNull();
      }));

    it("lets an admin edit a manager's published post", () =>
      withRollback(async (db) => {
        const row = await updateAnnouncement(db, priya, post('gateway-migration'), text);
        expect(row.authorId).toBe(jordan.id);
        expect(row.editedAt).not.toBeNull();
      }));

    it.each<[string, AnnouncementViewer, string, string, string]>([
      ['a missing post', jordan, 'nothing', 'NOT_FOUND', NOT_FOUND],
      ["someone else's draft, as an admin", priya, 'offsite-draft', 'NOT_FOUND', NOT_FOUND],
      ["someone else's draft, as an employee", sam, 'offsite-draft', 'NOT_FOUND', NOT_FOUND],
      [
        "someone else's published post, as a manager",
        jordan,
        'q1-planning',
        'FORBIDDEN',
        NOT_YOURS,
      ],
      ["someone else's published post, as an employee", sam, 'q1-planning', 'FORBIDDEN', NOT_YOURS],
    ])('rejects %s', (_name, who, key, code, message) =>
      withRollback(async (db) => {
        await expect(updateAnnouncement(db, who, post(key), text)).rejects.toMatchObject(
          rejection(code, message),
        );
      }),
    );
  });

  describe('publishAnnouncement', () => {
    const draft = post('offsite-draft');

    it('publishes a draft as saved, unpinned and not edited, with no read row', () =>
      withRollback(async (db) => {
        const before = await stored(db, draft);
        const row = await publishAnnouncement(db, jordan, draft, {});
        expect(row).toMatchObject({
          title: before!.title,
          body: before!.body,
          pinnedAt: null,
          editedAt: null,
        });
        expect(row.publishedAt).not.toBeNull();
        expect(await listDrafts(db, jordan.id)).toEqual([]);
        const reads = await db
          .select()
          .from(announcementReads)
          .where(eq(announcementReads.announcementId, draft));
        expect(reads).toEqual([]);
      }));

    it('saves edited text and publishes it pinned; Sam sees it pinned and unread', () =>
      withRollback(async (db) => {
        const row = await publishAnnouncement(db, jordan, draft, {
          input: { title: '  Offsite: final plan ', body: ' Bring a jacket. ' },
          pinned: true,
        });
        expect(row).toMatchObject({ title: 'Offsite: final plan', body: 'Bring a jacket.' });
        expect(row.pinnedAt).toEqual(row.publishedAt);
        expect((await listPinned(db, sam.id, 'UNREAD')).map((p) => p.id)).toContain(draft);
        expect(await countUnread(db, sam.id)).toBe(4);
      }));

    it('gives CONFLICT at the pin limit and leaves the edited draft unchanged', () =>
      withRollback(async (db) => {
        await fillPins(db);
        const before = await stored(db, draft);
        await expect(
          publishAnnouncement(db, jordan, draft, { input: text, pinned: true }),
        ).rejects.toMatchObject(rejection('CONFLICT', PINS_FULL));
        expect(await stored(db, draft)).toEqual(before);
        // Unpinned, it still publishes.
        await publishAnnouncement(db, jordan, draft, { input: text });
      }));

    it('gives BAD_USER_INPUT for bad input and leaves the draft unchanged', () =>
      withRollback(async (db) => {
        const before = await stored(db, draft);
        await expect(publishAnnouncement(db, jordan, draft, { input: bad })).rejects.toMatchObject(
          fieldErrors,
        );
        expect(await stored(db, draft)).toEqual(before);
      }));

    it.each<[string, AnnouncementViewer, string, string, string]>([
      ['a missing post', jordan, 'nothing', 'NOT_FOUND', NOT_FOUND],
      ["someone else's draft, as an admin", priya, 'offsite-draft', 'NOT_FOUND', NOT_FOUND],
      ["someone else's draft, as an employee", sam, 'offsite-draft', 'NOT_FOUND', NOT_FOUND],
      [
        "someone else's published post, as an admin",
        priya,
        'gateway-migration',
        'FORBIDDEN',
        NOT_YOURS,
      ],
      [
        "someone else's published post, as an employee",
        sam,
        'gateway-migration',
        'FORBIDDEN',
        NOT_YOURS,
      ],
      ['their own published post', jordan, 'gateway-migration', 'CONFLICT', ALREADY_PUBLISHED],
    ])('rejects %s', (_name, who, key, code, message) =>
      withRollback(async (db) => {
        await expect(publishAnnouncement(db, who, post(key), {})).rejects.toMatchObject(
          rejection(code, message),
        );
      }),
    );
  });

  describe('check order: NOT_FOUND, FORBIDDEN, CONFLICT, then input', () => {
    it('create: the role, then the pin limit, then the input', () =>
      withRollback(async (db) => {
        await expect(
          createAnnouncement(db, sam, { input: bad, publish: false, pinned: true }),
        ).rejects.toMatchObject(rejection('FORBIDDEN', CANT_POST));
        await fillPins(db);
        await expect(
          createAnnouncement(db, jordan, { input: bad, publish: true, pinned: true }),
        ).rejects.toMatchObject(rejection('CONFLICT', PINS_FULL));
        // A pinned draft takes no slot: it's an input problem.
        await expect(
          createAnnouncement(db, jordan, { input: text, publish: false, pinned: true }),
        ).rejects.toMatchObject({
          extensions: { code: 'BAD_USER_INPUT', fieldErrors: { pinned: DRAFT_CANT_BE_PINNED } },
        });
      }));

    it('update and delete: NOT_FOUND, then FORBIDDEN, before the input', () =>
      withRollback(async (db) => {
        await expect(
          updateAnnouncement(db, priya, post('offsite-draft'), bad),
        ).rejects.toMatchObject(rejection('NOT_FOUND', NOT_FOUND));
        await expect(updateAnnouncement(db, sam, post('q1-planning'), bad)).rejects.toMatchObject(
          rejection('FORBIDDEN', NOT_YOURS),
        );
        await expect(
          updateAnnouncement(db, jordan, post('q1-planning'), bad),
        ).rejects.toMatchObject(rejection('FORBIDDEN', NOT_YOURS));
        await expect(
          updateAnnouncement(db, jordan, post('gateway-migration'), bad),
        ).rejects.toMatchObject(fieldErrors);
      }));

    it('publish: FORBIDDEN before CONFLICT, and CONFLICT before the input', () =>
      withRollback(async (db) => {
        await expect(
          publishAnnouncement(db, priya, post('gateway-migration'), { input: bad }),
        ).rejects.toMatchObject(rejection('FORBIDDEN', NOT_YOURS));
        await expect(
          publishAnnouncement(db, jordan, post('gateway-migration'), { input: bad }),
        ).rejects.toMatchObject(rejection('CONFLICT', ALREADY_PUBLISHED));
        await fillPins(db);
        await expect(
          publishAnnouncement(db, jordan, post('offsite-draft'), { input: bad, pinned: true }),
        ).rejects.toMatchObject(rejection('CONFLICT', PINS_FULL));
      }));
  });

  describe('deleteAnnouncement', () => {
    it('deletes a post and its reads, returning its ID', () =>
      withRollback(async (db) => {
        const id = post('benefits-enrollment');
        const readsBefore = await db
          .select()
          .from(announcementReads)
          .where(eq(announcementReads.announcementId, id));
        expect(readsBefore.length).toBeGreaterThan(0);
        expect(await deleteAnnouncement(db, priya, id)).toBe(id);
        const left = await db.execute<{ n: number }>(sql`
          select (select count(*) from announcements where id = ${id})
               + (select count(*) from announcement_reads where announcement_id = ${id}) as n`);
        expect(Number(left.rows[0]?.n)).toBe(0);
      }));

    it("lets an author delete their draft, and an admin a manager's published post", () =>
      withRollback(async (db) => {
        expect(await deleteAnnouncement(db, jordan, post('offsite-draft'))).toBe(
          post('offsite-draft'),
        );
        expect(await deleteAnnouncement(db, priya, post('gateway-migration'))).toBe(
          post('gateway-migration'),
        );
      }));

    it('frees a pin slot when a pinned post is deleted', () =>
      withRollback(async (db) => {
        await createAnnouncement(db, marcus, { input: text, publish: true, pinned: true });
        await deleteAnnouncement(db, priya, post('holiday-schedule'));
        await createAnnouncement(db, jordan, { input: text, publish: true, pinned: true });
        const pinned = await db
          .select()
          .from(announcements)
          .where(and(isNotNull(announcements.pinnedAt)));
        expect(pinned).toHaveLength(3);
      }));

    it.each<[string, AnnouncementViewer, string, string, string]>([
      ['a missing post', priya, 'nothing', 'NOT_FOUND', NOT_FOUND],
      ["someone else's draft, as an admin", priya, 'offsite-draft', 'NOT_FOUND', NOT_FOUND],
      [
        "someone else's published post, as a manager",
        marcus,
        'gateway-migration',
        'FORBIDDEN',
        NOT_YOURS,
      ],
      [
        "someone else's published post, as an employee",
        sam,
        'gateway-migration',
        'FORBIDDEN',
        NOT_YOURS,
      ],
    ])('rejects %s', (_name, who, key, code, message) =>
      withRollback(async (db) => {
        await expect(deleteAnnouncement(db, who, post(key))).rejects.toMatchObject(
          rejection(code, message),
        );
      }),
    );
  });
});
