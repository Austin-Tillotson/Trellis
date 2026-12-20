// Integration tests for the announcement tables' database rules (2.4.1): title and body lengths,
// no pinned or edited drafts, one read row per person per post, and what deleting a post or a
// person does. They run when DATABASE_URL is set and are skipped otherwise, like db.test.ts.
// Every test writes inside a transaction and rolls it back.
import assert from 'node:assert';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { getDb, type Db } from './client';
import { runMigrations } from './migrate';
import { seedId } from './seed/build';
import {
  MAX_ANNOUNCEMENT_BODY_LENGTH,
  MAX_ANNOUNCEMENT_TITLE_LENGTH,
  announcementReads,
  announcements,
  departments,
  employees,
} from './schema';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type AnnouncementInsert = typeof announcements.$inferInsert;

let counter = 0;

/** Inserts a department and an employee in it, with unique names so tests never collide. */
async function insertPerson(tx: Tx) {
  const stamp = `${Date.now()}-${counter++}`;
  const [dept] = await tx
    .insert(departments)
    .values({ name: 'Test Dept', slug: `test-${stamp}`, color: 'accent' })
    .returning();
  assert(dept);
  const [person] = await tx
    .insert(employees)
    .values({
      email: `news-${stamp}@trellis.test`,
      firstName: 'Ada',
      lastName: 'Aaronson',
      jobTitle: 'Tester',
      role: 'MANAGER',
      departmentId: dept.id,
      managerId: seedId('employee', 'helen'), // only Helen may have no manager
      location: 'Remote',
      avatarColor: '#6366f1',
      hireDate: '2026-01-01',
    })
    .returning();
  assert(person);
  return person;
}

/** A valid published post by `authorId`; each test overrides only what it's about. */
function post(authorId: string, change: Partial<AnnouncementInsert> = {}): AnnouncementInsert {
  return {
    authorId,
    title: 'Office closed Friday',
    body: 'The office is closed on **Friday**.',
    publishedAt: new Date(),
    ...change,
  };
}

/**
 * Runs `write` in a savepoint, so an expected failure doesn't abort the test's transaction.
 * Rejects with the database error, whose `cause` holds the Postgres code and constraint.
 */
function inSavepoint(tx: Tx, write: (sp: Tx) => Promise<unknown>): Promise<unknown> {
  return tx.transaction((sp) => write(sp));
}

