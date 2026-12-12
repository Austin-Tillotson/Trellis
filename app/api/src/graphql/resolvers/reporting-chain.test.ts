// Integration tests for Employee.reportingChain and Employee.teamSize (2.2.3), against the seeded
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
import { seedEmployees } from '../../db/seed/data/employees';
import { buildContext } from '../context';
import { createApolloServer } from '../server';

describe.runIf(config.DATABASE_URL)('reportingChain and teamSize (local database)', () => {
  // A separate Drizzle instance whose logger counts every statement it sends.
  let count = 0;
  const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 1 });
  const countingDb = drizzle(pool, {
    schema,
    logger: { logQuery: () => void count++ },
  }) as Db;
  afterAll(() => pool.end());

  /** Runs a query as the demo employee; returns its data and the statements it ran. */
  async function run(query: string, variables: Record<string, unknown> = {}) {
    const contextValue = await buildContext({ username: 'demo-employee' }, countingDb);
    count = 0; // Don't count the viewer lookup in buildContext.
    const response = await createApolloServer().executeOperation(
      { query, variables },
      { contextValue },
    );
    assert(response.body.kind === 'single');
    expect(response.body.singleResult.errors).toBeUndefined();
    return { data: response.body.singleResult.data as Record<string, unknown>, queries: count };
  }

  it("gives Nina's chain up to Helen, and team sizes for Nina, Jordan and Helen", async () => {
    const { data } = await run(
      `query ($nina: ID!, $jordan: ID!, $helen: ID!) {
        nina: employee(id: $nina) { reportingChain { displayName } teamSize }
        jordan: employee(id: $jordan) { teamSize }
        helen: employee(id: $helen) { reportingChain { displayName } teamSize }
      }`,
      {
        nina: seedId('employee', 'nina'),
        jordan: seedId('employee', 'jordan'),
        helen: seedId('employee', 'helen'),
      },
    );

    expect(data).toEqual({
      nina: {
        reportingChain: [
          { displayName: 'Jordan Reyes' },
          { displayName: 'Marcus Lee' },
          { displayName: 'Helen Ward' },
        ],
        teamSize: 0,
      },
      jordan: { teamSize: 3 },
      helen: { reportingChain: [], teamSize: 49 },
    });
  });

  it('runs one recursive query for the team sizes of the whole chart', async () => {
    const { data, queries } = await run('query { orgChart { teamSize } }');
    expect((data.orgChart as unknown[]).length).toBe(seedEmployees.length);
    // The chart, then one batched team-size query: not one per employee.
    expect(queries).toBe(2);
  });

  it('runs one recursive query for the reporting chains of the whole chart', async () => {
    const { queries } = await run('query { orgChart { reportingChain { displayName } } }');
    // The chart, then one batched chain query. The chart primes employeeById, so the chains'
    // employee rows need no further query.
    expect(queries).toBe(2);
  });
});
