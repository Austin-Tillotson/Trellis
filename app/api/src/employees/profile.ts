// Saving the signed-in employee's own "about me" fields. Takes the employee's ID from the caller
// (the resolver passes the viewer's), so there is no way to name someone else.
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { employeeSkills, employees, skills, type EmployeeRow } from '../db/schema';
import type { ProfileUpdate } from './profile-input';

/**
 * The catalogue IDs for skill names, in the names' order, matched the way the catalogue's unique
 * index matches: Postgres's `lower()` on both sides. (JavaScript's `toLowerCase()` disagrees with
 * it on some letters, such as "İ", so the match is never made in JavaScript.) Names that turn out
 * to be the same skill give one ID, at the first name's place.
 *
 * @param db - The database or transaction the skills were just inserted in.
 * @param names - Names that are all in the catalogue (in some case).
 * @throws Error naming any name that has no skill, which would mean the insert before it failed.
 */
async function findSkillIds(db: Pick<Db, 'execute'>, names: readonly string[]): Promise<string[]> {
  const input = sql`array[${sql.join(
    names.map((name) => sql`${name}`),
    sql`, `,
  )}]::text[]`;
  const result = await db.execute<{ name: string; id: string | null }>(sql`
    select input.name, ${skills.id} as id
    from unnest(${input}) with ordinality as input(name, position)
    left join ${skills} on lower(${skills.name}) = lower(input.name)
    order by input.position`);

  const ids = new Set<string>(); // keeps the first place of a repeated ID
  const missing: string[] = [];
  for (const row of result.rows) {
    if (row.id === null) missing.push(`"${row.name}"`);
    else ids.add(row.id);
  }
  if (missing.length > 0) throw new Error(`No skill found for ${missing.join(', ')}`);
  return [...ids];
}

/**
 * Applies a validated profile update to one employee, in one transaction.
 *
 * 1. Updates the text fields that are present (`undefined` leaves a field alone, `null` clears it).
 * 2. If `skills` is present: adds any names the catalogue doesn't have yet (matched ignoring case,
 *    so "graphql" reuses "GraphQL"), then replaces the employee's skill list in the given order.
 *
 * If anything fails, nothing is changed. `updated_at` is set even when only the skills change.
 *
 * @param db - The database (or a transaction, which makes this a savepoint).
 * @param employeeId - Whose profile to change. Always the signed-in employee's ID.
 * @param update - From `profileInputSchema`.
 * @returns The employee's updated row.
 * @throws Error if no employee has that ID.
 */
export async function updateProfile(
  db: Db,
  employeeId: string,
  update: ProfileUpdate,
): Promise<EmployeeRow> {
  const { skills: skillNames, ...fields } = update;

  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(employees)
      .set({ ...fields, updatedAt: new Date() })
      .where(eq(employees.id, employeeId))
      .returning();
    if (!row) throw new Error(`Employee ${employeeId} not found`);

    if (skillNames !== undefined) {
      await tx.delete(employeeSkills).where(eq(employeeSkills.employeeId, employeeId));
      if (skillNames.length > 0) {
        // New names join the catalogue; existing ones (any case) hit skills_name_lower_idx and are
        // skipped.
        await tx
          .insert(skills)
          .values(skillNames.map((name) => ({ name })))
          .onConflictDoNothing();
        const skillIds = await findSkillIds(tx, skillNames);
        await tx
          .insert(employeeSkills)
          .values(skillIds.map((skillId, position) => ({ employeeId, skillId, position })));
      }
    }
    return row;
  });
}