/** Runs `body` in a transaction that is always rolled back. */
async function withRollback(body: (tx: Tx) => Promise<void>): Promise<void> {
  await expect(
    getDb().transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

/** The error a failed CHECK constraint gives. */
const checkError = (constraint: string) => ({ cause: { code: '23514', constraint } });

describe.runIf(config.DATABASE_URL)('announcement tables (integration)', () => {
  beforeAll(async () => {
    assert(config.DATABASE_URL);
    await runMigrations(config.DATABASE_URL);
  });

  it('creates the partial feed, pinned and drafts indexes', async () => {
    const result = await getDb().execute<{ indexname: string; indexdef: string }>(
      sql`select indexname, indexdef from pg_indexes where tablename = 'announcements'
          and indexname like 'announcements_%_idx' order by indexname`,
    );
    const defs = Object.fromEntries(result.rows.map((row) => [row.indexname, row.indexdef]));
    // Plain DESC (NULLS FIRST is its default, so pg_get_indexdef leaves it out), matching
    // ORDER BY ... DESC in queries.
    expect(defs['announcements_feed_idx']).toMatch(
      /\(published_at DESC, id DESC\) WHERE \(published_at IS NOT NULL\)/,
    );
    expect(defs['announcements_pinned_idx']).toMatch(
      /\(pinned_at DESC\) WHERE \(pinned_at IS NOT NULL\)/,
    );
    expect(defs['announcements_drafts_idx']).toMatch(
      /\(author_id, updated_at DESC\) WHERE \(published_at IS NULL\)/,
    );
  });

  it('allows a draft, and a pinned and edited published post', () =>
    withRollback(async (tx) => {
      const author = await insertPerson(tx);
      await tx.insert(announcements).values(post(author.id, { publishedAt: null }));
      await tx
        .insert(announcements)
        .values(post(author.id, { pinnedAt: new Date(), editedAt: new Date() }));
    }));

  it.each<[string, Partial<AnnouncementInsert>, string]>([
    [
      'a pinned draft',
      { publishedAt: null, pinnedAt: new Date() },
      'announcements_pinned_published_check',
    ],
    [
      'an edited draft',
      { publishedAt: null, editedAt: new Date() },
      'announcements_edited_published_check',
    ],
    ['an empty title', { title: '' }, 'announcements_title_length_check'],
    [
      `a ${MAX_ANNOUNCEMENT_TITLE_LENGTH + 1}-character title`,
      { title: 'x'.repeat(MAX_ANNOUNCEMENT_TITLE_LENGTH + 1) },
      'announcements_title_length_check',
    ],
    ['an empty body', { body: '' }, 'announcements_body_length_check'],
    [
      `a ${(MAX_ANNOUNCEMENT_BODY_LENGTH + 1).toLocaleString('en-US')}-character body`,
      { body: 'x'.repeat(MAX_ANNOUNCEMENT_BODY_LENGTH + 1) },
      'announcements_body_length_check',
    ],
  ])('rejects %s', (_name, change, constraint) =>
    withRollback(async (tx) => {
      const author = await insertPerson(tx);
      await expect(
        inSavepoint(tx, (sp) => sp.insert(announcements).values(post(author.id, change))),
      ).rejects.toMatchObject(checkError(constraint));
    }),
  );

  it('rejects pinning a draft after it was saved', () =>
    withRollback(async (tx) => {
      const author = await insertPerson(tx);
      const [draft] = await tx
        .insert(announcements)
        .values(post(author.id, { publishedAt: null }))
        .returning();
      assert(draft);
      await expect(
        inSavepoint(tx, (sp) =>
          sp.execute(sql`update announcements set pinned_at = now() where id = ${draft.id}`),
        ),
      ).rejects.toMatchObject(checkError('announcements_pinned_published_check'));
    }));

  it('allows a title and body exactly at the limits, counted in characters', () =>
    withRollback(async (tx) => {
      const author = await insertPerson(tx);
      // "é" is two bytes in UTF-8, so a byte count would reject these.
      await tx.insert(announcements).values(
        post(author.id, {
          title: 'é'.repeat(MAX_ANNOUNCEMENT_TITLE_LENGTH),
          body: 'é'.repeat(MAX_ANNOUNCEMENT_BODY_LENGTH),
        }),
      );
    }));

  it('rejects a second read row for the same person and post', () =>
    withRollback(async (tx) => {
      const author = await insertPerson(tx);
      const reader = await insertPerson(tx);
      const [published] = await tx.insert(announcements).values(post(author.id)).returning();
      assert(published);
      const read = { announcementId: published.id, employeeId: reader.id };
      await tx.insert(announcementReads).values(read);
      await expect(
        inSavepoint(tx, (sp) => sp.insert(announcementReads).values(read)),
      ).rejects.toMatchObject({
        cause: { code: '23505', constraint: 'announcement_reads_announcement_id_employee_id_pk' },
      });
    }));

  it('deleting a post deletes its reads', () =>
    withRollback(async (tx) => {
      const author = await insertPerson(tx);
      const reader = await insertPerson(tx);
      const [published] = await tx.insert(announcements).values(post(author.id)).returning();
      assert(published);
      await tx
        .insert(announcementReads)
        .values({ announcementId: published.id, employeeId: reader.id });
      await tx.execute(sql`delete from announcements where id = ${published.id}`);
      const left = await tx.execute<{ n: number }>(
        sql`select count(*) as n from announcement_reads where announcement_id = ${published.id}`,
      );
      expect(Number(left.rows[0]?.n)).toBe(0);
    }));

  it("deleting a person deletes their reads, but not while they're a post's author", () =>
    withRollback(async (tx) => {
      const author = await insertPerson(tx);
      const reader = await insertPerson(tx);
      const [published] = await tx.insert(announcements).values(post(author.id)).returning();
      assert(published);
      await tx
        .insert(announcementReads)
        .values({ announcementId: published.id, employeeId: reader.id });

      await tx.execute(sql`delete from employees where id = ${reader.id}`);
      const left = await tx.execute<{ n: number }>(
        sql`select count(*) as n from announcement_reads where employee_id = ${reader.id}`,
      );
      expect(Number(left.rows[0]?.n)).toBe(0);

      // Posts outlive their author: there's no cascade, so the delete is refused.
      await expect(
        inSavepoint(tx, (sp) => sp.execute(sql`delete from employees where id = ${author.id}`)),
      ).rejects.toMatchObject({
        cause: { code: '23503', constraint: 'announcements_author_id_employees_id_fk' },
      });
    }));
});
