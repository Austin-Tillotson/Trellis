// The directory query and filter options through GraphQL: argument errors, the connection shape
// and when totalCount runs. The search and filter logic is tested in employees/directory.test.ts.
import assert from 'node:assert';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { config } from '../../config';
import { getDb, type Db } from '../../db/client';
import * as schema from '../../db/schema';
import type { GraphQLContext } from '../context';
import { buildContext } from '../context';
import { createApolloServer } from '../server';

/**
 * A context whose database throws if touched: proves bad input is rejected before any query. A
 * class, because Apollo copies the context keeping its prototype (a plain getter would run then).
 */
class NoDb {
  get db(): never {
    throw new Error('database should not be used');
  }
}
const noDbContext = new NoDb() as unknown as GraphQLContext;

async function execute(
  query: string,
  variables: Record<string, unknown>,
  contextValue: GraphQLContext,
) {
  const response = await createApolloServer().executeOperation(
    { query, variables },
    { contextValue },
  );
  assert(response.body.kind === 'single');
  return response.body.singleResult;
}

describe('employees argument errors', () => {
  const query = `query ($first: Int, $after: String, $filter: EmployeeFilter) {
    employees(first: $first, after: $after, filter: $filter) { totalCount }
  }`;

  it.each([
    [{ first: 0 }, 'first', '"first" must be between 1 and 100.'],
    [{ first: 101 }, 'first', '"first" must be between 1 and 100.'],
    [{ after: 'not-a-cursor!' }, 'after', 'Invalid cursor'],
    [
      { filter: { search: 'x'.repeat(101) } },
      'filter.search',
      'Search must be at most 100 characters.',
    ],
    [
      { filter: { departmentIds: ['engineering'] } },
      'filter.departmentIds.0',
      'Invalid department ID',
    ],
  ])(
    '%j gives BAD_USER_INPUT on %s, without touching the database',
    async (variables, field, message) => {
      const result = await execute(query, variables, noDbContext);
      expect(result.errors).toHaveLength(1);
      expect(result.errors?.[0]).toMatchObject({
        message,
        extensions: { code: 'BAD_USER_INPUT', fieldErrors: { [field]: message } },
      });
    },
  );
});

describe.runIf(config.DATABASE_URL)('employees connection (against the local database)', () => {
  // A separate Drizzle instance whose logger counts every statement it sends.
  let count = 0;
  const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 1 });
  const countingDb = drizzle(pool, { schema, logger: { logQuery: () => void count++ } }) as Db;
  afterAll(() => pool.end());

  /** The parts of a connection these tests ask for; each query selects some of them. */
  type Connection = {
    totalCount: number;
    edges: { cursor: string; node: { displayName: string } }[];
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
  };

  /** Runs a query as Sam and returns its data and how many SQL statements it ran. */
  async function run<T = { employees: Connection }>(
    query: string,
    variables: Record<string, unknown> = {},
  ) {
    const contextValue = await buildContext({ username: 'demo-employee' }, countingDb);
    count = 0; // Don't count the viewer lookup.
    const result = await execute(query, variables, contextValue);
    expect(result.errors).toBeUndefined();
    return { data: result.data as T, queries: count };
  }

  it('returns edges with cursors and page info, and counts only when asked', async () => {
    const page = await run(
      `{ employees(first: 2) { edges { cursor node { displayName } } pageInfo { hasNextPage endCursor } } }`,
    );
    expect(page.queries).toBe(1);
    expect(page.data.employees.edges.map((edge) => edge.node.displayName)).toEqual([
      'Zara Ahmed',
      'Nina Alvarez',
    ]);
    expect(page.data.employees.pageInfo).toEqual({
      hasNextPage: true,
      endCursor: page.data.employees.edges[1]?.cursor,
    });

    const counted = await run(
      `query ($filter: EmployeeFilter) { employees(first: 2, filter: $filter) { totalCount edges { cursor } } }`,
      { filter: { search: 'engineer' } },
    );
    expect(counted.queries).toBe(2);
    expect(counted.data.employees.totalCount).toBeGreaterThan(2);
    expect(counted.data.employees.edges).toHaveLength(2);
  });

  it('continues from endCursor', async () => {
    const three = await run(`{ employees(first: 3) { edges { node { displayName } } } }`);
    const first = await run(`{ employees(first: 2) { pageInfo { endCursor } } }`);
    const next = await run(
      `query ($after: String) { employees(first: 1, after: $after) { edges { node { displayName } } } }`,
      { after: first.data.employees.pageInfo.endCursor },
    );
    expect(next.data.employees.edges).toEqual([three.data.employees.edges[2]]);
  });

  it('lists filter options with counts', async () => {
    type Option<K extends string> = Record<K, { name: string }> & { count: number };
    const { data } = await run<{
      employeeFilterOptions: {
        departments: { department: { name: string; slug: string }; count: number }[];
        locations: { name: string; count: number }[];
        skills: Option<'skill'>[];
      };
    }>(`{
      employeeFilterOptions {
        departments { department { name slug } count }
        locations { name count }
        skills { skill { name } count }
      }
    }`);
    const options = data.employeeFilterOptions;
    expect(options.departments).toContainEqual({
      department: { name: 'Engineering', slug: 'engineering' },
      count: 16,
    });
    expect(options.departments).toContainEqual({
      department: { name: 'People Ops', slug: 'people-ops' },
      count: expect.any(Number) as number,
    });
    expect(options.skills).toContainEqual({ skill: { name: 'GraphQL' }, count: 6 });
    expect(options.locations[0]?.name).toBe('Denver');
  });

  it('works with the shared database too', async () => {
    const response = await createApolloServer().executeOperation(
      { query: '{ employees { totalCount } }' },
      { contextValue: await buildContext({ username: 'demo-admin' }, getDb()) },
    );
    assert(response.body.kind === 'single');
    expect(response.body.singleResult.data).toEqual({ employees: { totalCount: 50 } });
  });
});
