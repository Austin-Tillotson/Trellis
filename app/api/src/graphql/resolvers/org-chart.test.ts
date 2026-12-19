// Integration tests for the orgChart query and Employee.managerId (2.2.2), against the seeded
// local database. Skipped without DATABASE_URL. Locally, start the database first: npm run db:up
// (the test setup migrates and seeds it).
import assert from 'node:assert';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { config } from '../../config';
import type { Db } from '../../db/client';
import * as schema from '../../db/schema';
import { seedId } from '../../db/seed/build';
import { activeSeedEmployees } from '../../db/seed/data/employees';
import { buildContext } from '../context';
import { createApolloServer } from '../server';

/** The fields the web app's OrgChartQuery asks for. */
const ORG_CHART_QUERY = `query {
  orgChart {
    id managerId displayName initials avatarColor jobTitle
    department { id name slug color }
  }
}`;

type OrgChartEntry = {
  id: string;
  managerId: string | null;
  displayName: string;
  department: { name: string };
};

describe.runIf(config.DATABASE_URL)('orgChart (against the local database)', () => {
  // A separate Drizzle instance whose logger counts every statement it sends.
  let count = 0;
  const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 1 });
  const countingDb = drizzle(pool, {
    schema,
    logger: { logQuery: () => void count++ },
  }) as Db;
  afterAll(() => pool.end());

  /** Runs the chart query as the demo employee; returns the chart and the statements it ran. */
  async function runOrgChart(): Promise<{ chart: OrgChartEntry[]; queries: number }> {
    const contextValue = await buildContext({ username: 'demo-employee' }, countingDb);
    count = 0; // Don't count the viewer lookup in buildContext.
    const response = await createApolloServer().executeOperation(
      { query: ORG_CHART_QUERY },
      { contextValue },
    );
    assert(response.body.kind === 'single');
    expect(response.body.singleResult.errors).toBeUndefined();
    const data = response.body.singleResult.data as { orgChart: OrgChartEntry[] };
    return { chart: data.orgChart, queries: count };
  }

  it('returns every active employee, with the CEO the only one without a managerId', async () => {
    const { chart } = await runOrgChart();

    expect(chart).toHaveLength(activeSeedEmployees.length);
    expect(chart.filter((entry) => entry.managerId === null)).toMatchObject([
      { id: seedId('employee', 'helen'), displayName: 'Helen Ward' },
    ]);
    expect(chart.find((entry) => entry.displayName === 'Nina Alvarez')).toMatchObject({
      managerId: seedId('employee', 'jordan'),
      department: { name: 'Engineering' },
    });
  });

  it('runs two SQL statements for the whole chart: employees, then their departments', async () => {
    const { queries } = await runOrgChart();
    expect(queries).toBe(2);
  });
});
