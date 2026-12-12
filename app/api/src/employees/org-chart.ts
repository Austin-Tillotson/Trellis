// The org chart: every active employee in one query. The web app builds the tree from each
// employee's managerId, so expanding, finding and highlighting need no further requests.
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { employees, type EmployeeRow } from '../db/schema';

/**
 * Every active employee, sorted like the directory: last name, first name, then ID.
 *
 * An active employee whose manager is inactive keeps their `managerId`; the client shows them as
 * an extra top-level card. Their departments come from the batched `departmentById` loader, so a
 * whole chart costs two SQL queries.
 *
 * `async`, so callers get a real Promise: Drizzle's query builder is a lazy thenable that runs
 * the query again each time `.then()` is called on it, and GraphQL execution can call it twice.
 *
 * @param db - The database.
 */
export async function listOrgChart(db: Db): Promise<EmployeeRow[]> {
  return await db
    .select()
    .from(employees)
    .where(eq(employees.isActive, true))
    .orderBy(asc(employees.lastName), asc(employees.firstName), asc(employees.id));
}
