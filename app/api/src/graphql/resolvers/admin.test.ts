// Integration tests for the admin queries (2.5.2) and mutations (2.5.3), as the demo users, against the seeded local
// database. Skipped without DATABASE_URL.
import assert from 'node:assert';
import { and, asc, eq, inArray, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { ADMINS_ONLY } from '../../admin/access';
import { config } from '../../config';
import { getDb, type Db } from '../../db/client';
import * as schema from '../../db/schema';
import { employees } from '../../db/schema';
import { seedId } from '../../db/seed/build';
import { activeSeedEmployees, seedEmployees } from '../../db/seed/data/employees';
import { buildContext } from '../context';
import { createApolloServer } from '../server';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

const id = (key: string) => seedId('employee', key);

async function execute(username: string, query: string, variables = {}, db: Db = getDb()) {
  const contextValue = await buildContext({ username }, db);
  const response = await createApolloServer().executeOperation(
    { query, variables },
    { contextValue },
  );
  assert(response.body.kind === 'single');
  return response.body.singleResult;
}

/** Runs a query as Priya (the demo admin), expecting no errors. */
async function asAdmin<T>(query: string, variables = {}, db: Db = getDb()): Promise<T> {
  const result = await execute('demo-admin', query, variables, db);
  expect(result.errors).toBeUndefined();
  return result.data as T;
}

/** Runs `body` in a transaction that is always rolled back. */
async function inRollback(body: (db: Db) => Promise<void>) {
  await expect(
    getDb().transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

/** EmployeeInput that fails validation, for checking the viewer comes first. */
const BAD_INPUT = `{ firstName: "", lastName: "", email: "x", jobTitle: "", role: EMPLOYEE,
  departmentId: "x", location: "", hireDate: "2026-01-01" }`;

const LIST = `query ($filter: AdminEmployeeFilter, $first: Int, $after: String) {
  adminEmployees(filter: $filter, first: $first, after: $after) {
    edges { cursor node { id email status employee { displayName } } }
    pageInfo { hasNextPage endCursor }
    totalCount
    statusCounts { active deactivated all }
  }
}`;

type ListNode = { id: string; email: string; status: string; employee: { displayName: string } };
type List = {
  adminEmployees: {
    edges: { cursor: string; node: ListNode }[];
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    totalCount: number;
    statusCounts: { active: number; deactivated: number; all: number };
  };
};

const RECORD = `query ($id: ID!) {
  adminEmployee(id: $id) {
    id email role status deactivatedAt hasLogin activeDirectReportCount canDeactivate canChangeRole
    manager { id displayName }
    employee { id displayName department { name } manager { id } }
  }
}`;

type Record = {
  adminEmployee: {
    id: string;
    email: string;
    role: string;
    status: string;
    deactivatedAt: string | null;
    hasLogin: boolean;
    activeDirectReportCount: number;
    canDeactivate: boolean;
    canChangeRole: boolean;
    manager: { id: string; displayName: string } | null;
    employee: {
      id: string;
      displayName: string;
      department: { name: string };
      manager: { id: string } | null;
    };
  } | null;
};

const CANDIDATES = `query ($search: String, $forEmployeeId: ID, $first: Int) {
  managerCandidates(search: $search, forEmployeeId: $forEmployeeId, first: $first) { id role }
}`;

type Candidates = { managerCandidates: { id: string; role: string }[] };

/** Every page of the list for `filter`, `first` at a time. */
async function wholeList(filter: object, first: number): Promise<ListNode[]> {
  const nodes: ListNode[] = [];
  let after: string | null = null;
  for (let i = 0; i < 100; i++) {
    const { adminEmployees }: List = await asAdmin<List>(LIST, { filter, first, after });
    nodes.push(...adminEmployees.edges.map((edge) => edge.node));
    if (!adminEmployees.pageInfo.hasNextPage) return nodes;
    after = adminEmployees.pageInfo.endCursor;
  }
  throw new Error('Too many pages');
}

/**
 * The IDs of the employees matching `where`, in the directory's order (last name, first name,
 * ID), sorted by the database so the collation is the same as the list's.
 */
async function idsInOrder(where?: SQL): Promise<string[]> {
  const rows = await getDb()
    .select({ id: employees.id })
    .from(employees)
    .where(where)
    .orderBy(asc(employees.lastName), asc(employees.firstName), asc(employees.id));
  return rows.map((row) => row.id);
}

describe.runIf(config.DATABASE_URL)(
  'admin queries and mutations (against the local database)',
  () => {
    describe('who may ask', () => {
      it.each(['demo-employee', 'demo-manager'])(
        'refuses %s every admin query',
        async (username) => {
          const queries = [
            '{ adminEmployees { totalCount } }',
            `{ adminEmployee(id: "${id('nina')}") { id } }`,
            '{ adminEmployeeFormOptions { locations } }',
            '{ managerCandidates { id } }',
          ];
          for (const query of queries) {
            const result = await execute(username, query);
            expect(
              result.errors?.map((e) => [e.message, e.extensions?.['code']]),
              query,
            ).toEqual([[ADMINS_ONLY, 'FORBIDDEN']]);
          }
        },
      );

      it('checks the viewer before the input', async () => {
        const result = await execute(
          'demo-employee',
          '{ adminEmployees(first: 500) { totalCount } }',
        );
        expect(result.errors?.[0]?.extensions?.['code']).toBe('FORBIDDEN');
      });

      it.each(['demo-employee', 'demo-manager'])(
        'refuses %s the employee mutations before the ID or the input, changing nothing',
        (username) =>
          inRollback(async (db) => {
            const before = await db.select().from(employees).orderBy(asc(employees.id));
            for (const query of [
              `mutation { createEmployee(input: ${BAD_INPUT}) { id } }`,
              `mutation { updateEmployee(id: "not-an-id", input: ${BAD_INPUT}) { id } }`,
              `mutation { updateEmployee(id: "${id('nina')}", input: ${BAD_INPUT}) { id } }`,
            ]) {
              const result = await execute(username, query, {}, db);
              expect(
                result.errors?.map((e) => [e.message, e.extensions?.['code']]),
                query,
              ).toEqual([[ADMINS_ONLY, 'FORBIDDEN']]);
            }
            expect(await db.select().from(employees).orderBy(asc(employees.id))).toEqual(before);
          }),
      );
    });

    describe('createEmployee and updateEmployee', () => {
      const CREATE = `mutation ($input: EmployeeInput!) {
      createEmployee(input: $input) {
        id email role status hasLogin canDeactivate canChangeRole activeDirectReportCount
        manager { id }
        employee { displayName jobTitle department { name } }
      }
    }`;
      const UPDATE = `mutation ($id: ID!, $input: EmployeeInput!) {
      updateEmployee(id: $id, input: $input) { id employee { jobTitle manager { id } } }
    }`;
      const input = {
        firstName: 'Ada',
        lastName: 'Byron',
        email: 'Ada.Byron@trellis.example',
        jobTitle: 'Software Engineer',
        role: 'EMPLOYEE',
        departmentId: seedId('department', 'engineering'),
        managerId: id('jordan'),
        location: 'Denver',
        hireDate: '2026-12-01',
      };

      it('adds an employee under Jordan whom Sam then finds in the directory and the org chart', () =>
        inRollback(async (db) => {
          const { createEmployee: created } = await asAdmin<{
            createEmployee: { id: string; [key: string]: unknown };
          }>(CREATE, { input }, db);
          expect(created).toMatchObject({
            email: 'ada.byron@trellis.example',
            role: 'EMPLOYEE',
            status: 'ACTIVE',
            hasLogin: false,
            canDeactivate: true,
            canChangeRole: true,
            activeDirectReportCount: 0,
            manager: { id: id('jordan') },
            employee: {
              displayName: 'Ada Byron',
              jobTitle: 'Software Engineer',
              department: { name: 'Engineering' },
            },
          });

          const asSam = await execute(
            'demo-employee',
            `{
            employees(filter: { search: "Byron" }) { edges { node { id } } }
            orgChart { id managerId }
          }`,
            {},
            db,
          );
          expect(asSam.errors).toBeUndefined();
          const data = asSam.data as {
            employees: { edges: { node: { id: string } }[] };
            orgChart: { id: string; managerId: string | null }[];
          };
          expect(data.employees.edges.map((e) => e.node.id)).toEqual([created.id]);
          expect(data.orgChart).toContainEqual({ id: created.id, managerId: id('jordan') });
        }));

      it("updates Nina's record, with fieldErrors for a broken rule", () =>
        inRollback(async (db) => {
          const nina = {
            ...input,
            firstName: 'Nina',
            lastName: 'Alvarez',
            email: (
              await db
                .select()
                .from(employees)
                .where(eq(employees.id, id('nina')))
            )[0]!.email,
            jobTitle: 'Staff Software Engineer',
            hireDate: '2021-03-08',
          };
          const { updateEmployee: updated } = await asAdmin<{
            updateEmployee: { employee: { jobTitle: string; manager: { id: string } } };
          }>(UPDATE, { id: id('nina'), input: nina }, db);
          expect(updated.employee).toEqual({
            jobTitle: 'Staff Software Engineer',
            manager: { id: id('jordan') },
          });

          const broken = await execute(
            'demo-admin',
            UPDATE,
            { id: id('nina'), input: { ...nina, managerId: id('sam') } },
            db,
          );
          expect(broken.errors?.[0]?.extensions).toMatchObject({
            code: 'BAD_USER_INPUT',
            fieldErrors: { managerId: "Choose an active manager outside this person's team." },
          });
        }));
    });

    describe('adminEmployees', () => {
      it('pages through every active employee once, in the directory order', async () => {
        const nodes = await wholeList({}, 7);
        expect(nodes.map((n) => n.id)).toEqual(await idsInOrder(eq(employees.isActive, true)));
        expect(nodes).toHaveLength(activeSeedEmployees.length);
        expect(nodes.every((n) => n.status === 'ACTIVE')).toBe(true);
      });

      it('lists the two former employees under DEACTIVATED, and everyone under ALL', async () => {
        const former = await wholeList({ status: 'DEACTIVATED' }, 25);
        expect(former.map((n) => [n.employee.displayName, n.status])).toEqual([
          ['Rachel Moore', 'DEACTIVATED'],
          ['Ian Walsh', 'DEACTIVATED'],
        ]);
        const everyone = (await wholeList({ status: 'ALL' }, 50)).map((n) => n.id);
        expect(everyone).toEqual(await idsInOrder());
        expect(everyone).toHaveLength(seedEmployees.length);
      });

      it('counts the whole filter, and each status for the same search and department', async () => {
        const { adminEmployees } = await asAdmin<List>(LIST, { first: 1 });
        expect(adminEmployees.totalCount).toBe(50);
        expect(adminEmployees.statusCounts).toEqual({ active: 50, deactivated: 2, all: 52 });

        const sales = seedId('department', 'sales');
        const inSales = seedEmployees.filter((e) => e.department === 'sales').length;
        const { adminEmployees: former } = await asAdmin<List>(LIST, {
          filter: { status: 'DEACTIVATED', departmentId: sales },
        });
        expect(former.edges.map((e) => e.node.employee.displayName)).toEqual(['Rachel Moore']);
        expect(former.totalCount).toBe(1);
        expect(former.statusCounts).toEqual({ active: inSales - 1, deactivated: 1, all: inSales });
      });

      it('searches by email, name, preferred name and job title, in any case', async () => {
        const names = async (search: string, status = 'ALL') =>
          (await wholeList({ search, status }, 50)).map((n) => n.employee.displayName);
        expect(await names('  IAN.walsh@trellis.dev ')).toEqual(['Ian Walsh']);
        expect(await names('nina alv')).toEqual(['Nina Alvarez']);
        expect(await names('theo laurent')).toEqual(['Theo Laurent']);
        expect(await names('Chief Financial')).toEqual(['Dana Okafor']);
        // One letter searches (the directory needs two); blank is ignored.
        expect((await names('z')).length).toBeGreaterThan(0);
        expect(await names('   ')).toHaveLength(52);
        // Like characters match literally.
        expect(await names('%')).toEqual([]);
      });

      it.each([
        ['first below 1', { first: 0 }, 'first', '"first" must be between 1 and 50.'],
        ['first above 50', { first: 51 }, 'first', '"first" must be between 1 and 50.'],
        ['a malformed cursor', { after: 'nope!' }, 'after', 'Invalid cursor'],
        [
          'a malformed department ID',
          { filter: { departmentId: 'x' } },
          'filter.departmentId',
          'Invalid department ID',
        ],
        [
          'a search over 100 characters',
          { filter: { search: 'x'.repeat(101) } },
          'filter.search',
          'Search must be at most 100 characters.',
        ],
      ])('rejects %s', async (_name, variables, field, message) => {
        const result = await execute('demo-admin', LIST, variables);
        expect(result.errors?.[0]?.extensions).toMatchObject({
          code: 'BAD_USER_INPUT',
          fieldErrors: { [field]: message },
        });
      });
    });

    describe('adminEmployee', () => {
      it('shows a former employee, with their manager and when they left', async () => {
        const { adminEmployee } = await asAdmin<Record>(RECORD, { id: id('ian') });
        expect(adminEmployee).toMatchObject({
          id: id('ian'),
          email: 'ian.walsh@trellis.dev',
          role: 'EMPLOYEE',
          status: 'DEACTIVATED',
          hasLogin: false,
          activeDirectReportCount: 0,
          canDeactivate: false,
          canChangeRole: true,
          manager: { id: id('hannah'), displayName: 'Hannah Schultz' },
          employee: { displayName: 'Ian Walsh', department: { name: 'Engineering' } },
        });
        const [row] = await getDb()
          .select()
          .from(employees)
          .where(eq(employees.id, id('ian')));
        expect(adminEmployee?.deactivatedAt).toBe(row?.deactivatedAt?.toISOString());
      });

      it('shows an inactive manager on the record, while employee.manager stays null (2.1)', () =>
        inRollback(async (db) => {
          await db
            .update(employees)
            .set({ isActive: false, deactivatedAt: new Date() })
            .where(eq(employees.id, id('hannah')));
          const { adminEmployee } = await asAdmin<Record>(RECORD, { id: id('owen') }, db);
          expect(adminEmployee?.manager).toEqual({
            id: id('hannah'),
            displayName: 'Hannah Schultz',
          });
          expect(adminEmployee?.employee.manager).toBeNull();
        }));

      it.each<[string, string, Partial<NonNullable<Record['adminEmployee']>>]>([
        [
          'Priya (the viewer, a demo account)',
          'priya',
          { hasLogin: true, canDeactivate: false, canChangeRole: false },
        ],
        [
          'Sam (a demo account)',
          'sam',
          { hasLogin: true, canDeactivate: false, canChangeRole: false },
        ],
        [
          'Jordan (a demo account with 3 reports)',
          'jordan',
          {
            hasLogin: true,
            activeDirectReportCount: 3,
            canDeactivate: false,
            canChangeRole: false,
          },
        ],
        [
          'Helen (the head of the company)',
          'helen',
          { hasLogin: false, manager: null, canDeactivate: false, canChangeRole: true },
        ],
        [
          'Nina',
          'nina',
          {
            status: 'ACTIVE',
            deactivatedAt: null,
            hasLogin: false,
            canDeactivate: true,
            canChangeRole: true,
          },
        ],
        [
          'Ravi (a manager)',
          'ravi',
          { role: 'MANAGER', activeDirectReportCount: 3, canDeactivate: true },
        ],
      ])('says what may change for %s', async (_name, key, expected) => {
        const { adminEmployee } = await asAdmin<Record>(RECORD, { id: id(key) });
        expect(adminEmployee).toMatchObject(expected);
      });

      it('gives null for an unknown or malformed ID', async () => {
        const unknown = '00000000-0000-4000-8000-000000000000';
        expect(await asAdmin<Record>(RECORD, { id: unknown })).toEqual({ adminEmployee: null });
        expect(await asAdmin<Record>(RECORD, { id: 'nope' })).toEqual({ adminEmployee: null });
      });
    });

    describe('adminEmployeeFormOptions', () => {
      it('gives every department by name, and the locations active employees have', async () => {
        const { adminEmployeeFormOptions } = await asAdmin<{
          adminEmployeeFormOptions: { departments: { name: string }[]; locations: string[] };
        }>('{ adminEmployeeFormOptions { departments { name } locations } }');
        const names = adminEmployeeFormOptions.departments.map((d) => d.name);
        expect(names).toHaveLength(7);
        expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b, 'en')));
        expect(adminEmployeeFormOptions.locations).toEqual(
          [...new Set(activeSeedEmployees.map((e) => e.location))].sort(),
        );
      });
    });

    describe('managerCandidates', () => {
      const all = async (variables: object, db?: Db) =>
        (await asAdmin<Candidates>(CANDIDATES, { first: 20, ...variables }, db)).managerCandidates;

      it("leaves out Jordan and Jordan's team, and offers only active managers and admins", async () => {
        const candidates = await all({ forEmployeeId: id('jordan') });
        const ids = candidates.map((c) => c.id);
        for (const key of ['jordan', 'nina', 'sam', 'leo']) expect(ids).not.toContain(id(key));
        expect(candidates.every((c) => c.role === 'MANAGER' || c.role === 'ADMIN')).toBe(true);
        expect(ids).toContain(id('marcus'));
        // Rachel is a manager, but a former one.
        expect(ids).not.toContain(id('rachel'));
      });

      it("leaves out Marcus's whole team, at every level", async () => {
        const ids = (await all({ forEmployeeId: id('marcus') })).map((c) => c.id);
        for (const key of ['marcus', 'jordan', 'ravi', 'hannah'])
          expect(ids).not.toContain(id(key));
        expect(ids).toContain(id('helen'));
      });

      it('walks through inactive people, so no loop can pass through a former employee', () =>
        inRollback(async (db) => {
          // Ian (inactive) now reports to Jordan, and Ravi to Ian.
          await db
            .update(employees)
            .set({ managerId: id('jordan') })
            .where(eq(employees.id, id('ian')));
          await db
            .update(employees)
            .set({ managerId: id('ian') })
            .where(eq(employees.id, id('ravi')));
          const ids = (await all({ forEmployeeId: id('jordan') }, db)).map((c) => c.id);
          expect(ids).not.toContain(id('ravi'));
        }));

      it('searches, sorts like the directory, and gives 10 by default', async () => {
        const managers = and(
          eq(employees.isActive, true),
          inArray(employees.role, ['MANAGER', 'ADMIN']),
        );
        const everyone = await all({});
        expect(everyone.map((c) => c.id)).toEqual((await idsInOrder(managers)).slice(0, 20));
        const { managerCandidates } = await asAdmin<Candidates>(CANDIDATES);
        expect(managerCandidates).toHaveLength(10);
        expect((await all({ search: 'engineering manager' })).map((c) => c.id)).toEqual([
          id('ravi'),
          id('jordan'),
          id('hannah'),
        ]);
      });

      it('leaves out nobody for an unknown employee', async () => {
        const unknown = '00000000-0000-4000-8000-000000000000';
        expect(await all({ forEmployeeId: unknown })).toEqual(await all({}));
      });

      it.each([
        [
          'a malformed employee ID',
          { forEmployeeId: 'nope' },
          'forEmployeeId',
          'Invalid employee ID',
        ],
        ['first above 20', { first: 21 }, 'first', '"first" must be between 1 and 20.'],
      ])('rejects %s', async (_name, variables, field, message) => {
        const result = await execute('demo-admin', CANDIDATES, variables);
        expect(result.errors?.[0]?.extensions).toMatchObject({
          code: 'BAD_USER_INPUT',
          fieldErrors: { [field]: message },
        });
      });
    });

    describe('SQL statements per list page', () => {
      // A separate Drizzle instance whose logger counts every statement it sends.
      let count = 0;
      const pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 1 });
      const countingDb = drizzle(pool, { schema, logger: { logQuery: () => void count++ } }) as Db;
      afterAll(() => pool.end());

      const PAGE = `query ($first: Int) {
      adminEmployees(first: $first, filter: { status: ALL }) {
        edges { node {
          id email role status hasLogin activeDirectReportCount canDeactivate canChangeRole
          manager { displayName }
          employee { displayName initials department { name } }
        } }
        totalCount
        statusCounts { active deactivated all }
      }
    }`;

      async function statementsFor(first: number) {
        const contextValue = await buildContext({ username: 'demo-admin' }, countingDb);
        count = 0; // Don't count the viewer lookup.
        const response = await createApolloServer().executeOperation(
          { query: PAGE, variables: { first } },
          { contextValue },
        );
        assert(response.body.kind === 'single');
        expect(response.body.singleResult.errors).toBeUndefined();
        const data = response.body.singleResult.data as { adminEmployees: { edges: unknown[] } };
        return { edges: data.adminEmployees.edges.length, statements: count };
      }

      it("doesn't grow with the page size", async () => {
        const two = await statementsFor(2);
        const fifty = await statementsFor(50);
        expect(two.edges).toBe(2);
        expect(fifty.edges).toBe(50);
        // The page, the managers, the departments, the direct reports, totalCount and
        // statusCounts (all three statuses in one query): one each.
        expect(fifty.statements).toBe(6);
        expect(two.statements).toBe(fifty.statements);
      });
    });
  },
);
