// Integration tests for listOrgChart (2.2.2), against the seeded local database. Skipped without
// DATABASE_URL. Locally, start the database first: npm run db:up (the test setup migrates and
// seeds it).
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { getDb } from '../db/client';
import { employees } from '../db/schema';
import { seedId } from '../db/seed/build';
import { activeSeedEmployees } from '../db/seed/data/employees';
import { findEmployees, MAX_PAGE_SIZE } from './directory';
import { listOrgChart } from './org-chart';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

describe.runIf(config.DATABASE_URL)('listOrgChart (against the local database)', () => {
  it('returns every active employee, with only the CEO lacking a manager', async () => {
    const rows = await listOrgChart(getDb());

    expect(rows).toHaveLength(activeSeedEmployees.length);
    const roots = rows.filter((row) => row.managerId === null);
    expect(roots.map((row) => row.id)).toEqual([seedId('employee', 'helen')]);
  });

  it('sorts by last name, first name, then ID, like the directory', async () => {
    const rows = await listOrgChart(getDb());
    // The directory with no filter, in one page: the same people in the same order.
    const directory = await findEmployees(
      getDb(),
      { search: null, departmentIds: [], locations: [], skillIds: [] },
      { first: MAX_PAGE_SIZE, after: null },
    );

    expect(rows.map((row) => row.id)).toEqual(directory.edges.map(({ node }) => node.id));
  });

  it('leaves out inactive employees, and keeps their reports with the same managerId', async () => {
    const jordanId = seedId('employee', 'jordan');
    await expect(
      getDb().transaction(async (tx) => {
        await tx
          .update(employees)
          .set({ isActive: false, deactivatedAt: new Date() })
          .where(eq(employees.id, jordanId));

        const rows = await listOrgChart(tx);

        expect(rows).toHaveLength(activeSeedEmployees.length - 1);
        expect(rows.map((row) => row.id)).not.toContain(jordanId);
        // Nina still points at Jordan: the client shows her as an extra top-level card.
        const nina = rows.find((row) => row.id === seedId('employee', 'nina'));
        expect(nina?.managerId).toBe(jordanId);
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });
});
