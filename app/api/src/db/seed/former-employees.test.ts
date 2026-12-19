// Integration tests: the seed's two former employees (2.5.1) stay out of the directory, the org
// chart and Who's out, keep their history, and their posts keep their name. Skipped without
// DATABASE_URL; reads the global setup's seed for today.
import assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { config } from '../../config';
import { findEmployees } from '../../employees/directory';
import { listOrgChart } from '../../employees/org-chart';
import { buildContext } from '../../graphql/context';
import { createApolloServer } from '../../graphql/server';
import { whosOut } from '../../time-off/absences';
import { addDays, today } from '../../time-off/company-date';
import { getDb } from '../client';
import { employees, leaveRequests } from '../schema';
import { seedId } from './build';

const formerIds = [seedId('employee', 'rachel'), seedId('employee', 'ian')];

describe.runIf(config.DATABASE_URL)('former employees in the seed (integration)', () => {
  it('are inactive, with a deactivation time, a manager and nobody reporting to them', async () => {
    const rows = await getDb().select().from(employees).where(inArray(employees.id, formerIds));
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.isActive).toBe(false);
      expect(row.deactivatedAt).toBeInstanceOf(Date);
      expect(row.managerId).not.toBeNull();
    }
    const reports = await getDb()
      .select()
      .from(employees)
      .where(inArray(employees.managerId, formerIds));
    expect(reports).toEqual([]);
  });

  it('have past approved leave and nothing pending', async () => {
    const rows = await getDb()
      .select({ status: leaveRequests.status })
      .from(leaveRequests)
      .where(inArray(leaveRequests.employeeId, formerIds));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.status === 'APPROVED')).toBe(true);
  });

  it("aren't in the directory, the org chart or Who's out", async () => {
    const page = await findEmployees(
      getDb(),
      { search: null, departmentIds: [], locations: [], skillIds: [] },
      { first: 100, after: null },
    );
    const chart = await listOrgChart(getDb());
    const [sam] = await getDb()
      .select()
      .from(employees)
      .where(eq(employees.id, seedId('employee', 'sam')));
    assert(sam);
    // A whole year either side covers their past leave.
    const out = await whosOut(
      getDb(),
      sam,
      addDays(today(), -365),
      addDays(today(), 365),
      'COMPANY',
    );

    const ids = new Set([
      ...page.edges.map((edge) => edge.node.id),
      ...chart.map((row) => row.id),
      ...out.map((row) => row.employeeId),
    ]);
    for (const id of formerIds) expect(ids.has(id)).toBe(false);
  });

  it("show the former manager's old announcement with her name", async () => {
    const response = await createApolloServer().executeOperation(
      {
        query: `query ($id: ID!) { announcement(id: $id) { title author { displayName } } }`,
        variables: { id: seedId('announcement', 'west-region-wins') },
      },
      { contextValue: await buildContext({ username: 'demo-employee' }, getDb()) },
    );
    assert(response.body.kind === 'single');
    expect(response.body.singleResult.errors).toBeUndefined();
    expect(response.body.singleResult.data).toEqual({
      announcement: {
        title: 'West region: our best quarter yet',
        author: { displayName: 'Rachel Moore' },
      },
    });
  });
});
