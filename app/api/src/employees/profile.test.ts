// Integration tests for saving a profile, against the seeded local database. Every test runs in a
// transaction that is rolled back, so the seeded data is unchanged afterwards.
import { asc, eq, ne, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { getDb, type Db } from '../db/client';
import { employeeSkills, employees, skills } from '../db/schema';
import { seedId } from '../db/seed/build';
import { getFilterOptions } from './filter-options';
import { updateProfile } from './profile';
import { profileInputSchema } from './profile-input';

const samId = seedId('employee', 'sam');

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

/** Runs `body` in a transaction that is always rolled back. */
async function inRollback(body: (db: Db) => Promise<void>): Promise<void> {
  await expect(
    getDb().transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

const save = (db: Db, input: Record<string, unknown>) =>
  updateProfile(db, samId, profileInputSchema.parse(input));

async function skillsOf(db: Db, employeeId: string): Promise<string[]> {
  const rows = await db
    .select({ name: skills.name })
    .from(employeeSkills)
    .innerJoin(skills, eq(skills.id, employeeSkills.skillId))
    .where(eq(employeeSkills.employeeId, employeeId))
    .orderBy(asc(employeeSkills.position));
  return rows.map((row) => row.name);
}

describe.runIf(config.DATABASE_URL)('updateProfile (against the local database)', () => {
  it('changes the given fields, leaves the others, and clears nulls', async () => {
    await inRollback(async (db) => {
      const row = await save(db, { preferredName: 'Sammy', pronouns: null, bio: '  New bio. ' });
      expect(row).toMatchObject({
        firstName: 'Sam',
        preferredName: 'Sammy',
        pronouns: null,
        bio: 'New bio.',
        phone: '(555) 014-7781', // not sent, so unchanged
        jobTitle: 'Software Engineer',
      });
      expect(await skillsOf(db, samId)).toEqual(['React', 'CSS', 'Accessibility']);
    });
  });

  it("changes only the viewer's row", async () => {
    await inRollback(async (db) => {
      const others = () =>
        db
          .select({ id: employees.id, updatedAt: employees.updatedAt, bio: employees.bio })
          .from(employees)
          .where(ne(employees.id, samId))
          .orderBy(asc(employees.id));
      const before = await others();
      await save(db, { bio: 'Changed.', skills: ['Go'] });
      expect(await others()).toEqual(before);
      expect(await skillsOf(db, seedId('employee', 'nina'))).toEqual([
        'TypeScript',
        'GraphQL',
        'Postgres',
        'AWS CDK',
      ]);
    });
  });

  it('replaces the skill list in order, reusing existing skills whatever their case', async () => {
    await inRollback(async (db) => {
      const before = await db.select({ total: sql<number>`count(*)::int` }).from(skills);
      await save(db, { skills: ['graphql', 'Rust', 'react'] });

      // "graphql" and "react" attach the existing GraphQL and React; only Rust is new.
      expect(await skillsOf(db, samId)).toEqual(['GraphQL', 'Rust', 'React']);
      const after = await db.select({ total: sql<number>`count(*)::int` }).from(skills);
      expect(after[0]?.total).toBe((before[0]?.total ?? 0) + 1);

      const options = await getFilterOptions(db);
      expect(options.skills.find((s) => s.skill.name === 'Rust')?.count).toBe(1);
    });
  });

  it('saves a skill whose lowercase differs between JavaScript and Postgres', async () => {
    // JavaScript lowercases "İ" to two characters ("i̇"); Postgres gives "i".
    expect('İ'.toLowerCase()).toHaveLength(2);
    await inRollback(async (db) => {
      await save(db, { skills: ['İzmir tours'] });
      expect(await skillsOf(db, samId)).toEqual(['İzmir tours']);
    });
  });

  it('stores names that Postgres treats as the same skill once, at the first place', async () => {
    await inRollback(async (db) => {
      // Both survive the JavaScript de-duplication, but the catalogue sees one skill.
      expect(profileInputSchema.parse({ skills: ['İzmir', 'izmir'] }).skills).toHaveLength(2);
      await save(db, { skills: ['İzmir', 'izmir'] });
      const rows = await db
        .select({ name: skills.name, position: employeeSkills.position })
        .from(employeeSkills)
        .innerJoin(skills, eq(skills.id, employeeSkills.skillId))
        .where(eq(employeeSkills.employeeId, samId));
      expect(rows).toEqual([{ name: 'İzmir', position: 0 }]);
    });
  });

  it('numbers positions without gaps when names repeat', async () => {
    await inRollback(async (db) => {
      await save(db, { skills: ['İzmir', 'React', 'izmir', 'Go'] });
      const positions = await db
        .select({ position: employeeSkills.position })
        .from(employeeSkills)
        .where(eq(employeeSkills.employeeId, samId))
        .orderBy(asc(employeeSkills.position));
      expect(positions.map((p) => p.position)).toEqual([0, 1, 2]);
      expect(await skillsOf(db, samId)).toEqual(['İzmir', 'React', 'Go']);
    });
  });

  it('clears the skill list, and sets updated_at when only skills change', async () => {
    await inRollback(async (db) => {
      const [before] = await db.select().from(employees).where(eq(employees.id, samId));
      const row = await save(db, { skills: [] });
      expect(await skillsOf(db, samId)).toEqual([]);
      expect(row.updatedAt.getTime()).toBeGreaterThanOrEqual(before!.updatedAt.getTime());
      expect(row.bio).toBe(before!.bio);
    });
  });

  it('changes nothing if it fails part-way', async () => {
    await inRollback(async (db) => {
      // Make the last step (inserting employee_skills) fail, after the row update and the new
      // skill's insert. The trigger is dropped with the rollback.
      await db.execute(sql`
        create function pg_temp.fail_insert() returns trigger language plpgsql
          as $$ begin raise exception 'forced failure'; end $$;
        create trigger fail_insert before insert on employee_skills
          for each row execute function pg_temp.fail_insert();
      `);

      await expect(save(db, { bio: 'Should not stick.', skills: ['Haskell'] })).rejects.toThrow();

      const [row] = await db.select().from(employees).where(eq(employees.id, samId));
      expect(row?.bio).toBe('Frontend focused. Design systems nerd.');
      expect(await skillsOf(db, samId)).toEqual(['React', 'CSS', 'Accessibility']);
      const haskell = await db.select().from(skills).where(eq(skills.name, 'Haskell'));
      expect(haskell).toEqual([]);
    });
  });
});
