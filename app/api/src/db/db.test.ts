// Integration tests against a real Postgres. They run when DATABASE_URL is set (from .env locally,
// or by CI) and are skipped otherwise. Locally, start the database first: npm run db:up
import assert from 'node:assert';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { buildContext } from '../graphql/context';
import { createApolloServer } from '../graphql/server';
import { checkDatabase } from '../health';
import { createDb, getDb, type Db } from './client';
import { runMigrations } from './migrate';
import { departments, employees } from './schema';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

describe.runIf(config.DATABASE_URL)('database (integration)', () => {
  beforeAll(async () => {
    assert(config.DATABASE_URL);
    await runMigrations(config.DATABASE_URL);
  });

  it('creates both tables', async () => {
    const result = await getDb().execute<{ table_name: string }>(
      sql`select table_name from information_schema.tables
          where table_schema = 'public' order by table_name`,
    );
    expect(result.rows.map((r) => r.table_name)).toEqual(
      expect.arrayContaining(['departments', 'employees']),
    );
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
          location: 'Remote',
          avatarColor: '#6366f1',
          hireDate: '2026-01-01',
        });

        const response = await server.executeOperation(
          {
            query: '{ employees(first: 100) { displayName initials role department { name } } }',
          },
          // The real context, inside the transaction: viewer lookup and DataLoaders included.
          { contextValue: await buildContext({ username: 'demo-admin' }, tx as unknown as Db) },
        );
        assert(response.body.kind === 'single');
        expect(response.body.singleResult.errors).toBeUndefined();
        expect(response.body.singleResult.data?.employees).toContainEqual({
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
