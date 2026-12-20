// Integration tests against a real Postgres. They run when DATABASE_URL is set (from .env locally,
// or by CI) and are skipped otherwise. Locally, start the database first: npm run db:up
import assert from 'node:assert';
import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { buildContext } from '../graphql/context';
import { createApolloServer } from '../graphql/server';
import { checkDatabase } from '../health';
import { createDb, getDb, type Db } from './client';
import { runMigrations } from './migrate';
import { seedId } from './seed/build';
import { departments, employeeSkills, employees, skills } from './schema';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Inserts a department, an employee in it and a skill, for tests that need a person and a skill. */
async function insertPersonAndSkill(tx: Tx) {
  const stamp = Date.now();
  const [dept] = await tx
    .insert(departments)
    .values({ name: 'Test Dept', slug: `test-${stamp}`, color: 'accent' })
    .returning();
  assert(dept);
  const [person] = await tx
    .insert(employees)
    .values({
      email: `skills-${stamp}@trellis.test`,
      firstName: 'Ada',
      lastName: 'Aaronson',
      jobTitle: 'Tester',
      departmentId: dept.id,
      managerId: seedId('employee', 'helen'), // only Helen may have no manager
      location: 'Remote',
      avatarColor: '#6366f1',
      hireDate: '2026-01-01',
    })
    .returning();
  const [skill] = await tx
    .insert(skills)
    .values({ name: `Testing-${stamp}` })
    .returning();
  assert(person && skill);
  return { person, skill };
}

