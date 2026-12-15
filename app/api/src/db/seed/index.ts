import { sql } from 'drizzle-orm';
import { type DemoUserSync, prepareDemoUsers } from '../../auth/ensure-demo-users';
import type { Db } from '../client';
import {
  departments,
  employeeSkills,
  employees,
  holidays,
  leaveAllowances,
  leaveRequests,
  skills,
} from '../schema';
import {
  buildDepartmentRows,
  buildEmployeeRows,
  buildEmployeeSkillRows,
  buildSkillRows,
} from './build';
import { seedDepartments } from './data/departments';
import { seedEmployees } from './data/employees';
import { seedSkills } from './data/skills';

export type SeedSummary = {
  departments: number;
  employees: number;
  skills: number;
  /** Whether the Cognito demo users were created/reset, or skipped (`AUTH_MODE=local`). */
  demoUsers: 'synced' | 'skipped';
};

/** The one-line log message for a finished seed, used by `npm run db:seed` and the seed Lambda. */
export function formatSeedSummary(summary: SeedSummary): string {
  return `Seeded ${summary.departments} departments, ${summary.employees} employees and ${summary.skills} skills; demo users ${summary.demoUsers}.`;
}

/**
 * Wipes the demo data and loads it again from `data/`, all in one transaction, then updates the
 * Cognito demo users.
 *
 * If the database part fails, the transaction rolls back and the database keeps its previous data.
 * Running it again always gives the same result, including the same IDs. Used by
 * `npm run db:seed`, by the seed Lambda and (Phase 3) the nightly reset.
 *
 * The Cognito setup (pool ID, demo password) is checked before any SQL runs, so a configuration
 * problem leaves the database untouched. The Cognito update itself runs after the transaction
 * commits, so the two aren't atomic: if it fails, the seed fails, and running it again fixes both.
 *
 * Order matters: departments first, then employees top-down, so every `manager_id` points at a
 * row that already exists, then skills, then who has which skill.
 *
 * @param db - The database to seed.
 * @param prepare - Checks the Cognito setup and returns the user update, or `null` to skip it.
 *   Defaults to {@link prepareDemoUsers}, which skips it in `AUTH_MODE=local`; tests pass a
 *   stand-in.
 * @returns How many rows of each kind were inserted, and what happened to the demo users.
 */
export async function seed(
  db: Db,
  prepare: () => Promise<DemoUserSync | null> = prepareDemoUsers,
): Promise<SeedSummary> {
  // Build (and validate) everything, and check the Cognito setup, before touching the database.
  const departmentRows = buildDepartmentRows(seedDepartments);
  const employeeRows = buildEmployeeRows(seedEmployees);
  const skillRows = buildSkillRows(seedSkills);
  const employeeSkillRows = buildEmployeeSkillRows(seedEmployees, seedSkills);
  const syncDemoUsers = await prepare();

  await db.transaction(async (tx) => {
    // CASCADE also empties tables that reference these, such as employee_skills. The time off
    // tables are named anyway: holidays reference nothing, and naming the others says they reset.
    await tx.execute(
      sql`truncate table ${employees}, ${departments}, ${skills}, ${leaveAllowances}, ${leaveRequests}, ${holidays} cascade`,
    );
    await tx.insert(departments).values(departmentRows);
    await tx.insert(employees).values(employeeRows);
    await tx.insert(skills).values(skillRows);
    await tx.insert(employeeSkills).values(employeeSkillRows);
  });

  await syncDemoUsers?.();

  return {
    departments: departmentRows.length,
    employees: employeeRows.length,
    skills: skillRows.length,
    demoUsers: syncDemoUsers ? 'synced' : 'skipped',
  };
}
