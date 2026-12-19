import assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { getDb, type Db } from '../db/client';
import { departments, employees } from '../db/schema';
import { seedId } from '../db/seed/build';
import { activeSeedEmployees } from '../db/seed/data/employees';
import { parseInput } from '../graphql/errors';
import { encodeCursor } from './cursor';
import {
  countEmployees,
  directoryArgsSchema,
  escapeLike,
  findEmployees,
  MAX_FILTER_VALUES,
  type EmployeePage,
} from './directory';
import { getFilterOptions } from './filter-options';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

/** Validates raw arguments the way the resolver does, then fetches the page. */
function find(args: Record<string, unknown>, db: Db = getDb()): Promise<EmployeePage> {
  const { first, after, filter } = directoryArgsSchema.parse(args);
  return findEmployees(db, filter, { first, after });
}

const names = (page: EmployeePage) =>
  page.edges.map(({ node }) => `${node.preferredName ?? node.firstName} ${node.lastName}`);

describe('directory arguments', () => {
  const parse = (args: Record<string, unknown>) => directoryArgsSchema.safeParse(args);

  it('defaults to 25 rows from the start with no filter', () => {
    expect(directoryArgsSchema.parse({})).toEqual({
      first: 25,
      after: null,
      filter: { search: null, departmentIds: [], locations: [], skillIds: [] },
    });
    expect(directoryArgsSchema.parse({ first: null, after: null, filter: null }).first).toBe(25);
  });

  it.each([0, -1, 101, 2.5])('rejects first: %d', (first) => {
    expect(parse({ first }).success).toBe(false);
  });

  it('accepts first from 1 to 100', () => {
    expect(parse({ first: 1 }).success).toBe(true);
    expect(parse({ first: 100 }).success).toBe(true);
  });

  it('reports a malformed cursor as "Invalid cursor" on after', () => {
    const result = parse({ after: 'garbage!' });
    assert(!result.success);
    expect(result.error.issues).toMatchObject([{ path: ['after'], message: 'Invalid cursor' }]);
  });

  it('decodes a valid cursor', () => {
    const key = { lastName: 'Lee', firstName: 'Marcus', id: seedId('employee', 'marcus') };
    expect(directoryArgsSchema.parse({ after: encodeCursor(key) }).after).toEqual(key);
  });

  it('trims and collapses whitespace in the search, and ignores one character', () => {
    const search = (value: string) =>
      directoryArgsSchema.parse({ filter: { search: value } }).filter.search;
    expect(search('  nina    alvarez ')).toBe('nina alvarez');
    expect(search(' g ')).toBeNull();
    expect(search('   ')).toBeNull();
    expect(search('go')).toBe('go');
  });

  it('rejects a search over 100 characters, after trimming', () => {
    expect(parse({ filter: { search: ` ${'a'.repeat(100)} ` } }).success).toBe(true);
    const result = parse({ filter: { search: 'a'.repeat(101) } });
    assert(!result.success);
    expect(result.error.issues[0]?.path).toEqual(['filter', 'search']);
  });

  it('rejects department and skill IDs that are not UUIDs', () => {
    expect(parse({ filter: { departmentIds: ['engineering'] } }).success).toBe(false);
    expect(parse({ filter: { skillIds: ['GraphQL'] } }).success).toBe(false);
  });

  describe('filter list sizes', () => {
    const values = {
      departmentIds: (n: number) =>
        Array.from({ length: n }, (_, i) => seedId('department', `d${i}`)),
      locations: (n: number) => Array.from({ length: n }, (_, i) => `City ${i}`),
      skillIds: (n: number) => Array.from({ length: n }, (_, i) => seedId('skill', `s${i}`)),
    };
    const nouns = { departmentIds: 'departments', locations: 'locations', skillIds: 'skills' };

    it.each(Object.keys(values) as (keyof typeof values)[])(
      'accepts 50 %s but not 51, with the error on that field',
      (field) => {
        expect(parse({ filter: { [field]: values[field](MAX_FILTER_VALUES) } }).success).toBe(true);
        expect(() =>
          parseInput(directoryArgsSchema, {
            filter: { [field]: values[field](MAX_FILTER_VALUES + 1) },
          }),
        ).toThrow(
          expect.objectContaining({
            extensions: {
              code: 'BAD_USER_INPUT',
              fieldErrors: { [`filter.${field}`]: `Choose at most 50 ${nouns[field]}.` },
            },
          }),
        );
      },
    );

    it('counts duplicates towards the limit', () => {
      expect(parse({ filter: { locations: Array(51).fill('Denver') } }).success).toBe(false);
    });

    it('rejects a location over 100 characters', () => {
      const result = parse({ filter: { locations: ['Denver', 'x'.repeat(101)] } });
      assert(!result.success);
      expect(result.error.issues[0]?.path).toEqual(['filter', 'locations', 1]);
    });
  });

  it('removes duplicate filter values', () => {
    expect(
      directoryArgsSchema.parse({ filter: { locations: ['Denver', 'Denver'] } }).filter.locations,
    ).toEqual(['Denver']);
  });
});