describe.runIf(config.DATABASE_URL)('database (integration)', () => {
  beforeAll(async () => {
    assert(config.DATABASE_URL);
    await runMigrations(config.DATABASE_URL);
  });

  it('creates every table', async () => {
    const result = await getDb().execute<{ table_name: string }>(
      sql`select table_name from information_schema.tables
          where table_schema = 'public' order by table_name`,
    );
    expect(result.rows.map((r) => r.table_name)).toEqual(
      expect.arrayContaining([
        'departments',
        'employee_skills',
        'employees',
        'holidays',
        'leave_allowances',
        'leave_requests',
        'skills',
      ]),
    );
  });

  it('creates the directory sort index', async () => {
    const result = await getDb().execute<{ indexdef: string }>(
      sql`select indexdef from pg_indexes where indexname = 'employees_directory_sort_idx'`,
    );
    expect(result.rows[0]?.indexdef).toContain('(last_name, first_name, id)');
  });

  it('treats skill names as unique regardless of case', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        const name = `GraphQL-${Date.now()}`;
        await tx.insert(skills).values({ name });
        // A savepoint, so the expected failure doesn't abort the outer transaction.
        const duplicate = tx.transaction((sp) =>
          sp.insert(skills).values({ name: name.toLowerCase() }),
        );
        await expect(duplicate).rejects.toMatchObject({
          cause: { code: '23505', constraint: 'skills_name_lower_idx' },
        });
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it.each(['', '   ', ' GraphQL', 'GraphQL '])(
    'rejects the blank or space-padded skill name %j',
    async (name) => {
      await expect(
        getDb().transaction(async (tx) => {
          await expect(tx.insert(skills).values({ name })).rejects.toMatchObject({
            cause: { code: '23514', constraint: 'skills_name_trimmed_check' },
          });
          throw new Rollback();
        }),
      ).rejects.toBeInstanceOf(Rollback);
    },
  );

  it('rejects a negative skill position', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        const { person, skill } = await insertPersonAndSkill(tx);
        await expect(
          tx
            .insert(employeeSkills)
            .values({ employeeId: person.id, skillId: skill.id, position: -1 }),
        ).rejects.toMatchObject({
          cause: { code: '23514', constraint: 'employee_skills_position_check' },
        });
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it('rejects an employee who is their own manager', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        const { person } = await insertPersonAndSkill(tx);
        await expect(
          tx.update(employees).set({ managerId: person.id }).where(eq(employees.id, person.id)),
        ).rejects.toMatchObject({
          cause: { code: '23514', constraint: 'employees_not_own_manager' },
        });
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it.each([
    ['inactive without a deactivation time', { isActive: false, deactivatedAt: null }],
    ['active with a deactivation time', { isActive: true, deactivatedAt: new Date() }],
  ])('rejects an employee who is %s', async (_name, change) => {
    await expect(
      getDb().transaction(async (tx) => {
        const { person } = await insertPersonAndSkill(tx);
        await expect(
          tx.update(employees).set(change).where(eq(employees.id, person.id)),
        ).rejects.toMatchObject({
          cause: { code: '23514', constraint: 'employees_deactivated_check' },
        });
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it('allows only one active employee without a manager: the head of the company', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        // Helen is already the head; a second one is refused.
        const { person } = await insertPersonAndSkill(tx);
        await expect(
          tx.update(employees).set({ managerId: null }).where(eq(employees.id, person.id)),
        ).rejects.toMatchObject({ cause: { code: '23505', constraint: 'employees_one_top_idx' } });
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it('allows a deactivated employee without a manager', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        const { person } = await insertPersonAndSkill(tx);
        const [row] = await tx
          .update(employees)
          .set({ managerId: null, isActive: false, deactivatedAt: new Date() })
          .where(eq(employees.id, person.id))
          .returning();
        expect(row).toMatchObject({ managerId: null, isActive: false });
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it('deleting an employee deletes their skills, but not the skill', async () => {
    await expect(
      getDb().transaction(async (tx) => {
        const { person, skill } = await insertPersonAndSkill(tx);
        await tx
          .insert(employeeSkills)
          .values({ employeeId: person.id, skillId: skill.id, position: 0 });

        await tx.delete(employees).where(eq(employees.id, person.id));

        const left = await tx
          .select()
          .from(employeeSkills)
          .where(eq(employeeSkills.employeeId, person.id));
        expect(left).toEqual([]);
        const kept = await tx.select().from(skills).where(eq(skills.id, skill.id));
        expect(kept).toHaveLength(1);

        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it('runs migrations again without error', async () => {
    assert(config.DATABASE_URL);
    await expect(runMigrations(config.DATABASE_URL)).resolves.toBeUndefined();
  });

  it('health reports db ok', async () => {
    expect(await checkDatabase()).toBe('ok');
  });

  it('survives the server closing an idle connection', async () => {
    assert(config.DATABASE_URL);
    // Find the backend behind the shared pool's idle connection, then kill it from another pool.
    const result = await getDb().execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    const pid = result.rows[0]?.pid;
    assert(pid);
    const admin = createDb(config.DATABASE_URL);
    await admin.db.execute(sql`select pg_terminate_backend(${pid})`);
    await admin.pool.end();
    await new Promise((resolve) => setTimeout(resolve, 200));

    // Without the pool error handler, the process would crash here instead.
    expect(await checkDatabase()).toBe('ok');
  });

  it('employees query returns rows with their department', async () => {
    const server = createApolloServer();

    // Insert test rows inside a transaction, query through it, then roll back.
    await expect(
      getDb().transaction(async (tx) => {
        const [dept] = await tx
          .insert(departments)
          .values({ name: 'Test Dept', slug: `test-${Date.now()}`, color: 'accent' })
          .returning();
        assert(dept);
        await tx.insert(employees).values({
          email: `test-${Date.now()}@trellis.test`,
          firstName: 'Ada',
          lastName: 'Aaronson',
          jobTitle: 'Tester',
          departmentId: dept.id,
          managerId: seedId('employee', 'helen'), // only Helen may have no manager
          location: 'Remote',
          avatarColor: '#6366f1',
          hireDate: '2026-01-01',
        });

        const response = await server.executeOperation(
          {
            query: `{
              employees(first: 100) {
                edges { node { displayName initials role department { name } } }
              }
            }`,
          },
          // The real context, inside the transaction: viewer lookup and DataLoaders included.
          { contextValue: await buildContext({ username: 'demo-admin' }, tx as unknown as Db) },
        );
        assert(response.body.kind === 'single');
        expect(response.body.singleResult.errors).toBeUndefined();
        const data = response.body.singleResult.data as {
          employees: { edges: { node: unknown }[] };
        };
        expect(data.employees.edges.map((edge) => edge.node)).toContainEqual({
          displayName: 'Ada Aaronson',
          initials: 'AA',
          role: 'EMPLOYEE',
          department: { name: 'Test Dept' },
        });

        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });
});
