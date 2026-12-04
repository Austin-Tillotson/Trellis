import { sql } from 'drizzle-orm';
import type { Db } from '../client';
import { departments, employees } from '../schema';
import { buildDepartmentRows, buildEmployeeRows } from './build';
import { seedDepartments } from './data/departments';
import { seedEmployees } from './data/employees';

export type SeedSummary = {
  departments: number;
  employees: number;
};

/**
 * Wipes the demo data and loads it again from `data/`, all in one transaction.
 *
 * If anything fails, the transaction rolls back and the database keeps its previous data. Running
 * it again always gives the same result, including the same IDs. Used by `npm run db:seed`, and
 * from 1.7 by the seed Lambda (and Phase 3's nightly reset). From 1.9 it also makes sure the
 * Cognito demo users exist.
 *
 * Order matters: departments first, then employees top-down, so every `manager_id` points at a
 * row that already exists.
 *
 * @param db - The database to seed.
 * @returns How many rows of each kind were inserted.
 */
export async function seed(db: Db): Promise<SeedSummary> {
  // Build (and validate) everything before touching the database.
  const departmentRows = buildDepartmentRows(seedDepartments);
  const employeeRows = buildEmployeeRows(seedEmployees);

  await db.transaction(async (tx) => {
    // CASCADE also empties tables added by later phases that reference these.
    await tx.execute(sql`truncate table ${employees}, ${departments} cascade`);
    await tx.insert(departments).values(departmentRows);
    await tx.insert(employees).values(employeeRows);
  });

  return { departments: departmentRows.length, employees: employeeRows.length };
}
