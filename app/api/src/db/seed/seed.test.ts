// Integration tests: run the real seed against Postgres. Skipped without DATABASE_URL.
// Note: this replaces the data in your local database with a fresh seed, as `npm run db:seed` does.
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { config } from '../../config';
import { type Db, getDb } from '../client';
import { seed } from './index';

// Never touch a real Cognito user pool from tests, even if .env sets AUTH_MODE=cognito.
const skipDemoUsers = () => Promise.resolve(null);

/** A snapshot of the seeded data that should be identical after every run. */
async function snapshot() {
  const result = await getDb().execute<{ id: string; email: string; manager_id: string | null }>(
    sql`select id, email, manager_id from employees order by id`,
  );
  return result.rows;
}

describe.runIf(config.DATABASE_URL)('seed (integration)', () => {
  beforeAll(async () => {
    await seed(getDb(), skipDemoUsers);
  });

  it('loads about 50 employees with no broken manager links', async () => {
    const result = await getDb().execute<{ total: number; broken: number }>(sql`
      select count(*)::int as total,
             count(*) filter (where e.manager_id is not null and m.id is null)::int as broken
      from employees e left join employees m on m.id = e.manager_id`);
    expect(result.rows[0]?.total).toBe(50);
    expect(result.rows[0]?.broken).toBe(0);
  });

  it('has exactly one employee without a manager: the CEO', async () => {
    const result = await getDb().execute<{ first_name: string; job_title: string }>(
      sql`select first_name, job_title from employees where manager_id is null`,
    );
    expect(result.rows).toEqual([{ first_name: 'Helen', job_title: 'Chief Executive Officer' }]);
  });

  it('creates the three demo users with the right roles', async () => {
    const result = await getDb().execute<{ auth_username: string; name: string; role: string }>(sql`
      select auth_username, first_name || ' ' || last_name as name, role
      from employees where auth_username is not null order by auth_username`);
    expect(result.rows).toEqual([
      { auth_username: 'demo-admin', name: 'Priya Shah', role: 'ADMIN' },
      { auth_username: 'demo-employee', name: 'Sam Chen', role: 'EMPLOYEE' },
      { auth_username: 'demo-manager', name: 'Jordan Reyes', role: 'MANAGER' },
    ]);
  });

  it('gives the same result when run twice', async () => {
    const before = await snapshot();
    const summary = await seed(getDb(), skipDemoUsers);
    expect(summary).toEqual({ departments: 7, employees: 50, demoUsers: 'skipped' });
    expect(await snapshot()).toEqual(before);
  });
});

describe('seed with a broken Cognito setup', () => {
  it('fails before running any SQL', async () => {
    const db = { transaction: vi.fn(), execute: vi.fn() };
    const prepare = () => Promise.reject(new Error('DEMO_PASSWORD_PARAM must be set'));

    await expect(seed(db as unknown as Db, prepare)).rejects.toThrow('DEMO_PASSWORD_PARAM');
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('updates the Cognito users only after the database transaction', async () => {
    const order: string[] = [];
    const db = { transaction: vi.fn(() => order.push('transaction')) };
    const sync = vi.fn(() => {
      order.push('cognito');
      return Promise.resolve();
    });

    const summary = await seed(db as unknown as Db, () => Promise.resolve(sync));

    expect(order).toEqual(['transaction', 'cognito']);
    expect(summary.demoUsers).toBe('synced');
  });
});
