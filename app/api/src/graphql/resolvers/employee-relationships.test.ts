// Integration tests for the Employee relationships and profile fields (2.1.3), against the seeded
// local database. Skipped without DATABASE_URL. Locally, start the database first: npm run db:up
// (the test setup migrates and seeds it).
import assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { config } from '../../config';
import { getDb, type Db } from '../../db/client';
import * as schema from '../../db/schema';
import { seedId } from '../../db/seed/build';
import { buildContext } from '../context';
import { createApolloServer } from '../server';

const jordanId = seedId('employee', 'jordan');
const samId = seedId('employee', 'sam');

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

/** Runs a query as a demo user and returns its data, failing the test on any GraphQL error. */
async function run(
  query: string,
  variables: Record<string, unknown> = {},
  { username = 'demo-employee', db = getDb() }: { username?: string; db?: Db } = {},
) {
  const response = await createApolloServer().executeOperation(
    { query, variables },
    { contextValue: await buildContext({ username }, db) },
  );
  assert(response.body.kind === 'single');
  expect(response.body.singleResult.errors).toBeUndefined();
  return response.body.singleResult.data as Record<string, unknown>;
}

describe.runIf(config.DATABASE_URL)('Employee relationships (against the local database)', () => {
  it("returns Jordan's manager, and their reports with skills", async () => {
    const data = await run(
      `query ($id: ID!) {
        employee(id: $id) {
          displayName pronouns phone bio hireDate directReportCount
          manager { displayName }
          directReports { displayName skills { name } }
          skills { name }
        }
      }`,
      { id: jordanId },
    );

    expect(data.employee).toEqual({
      displayName: 'Jordan Reyes',
      pronouns: 'they/them',
      phone: '(555) 014-9902',
      bio: 'Leads the Platform team. Previously built payments infrastructure.',
      hireDate: '2020-01-13',
      directReportCount: 3,
      manager: { displayName: 'Marcus Lee' },
      // Sorted by last name: Alvarez, Chen, Park.
      directReports: [
        {
          displayName: 'Nina Alvarez',
          skills: [
            { name: 'TypeScript' },
            { name: 'GraphQL' },
            { name: 'Postgres' },
            { name: 'AWS CDK' },
          ],
        },
        {
          displayName: 'Sam Chen',
          skills: [{ name: 'React' }, { name: 'CSS' }, { name: 'Accessibility' }],
        },
        {
          displayName: 'Leo Park',
          skills: [{ name: 'Go' }, { name: 'Node.js' }, { name: 'Docker' }],
        },
      ],
      skills: [{ name: 'Leadership' }, { name: 'Node.js' }, { name: 'System design' }],
    });
  });

  it('gives the CEO no manager, and someone without reports an empty list', async () => {
    const data = await run(
      `query ($ceo: ID!, $sam: ID!) {
        ceo: employee(id: $ceo) { manager { id } directReportCount }
        sam: employee(id: $sam) { directReports { id } directReportCount }
      }`,
      { ceo: seedId('employee', 'helen'), sam: samId },
    );
    expect(data.ceo).toEqual({ manager: null, directReportCount: 6 });
    expect(data.sam).toEqual({ directReports: [], directReportCount: 0 });
  });

  it('lists peers: others with the same manager, sorted by name, without the employee', async () => {
    const data = await run(
      `query ($sam: ID!, $jordan: ID!, $ceo: ID!) {
        sam: employee(id: $sam) { peers { displayName } }
        jordan: employee(id: $jordan) { peers { displayName } }
        ceo: employee(id: $ceo) { peers { displayName } }
      }`,
      { sam: samId, jordan: jordanId, ceo: seedId('employee', 'helen') },
    );
    const names = (key: string) =>
      (data[key] as { peers: { displayName: string }[] }).peers.map((p) => p.displayName);
    expect(names('sam')).toEqual(['Nina Alvarez', 'Leo Park']);
    expect(names('jordan')).toEqual(['Ravi Kumar', 'Hannah Schultz', 'Wei Zhang']);
    expect(names('ceo')).toEqual([]);
  });

  it.each(['not-a-uuid', '', '00000000-0000-0000-0000-000000000000'])(
    'returns null for the ID %j',
    async (id) => {
      const data = await run('query ($id: ID!) { employee(id: $id) { id } }', { id });
      expect(data.employee).toBeNull();
    },
  );

  it("returns null for a deactivated employee, and leaves them out of their manager's reports", async () => {
    await expect(
      getDb().transaction(async (tx) => {
        await tx
          .update(schema.employees)
          .set({ isActive: false, deactivatedAt: new Date() })
          .where(eq(schema.employees.id, samId));

        const data = await run(
          `query ($sam: ID!, $jordan: ID!) {
            sam: employee(id: $sam) { id }
            jordan: employee(id: $jordan) { directReportCount directReports { displayName } }
          }`,
          { sam: samId, jordan: jordanId },
          { username: 'demo-manager', db: tx as unknown as Db },
        );
        expect(data.sam).toBeNull();
        expect(data.jordan).toEqual({
          directReportCount: 2,
          directReports: [{ displayName: 'Nina Alvarez' }, { displayName: 'Leo Park' }],
        });
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it('sets isViewer only for the signed-in employee', async () => {
    const query = `query ($sam: ID!, $jordan: ID!) {
      sam: employee(id: $sam) { isViewer }
      jordan: employee(id: $jordan) { isViewer }
      me { isViewer }
    }`;
    const variables = { sam: samId, jordan: jordanId };

    expect(await run(query, variables, { username: 'demo-employee' })).toEqual({
      sam: { isViewer: true },
      jordan: { isViewer: false },
      me: { isViewer: true },
    });
    expect(await run(query, variables, { username: 'demo-manager' })).toEqual({
      sam: { isViewer: false },
      jordan: { isViewer: true },
      me: { isViewer: true },
    });
  });

  describe('SQL queries per request', () => {
    // A separate Drizzle instance whose logger counts every statement it sends.
    let count = 0;
    const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 1 });
    const countingDb = drizzle(pool, {
      schema,
      logger: { logQuery: () => void count++ },
    }) as Db;
    afterAll(() => pool.end());

    /** How many statements one request for `first` employees, with relationships, runs. */
    async function queriesFor(first: number): Promise<number> {
      const contextValue = await buildContext({ username: 'demo-employee' }, countingDb);
      count = 0; // Don't count the viewer lookup in buildContext.
      const response = await createApolloServer().executeOperation(
        {
          query: `query ($first: Int) {
            employees(first: $first) {
              edges {
                node {
                  department { name }
                  manager { displayName }
                  directReports { displayName }
                  directReportCount
                  skills { name }
                }
              }
            }
          }`,
          variables: { first },
        },
        { contextValue },
      );
      assert(response.body.kind === 'single');
      expect(response.body.singleResult.errors).toBeUndefined();
      const data = response.body.singleResult.data as { employees: { edges: unknown[] } };
      expect(data.employees.edges).toHaveLength(first);
      return count;
    }

    it("runs two statements for the viewer's team: their manager, then everyone's reports", async () => {
      const contextValue = await buildContext({ username: 'demo-employee' }, countingDb);
      count = 0; // Don't count the viewer lookup in buildContext.
      const response = await createApolloServer().executeOperation(
        {
          query: `query {
            me {
              manager { displayName }
              directReports { displayName }
              peers { displayName }
            }
          }`,
        },
        { contextValue },
      );
      assert(response.body.kind === 'single');
      expect(response.body.singleResult.errors).toBeUndefined();
      // The viewer's own reports and their manager's (for peers) share one batched query.
      expect(count).toBe(2);
    });

    it('is the same for 5 employees as for 25: one per relationship, not one per employee', async () => {
      const forFive = await queriesFor(5);
      const forTwentyFive = await queriesFor(25);
      // employees, departments, managers, direct reports (count shares it), skills.
      expect(forFive).toBe(5);
      expect(forTwentyFive).toBe(forFive);
    });
  });
});