describe('escapeLike', () => {
  it('escapes the ILIKE wildcards and the escape character', () => {
    expect(escapeLike('100%')).toBe('100\\%');
    expect(escapeLike('a_b')).toBe('a\\_b');
    expect(escapeLike('back\\slash')).toBe('back\\\\slash');
    expect(escapeLike('GraphQL')).toBe('GraphQL');
  });
});

// Reads the seeded demo data (the test setup seeds it).
describe.runIf(config.DATABASE_URL)('findEmployees (against the local database)', () => {
  it('pages through all 50 active employees exactly once, in order', async () => {
    const seen: string[] = [];
    let after: string | null = null;
    let pages = 0;
    let page: EmployeePage;
    do {
      page = await find({ first: 10, after });
      seen.push(...page.edges.map(({ node }) => node.id));
      after = page.pageInfo.endCursor;
      pages += 1;
    } while (page.pageInfo.hasNextPage);

    expect(pages).toBe(5);
    expect(page.edges).toHaveLength(10);
    expect(new Set(seen).size).toBe(50);

    const all = await find({ first: 100 });
    expect(all.edges.map(({ node }) => node.id)).toEqual(seen);
    expect(all.pageInfo).toEqual({ hasNextPage: false, endCursor: all.edges.at(-1)?.cursor });
    // Sorted by last name, then first name: Ahmed, Alvarez, ... Zhang.
    expect(names(all).slice(0, 2)).toEqual(['Zara Ahmed', 'Nina Alvarez']);
    expect(names(all).at(-1)).toBe('Wei Zhang');
  });

  it('gives an empty last page no end cursor', async () => {
    const all = await find({ first: 100 });
    const after = await find({ after: all.pageInfo.endCursor });
    expect(after).toMatchObject({ edges: [], pageInfo: { hasNextPage: false, endCursor: null } });
  });

  it('finds everyone with GraphQL as a skill (or "graph" in their name or title), each once', async () => {
    const expected = activeSeedEmployees
      .filter(
        (e) =>
          e.skills.some((skill) => skill === 'GraphQL') ||
          /graph/i.test(`${e.firstName} ${e.lastName} ${e.jobTitle}`),
      )
      .map((e) => seedId('employee', e.key));
    const page = await find({ first: 100, filter: { search: 'graph' } });
    const ids = page.edges.map(({ node }) => node.id);
    expect(ids).toHaveLength(new Set(ids).size);
    expect(new Set(ids)).toEqual(new Set(expected));
    expect(expected.length).toBeGreaterThanOrEqual(5);
  });

  it('matches full names, preferred names and job titles, ignoring case', async () => {
    expect(names(await find({ filter: { search: 'NINA alv' } }))).toEqual(['Nina Alvarez']);
    expect(names(await find({ filter: { search: 'theo laurent' } }))).toEqual(['Theo Laurent']);
    expect(names(await find({ filter: { search: 'controller' } }))).toEqual(['Victor Hale']);
  });

  it('treats %, _ and \\ in a search as plain characters', async () => {
    for (const search of ['100%', '%%', '__', '\\\\']) {
      expect(await find({ filter: { search } })).toMatchObject({ edges: [] });
    }
    // A real match on a literal "%" still works.
    await expect(
      getDb().transaction(async (tx) => {
        await tx
          .update(employees)
          .set({ jobTitle: 'Owns 100% of on-call' })
          .where(eq(employees.id, seedId('employee', 'tom')));
        expect(names(await find({ filter: { search: '100%' } }, tx as unknown as Db))).toEqual([
          'Tom Becker',
        ]);
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it('ignores a one-character search', async () => {
    expect(
      await countEmployees(getDb(), directoryArgsSchema.parse({ filter: { search: 'z' } }).filter),
    ).toBe(50);
  });

  it('combines filters with AND across kinds and OR within a kind', async () => {
    const engineering = seedId('department', 'engineering');
    const design = seedId('department', 'design');
    const inDept = (keys: string[], locations?: string[]) =>
      activeSeedEmployees.filter(
        (e) => keys.includes(e.department) && (!locations || locations.includes(e.location)),
      ).length;

    const check = async (filter: Record<string, unknown>, expected: number) => {
      const parsed = directoryArgsSchema.parse({ first: 100, filter });
      const page = await findEmployees(getDb(), parsed.filter, parsed);
      expect(page.edges).toHaveLength(expected);
      expect(await countEmployees(getDb(), parsed.filter)).toBe(expected);
    };

    await check({ departmentIds: [engineering] }, inDept(['engineering']));
    await check({ departmentIds: [engineering, design] }, inDept(['engineering', 'design']));
    await check(
      { departmentIds: [engineering], locations: ['Denver'] },
      inDept(['engineering'], ['Denver']),
    );
    await check(
      { departmentIds: [engineering, design], locations: ['Denver', 'Remote · Austin'] },
      inDept(['engineering', 'design'], ['Denver', 'Remote · Austin']),
    );
    // Everyone with React or Figma, in Engineering: Sam, Owen, Lucía, Zara, Jonas, Hannah.
    await check(
      {
        departmentIds: [engineering],
        skillIds: [seedId('skill', 'React'), seedId('skill', 'Figma')],
      },
      6,
    );
    await check({ departmentIds: [engineering], search: 'graph' }, 5);
  });

  it('keeps people with identical names apart, ordered by ID', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        const db = tx as unknown as Db;
        const [dept] = await tx.select().from(departments).limit(1);
        assert(dept);
        const twin = (n: number) => ({
          email: `twin-${n}@trellis.test`,
          firstName: 'Aaron',
          lastName: 'Aardvark',
          jobTitle: 'Twin',
          departmentId: dept.id,
          managerId: seedId('employee', 'helen'), // only Helen may have no manager
          location: 'Denver',
          avatarColor: '#7c83ff',
          hireDate: '2026-01-01',
        });
        const twins = await tx
          .insert(employees)
          .values([twin(1), twin(2), twin(3)])
          .returning();
        const expected = twins.map((t) => t.id).sort();

        // One per page: each twin appears once, in ID order, and the page after them is Zara.
        const seen: string[] = [];
        let after: string | null = null;
        for (let i = 0; i < 3; i++) {
          const page = await find({ first: 1, after }, db);
          seen.push(page.edges[0]!.node.id);
          after = page.pageInfo.endCursor;
        }
        expect(seen).toEqual(expected);
        expect(names(await find({ first: 1, after }, db))).toEqual(['Zara Ahmed']);
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it('leaves out deactivated employees', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        const db = tx as unknown as Db;
        await tx
          .update(employees)
          .set({ isActive: false, deactivatedAt: new Date() })
          .where(eq(employees.id, seedId('employee', 'nina')));
        const page = await find({ first: 100 }, db);
        expect(page.edges).toHaveLength(49);
        expect(names(page)).not.toContain('Nina Alvarez');
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });
});

describe.runIf(config.DATABASE_URL)('getFilterOptions (against the local database)', () => {
  it('counts active employees per department, location and skill, sorted by name', async () => {
    const options = await getFilterOptions(getDb());

    expect(options.departments.map((d) => d.department.name)).toEqual([
      'Design',
      'Engineering',
      'Executive',
      'Finance',
      'People Ops',
      'Product',
      'Sales',
    ]);
    const total = (list: { count: number }[]) => list.reduce((sum, item) => sum + item.count, 0);
    expect(total(options.departments)).toBe(50);
    expect(total(options.locations)).toBe(50);
    expect(options.departments.find((d) => d.department.name === 'Engineering')?.count).toBe(
      activeSeedEmployees.filter((e) => e.department === 'engineering').length,
    );
    expect(options.locations.find((l) => l.name === 'Denver')?.count).toBe(
      activeSeedEmployees.filter((e) => e.location === 'Denver').length,
    );
    expect(options.skills).toHaveLength(40);
    expect(options.skills.find((s) => s.skill.name === 'GraphQL')?.count).toBe(6);

    const sorted = (list: string[]) => [...list].sort((a, b) => a.localeCompare(b));
    const locationNames = options.locations.map((l) => l.name);
    expect(locationNames).toEqual(sorted(locationNames));
  });

  it('leaves out a skill whose only holder is deactivated', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        // Leo is the only one with Go; Mia is the only one with React Native.
        await tx
          .update(employees)
          .set({ isActive: false, deactivatedAt: new Date() })
          .where(eq(employees.id, seedId('employee', 'leo')));
        const options = await getFilterOptions(tx);
        const skillNames = options.skills.map((s) => s.skill.name);
        expect(skillNames).not.toContain('Go');
        expect(skillNames).toContain('React Native');
        expect(options.skills.find((s) => s.skill.name === 'Node.js')?.count).toBe(
          activeSeedEmployees.filter((e) => e.skills.some((s) => s === 'Node.js')).length - 1,
        );
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });
});
