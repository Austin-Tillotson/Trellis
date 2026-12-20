// Integration tests: run the real seed against Postgres. Skipped without DATABASE_URL.
// Note: this replaces the data in your local database with a fresh seed, as `npm run db:seed` does.
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { config } from '../../config';
import { type Db, getDb } from '../client';
import { seedAnnouncements } from './data/announcements';
import { seedLeaveStories } from './data/time-off';
import { seed } from './index';

// Never touch a real Cognito user pool from tests, even if .env sets AUTH_MODE=cognito.
const skipDemoUsers = () => Promise.resolve(null);

/** A snapshot of the seeded data that should be identical after every run. */
async function snapshot() {
  const people = await getDb().execute<{ id: string; email: string; manager_id: string | null }>(
    sql`select id, email, manager_id from employees order by id`,
  );
  const skills = await getDb().execute<{ id: string; name: string }>(
    sql`select id, name from skills order by id`,
  );
  const links = await getDb().execute<{ employee_id: string; skill_id: string; position: number }>(
    sql`select employee_id, skill_id, position from employee_skills order by employee_id, position`,
  );
  // Every column of the requests, timestamps included: their times (submitted, decided,
  // cancelled) come from the seed date, so the same day must give exactly the same rows.
  // Allowances and holidays, like the tables above, leave out the row timestamps the database
  // sets on insert.
  const leave = await getDb().execute(sql`select * from leave_requests order by id`);
  const allowances = await getDb().execute(
    sql`select id, employee_id, leave_type, year, allowance_half_days from leave_allowances
        order by id`,
  );
  const holidays = await getDb().execute(sql`select id, date, name from holidays order by id`);
  // Every column: post and read times come from the seed date too.
  const announcements = await getDb().execute(sql`select * from announcements order by id`);
  const reads = await getDb().execute(
    sql`select * from announcement_reads order by announcement_id, employee_id`,
  );
  return {
    people: people.rows,
    skills: skills.rows,
    links: links.rows,
    leave: leave.rows,
    allowances: allowances.rows,
    holidays: holidays.rows,
    announcements: announcements.rows,
    reads: reads.rows,
  };
}

describe.runIf(config.DATABASE_URL)('seed (integration)', () => {
  beforeAll(async () => {
    await seed(getDb(), { prepare: skipDemoUsers });
  });

  it('loads 50 active and 2 former employees with no broken manager links', async () => {
    const result = await getDb().execute<{ total: number; active: number; broken: number }>(sql`
      select count(*)::int as total,
             count(*) filter (where e.is_active)::int as active,
             count(*) filter (where e.manager_id is not null and m.id is null)::int as broken
      from employees e left join employees m on m.id = e.manager_id`);
    expect(result.rows[0]).toEqual({ total: 52, active: 50, broken: 0 });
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

  it('leaves the demo users 3, 2 and 1 unread announcements, and posts by posters only', async () => {
    // Unread: published, by someone else, with no read row.
    const unread = await getDb().execute<{ auth_username: string; unread: number }>(sql`
      select e.auth_username, count(a.id)::int as unread
      from employees e
      left join announcements a on a.published_at is not null and a.author_id <> e.id
        and not exists (select 1 from announcement_reads r
                        where r.announcement_id = a.id and r.employee_id = e.id)
      where e.auth_username is not null
      group by e.auth_username order by e.auth_username`);
    expect(unread.rows).toEqual([
      { auth_username: 'demo-admin', unread: 1 },
      { auth_username: 'demo-employee', unread: 3 },
      { auth_username: 'demo-manager', unread: 2 },
    ]);
    const problems = await getDb().execute<{ n: number }>(sql`
      select (select count(*) from announcements a join employees e on e.id = a.author_id
              where e.role = 'EMPLOYEE')
           + (select count(*) from announcement_reads r join announcements a
              on a.id = r.announcement_id
              where a.published_at is null or r.read_at < a.published_at)
           + (select greatest(count(*) - 3, 0) from announcements where pinned_at is not null)
           as n`);
    expect(Number(problems.rows[0]?.n)).toBe(0);
  });

  it('gives everyone a bio and 2 to 6 skills', async () => {
    const result = await getDb().execute<{ key: string; bio: string | null; skills: number }>(sql`
      select e.email as key, e.bio, count(es.skill_id)::int as skills
      from employees e left join employee_skills es on es.employee_id = e.id
      group by e.id`);
    expect(result.rows).toHaveLength(52);
    for (const row of result.rows) {
      expect(row.bio, row.key).toBeTruthy();
      expect(row.skills, row.key).toBeGreaterThanOrEqual(2);
      expect(row.skills, row.key).toBeLessThanOrEqual(6);
    }
  });

  it("stores each person's skills in their chosen order", async () => {
    const result = await getDb().execute<{ name: string }>(sql`
      select s.name from employee_skills es
      join skills s on s.id = es.skill_id
      join employees e on e.id = es.employee_id
      where e.email = 'nina.alvarez@trellis.dev'
      order by es.position`);
    expect(result.rows.map((r) => r.name)).toEqual([
      'TypeScript',
      'GraphQL',
      'Postgres',
      'AWS CDK',
    ]);
  });

  it('gives the same result when run twice on the same day', async () => {
    const before = await snapshot();
    const summary = await seed(getDb(), { prepare: skipDemoUsers });
    expect(summary).toEqual({
      departments: 7,
      employees: 52,
      skills: 40,
      allowances: 468,
      holidays: 36,
      leaveRequests: seedLeaveStories.length,
      announcements: seedAnnouncements.length,
      // Depends on the date: who has joined, and which recent posts the pattern marks as read.
      announcementReads: expect.any(Number) as number,
      demoUsers: 'skipped',
    });
    expect(await snapshot()).toEqual(before);
  });

  it('loads the time off for a fixed day, then the real one again', async () => {
    // Fixed: so the rows are known. Other test files read the global setup's data for today,
    // so the real date goes back in afterwards.
    try {
      await seed(getDb(), { today: '2026-12-14', prepare: skipDemoUsers });
      const result = await getDb().execute<{ start_date: string; status: string }>(sql`
        select r.start_date::text, r.status from leave_requests r
        join employees e on e.id = r.employee_id
        where e.auth_username = 'demo-employee' and r.status = 'PENDING'`);
      // 15 working days after Mon Dec 14, skipping Christmas Eve, Christmas, New Year's Eve and
      // New Year's Day.
      expect(result.rows).toEqual([{ start_date: '2027-01-08', status: 'PENDING' }]);
    } finally {
      await seed(getDb(), { prepare: skipDemoUsers });
    }
  });
});

describe('seed with a broken Cognito setup', () => {
  it('fails before running any SQL', async () => {
    const db = { transaction: vi.fn(), execute: vi.fn() };
    const prepare = () => Promise.reject(new Error('DEMO_PASSWORD_PARAM must be set'));

    await expect(seed(db as unknown as Db, { prepare })).rejects.toThrow('DEMO_PASSWORD_PARAM');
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

    const summary = await seed(db as unknown as Db, { prepare: () => Promise.resolve(sync) });

    expect(order).toEqual(['transaction', 'cognito']);
    expect(summary.demoUsers).toBe('synced');
  });
});
