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
import { activeSeedEmployees } from '../../db/seed/data/employees';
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
    expect((data.orgChart as unknown[]).length).toBe(activeSeedEmployees.length);
    // The chart, then one batched team-size query: not one per employee.
    expect(queries).toBe(2);
  });

  it('runs one recursive query for the reporting chains of the whole chart', async () => {
    const { queries } = await run('query { orgChart { reportingChain { displayName } } }');
    // The chart, then one batched chain query. The chart primes employeeById, so the chains'
    // employee rows need no further query.
    expect(queries).toBe(2);
  });

  it('runs the same number of statements for a profile, whatever the length of its reporting line', async () => {
    // The fields the web's profile panel asks for (ProfileFields), including the reporting line.
    const profile = `query ($id: ID!) {
      employee(id: $id) {
        id displayName initials avatarColor jobTitle preferredName pronouns email phone location
        hireDate bio isViewer
        skills { id name }
        manager { id displayName initials avatarColor jobTitle }
        directReports { id displayName initials avatarColor jobTitle }
        reportingChain { id displayName }
      }
    }`;
    const counts = [];
    for (const [key, chainLength] of [
      ['nina', 3],
      ['jordan', 2],
      ['marcus', 1],
    ] as const) {
      const { data, queries } = await run(profile, { id: seedId('employee', key) });
      const employee = data.employee as { reportingChain: unknown[] };
      expect(employee.reportingChain).toHaveLength(chainLength);
      counts.push(queries);
    }
    // One batched recursive query for the chain, then at most one batched load of the people in
    // it, so a longer line costs nothing more: Nina's (3 people) runs as many as Jordan's (2).
    // Marcus's line is only his manager, already loaded for "manager", so it needs no load at all.
    expect(counts).toEqual([6, 6, 5]);
  });
});
