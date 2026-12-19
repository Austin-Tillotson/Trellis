// Integration tests for the time off tables' database rules (2.3.1): the overlap exclusion
// constraint, the checks on dates, midday flags, decisions and cancellations, and unique holidays.
// They run when DATABASE_URL is set and are skipped otherwise, like db.test.ts. Every test writes
// inside a transaction and rolls it back.
import assert from 'node:assert';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { getDb, type Db } from './client';
import { runMigrations } from './migrate';
import { seedId } from './seed/build';
import { departments, employees, holidays, leaveAllowances, leaveRequests } from './schema';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type RequestInsert = typeof leaveRequests.$inferInsert;
type Status = NonNullable<RequestInsert['status']>;

let counter = 0;

/** Inserts a department and an employee in it, with unique names so tests never collide. */
async function insertPerson(tx: Tx) {
  const stamp = `${Date.now()}-${counter++}`;
  const [dept] = await tx
    .insert(departments)
    .values({ name: 'Test Dept', slug: `test-${stamp}`, color: 'accent' })
    .returning();
  assert(dept);
  const [person] = await tx
    .insert(employees)
    .values({
      email: `leave-${stamp}@trellis.test`,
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
  assert(person);
  return person;
}

/**
 * The columns a request needs for `status`, so each test only states what it's about: decided
 * requests get a decider and a time, cancelled ones a `cancelled_at`.
 */
function request(
  employeeId: string,
  startDate: string,
  endDate: string,
  status: Status = 'PENDING',
): RequestInsert {
  const decided = status === 'APPROVED' || status === 'DENIED';
  return {
    employeeId,
    leaveType: 'VACATION',
    startDate,
    endDate,
    halfDays: 2,
    status,
    decidedById: decided ? employeeId : null,
    decidedAt: decided ? new Date() : null,
    cancelledAt: status === 'CANCELLED' ? new Date() : null,
  };
}

/**
 * Runs `insert` in a savepoint, so an expected failure doesn't abort the test's transaction.
 * Rejects with the database error, whose `cause` holds the Postgres code and constraint.
 */
function inSavepoint(tx: Tx, insert: (sp: Tx) => Promise<unknown>): Promise<unknown> {
  return tx.transaction((sp) => insert(sp));
}

/** Runs `body` in a transaction that is always rolled back. */
async function withRollback(body: (tx: Tx) => Promise<void>): Promise<void> {
  await expect(
    getDb().transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

const overlapError = { cause: { code: '23P01', constraint: 'leave_requests_no_overlap' } };

describe.runIf(config.DATABASE_URL)('time off tables (integration)', () => {
  beforeAll(async () => {
    assert(config.DATABASE_URL);
    await runMigrations(config.DATABASE_URL);
  });

  it('installs btree_gist and the overlap constraint', async () => {
    const extension = await getDb().execute<{ extname: string }>(
      sql`select extname from pg_extension where extname = 'btree_gist'`,
    );
    expect(extension.rows).toHaveLength(1);
    const constraint = await getDb().execute<{ def: string }>(
      sql`select pg_get_constraintdef(oid) as def from pg_constraint
          where conname = 'leave_requests_no_overlap'`,
    );
    expect(constraint.rows[0]?.def).toContain('EXCLUDE USING gist');
  });

  it('creates the approved date range index', async () => {
    const result = await getDb().execute<{ indexdef: string }>(
      sql`select indexdef from pg_indexes where indexname = 'leave_requests_dates_idx'`,
    );
    expect(result.rows[0]?.indexdef).toMatch(
      /USING gist \(daterange\(start_date, end_date, '\[\]'/,
    );
  });

  describe('overlapping requests for one person', () => {
    it.each<[Status, Status]>([
      ['PENDING', 'PENDING'],
      ['PENDING', 'APPROVED'],
      ['APPROVED', 'PENDING'],
      ['APPROVED', 'APPROVED'],
    ])('rejects a %s request overlapping a %s one', (first, second) =>
      withRollback(async (tx) => {
        const person = await insertPerson(tx);
        await tx
          .insert(leaveRequests)
          .values(request(person.id, '2027-03-01', '2027-03-05', first));
        await expect(
          inSavepoint(tx, (sp) =>
            sp.insert(leaveRequests).values(request(person.id, '2027-03-05', '2027-03-08', second)),
          ),
        ).rejects.toMatchObject(overlapError);
      }),
    );

    it.each<Status>(['DENIED', 'CANCELLED'])(
      'allows a pending request overlapping a %s one',
      (status) =>
        withRollback(async (tx) => {
          const person = await insertPerson(tx);
          await tx
            .insert(leaveRequests)
            .values(request(person.id, '2027-03-01', '2027-03-05', status));
          await tx.insert(leaveRequests).values(request(person.id, '2027-03-02', '2027-03-04'));
        }),
    );

    it.each<Status>(['DENIED', 'CANCELLED'])('allows two %s requests that overlap', (status) =>
      withRollback(async (tx) => {
        const person = await insertPerson(tx);
        await tx
          .insert(leaveRequests)
          .values(request(person.id, '2027-03-01', '2027-03-05', status));
        await tx
          .insert(leaveRequests)
          .values(request(person.id, '2027-03-01', '2027-03-05', status));
      }),
    );

    it('treats both ends as inclusive: back-to-back is fine, sharing a day is not', () =>
      withRollback(async (tx) => {
        const person = await insertPerson(tx);
        await tx.insert(leaveRequests).values(request(person.id, '2027-03-01', '2027-03-05'));
        await tx.insert(leaveRequests).values(request(person.id, '2027-03-06', '2027-03-08'));
        await expect(
          inSavepoint(tx, (sp) =>
            sp.insert(leaveRequests).values(request(person.id, '2027-02-26', '2027-03-01')),
          ),
        ).rejects.toMatchObject(overlapError);
      }));

    // Overlap is by whole day (Design's choice): someone wanting both halves books one full day.
    it('rejects a morning-only and an afternoon-only request on the same day', () =>
      withRollback(async (tx) => {
        const person = await insertPerson(tx);
        // Ends at midday: the morning only.
        await tx.insert(leaveRequests).values({
          ...request(person.id, '2027-03-01', '2027-03-01'),
          halfDays: 1,
          endsMidday: true,
        });
        // Starts at midday: the afternoon only.
        await expect(
          inSavepoint(tx, (sp) =>
            sp.insert(leaveRequests).values({
              ...request(person.id, '2027-03-01', '2027-03-01'),
              halfDays: 1,
              startsMidday: true,
            }),
          ),
        ).rejects.toMatchObject(overlapError);
      }));

    it('rejects re-opening a cancelled request that now overlaps another', () =>
      withRollback(async (tx) => {
        const person = await insertPerson(tx);
        const [cancelled] = await tx
          .insert(leaveRequests)
          .values(request(person.id, '2027-03-01', '2027-03-05', 'CANCELLED'))
          .returning();
        assert(cancelled);
        await tx.insert(leaveRequests).values(request(person.id, '2027-03-03', '2027-03-04'));
        await expect(
          inSavepoint(tx, (sp) =>
            sp.execute(
              sql`update leave_requests set status = 'PENDING', cancelled_at = null
                  where id = ${cancelled.id}`,
            ),
          ),
        ).rejects.toMatchObject(overlapError);
      }));
  });

  it('allows two people to be out on the same days', () =>
    withRollback(async (tx) => {
      const a = await insertPerson(tx);
      const b = await insertPerson(tx);
      await tx.insert(leaveRequests).values(request(a.id, '2027-03-01', '2027-03-05', 'APPROVED'));
      await tx.insert(leaveRequests).values(request(b.id, '2027-03-01', '2027-03-05', 'APPROVED'));
    }));

  it('rejects an end date before the start date', () =>
    withRollback(async (tx) => {
      const person = await insertPerson(tx);
      await expect(
        inSavepoint(tx, (sp) =>
          sp.insert(leaveRequests).values(request(person.id, '2027-03-05', '2027-03-04')),
        ),
      ).rejects.toMatchObject({
        cause: { code: '23514', constraint: 'leave_requests_dates_check' },
      });
    }));

  it('rejects a single day that starts and ends at midday, but allows either alone', () =>
    withRollback(async (tx) => {
      const person = await insertPerson(tx);
      await expect(
        inSavepoint(tx, (sp) =>
          sp.insert(leaveRequests).values({
            ...request(person.id, '2027-03-01', '2027-03-01'),
            startsMidday: true,
            endsMidday: true,
          }),
        ),
      ).rejects.toMatchObject({
        cause: { code: '23514', constraint: 'leave_requests_midday_check' },
      });
      await tx.insert(leaveRequests).values({
        ...request(person.id, '2027-03-01', '2027-03-01'),
        halfDays: 1,
        startsMidday: true,
      });
      // Over several days, both ends may be half days.
      await tx.insert(leaveRequests).values({
        ...request(person.id, '2027-03-08', '2027-03-09'),
        startsMidday: true,
        endsMidday: true,
      });
    }));

  it('rejects a request costing no time', () =>
    withRollback(async (tx) => {
      const person = await insertPerson(tx);
      await expect(
        inSavepoint(tx, (sp) =>
          sp
            .insert(leaveRequests)
            .values({ ...request(person.id, '2027-03-06', '2027-03-07'), halfDays: 0 }),
        ),
      ).rejects.toMatchObject({
        cause: { code: '23514', constraint: 'leave_requests_half_days_check' },
      });
    }));

  // Each case changes a valid pending request; `deciderId` is the requester, as for the CEO.
  it.each<[string, string, (deciderId: string) => Partial<RequestInsert>]>([
    [
      'an approved request with no decider or decision time',
      'leave_requests_decision_check',
      () => ({ status: 'APPROVED' }),
    ],
    [
      'a denied request with no decider or decision time',
      'leave_requests_decision_check',
      () => ({ status: 'DENIED' }),
    ],
    [
      'a pending request with a decider and a decision time',
      'leave_requests_decision_check',
      (deciderId) => ({ decidedById: deciderId, decidedAt: new Date() }),
    ],
    [
      'a cancelled request without cancelled_at',
      'leave_requests_cancelled_check',
      () => ({ status: 'CANCELLED' }),
    ],
    [
      'a pending request with cancelled_at',
      'leave_requests_cancelled_check',
      () => ({ cancelledAt: new Date() }),
    ],
  ])('rejects %s', (_name, constraint, change) =>
    withRollback(async (tx) => {
      const person = await insertPerson(tx);
      await expect(
        inSavepoint(tx, (sp) =>
          sp
            .insert(leaveRequests)
            .values({ ...request(person.id, '2027-03-01', '2027-03-02'), ...change(person.id) }),
        ),
      ).rejects.toMatchObject({ cause: { code: '23514', constraint } });
    }),
  );

  // Every status, with only one of the two decision columns set.
  it.each(
    (['PENDING', 'APPROVED', 'DENIED', 'CANCELLED'] as const).flatMap((status) => [
      [status, 'decided_by_id'] as const,
      [status, 'decided_at'] as const,
    ]),
  )('rejects a %s request with only %s set', (status, only) =>
    withRollback(async (tx) => {
      const person = await insertPerson(tx);
      await expect(
        inSavepoint(tx, (sp) =>
          sp.insert(leaveRequests).values({
            ...request(person.id, '2027-03-01', '2027-03-02', status),
            decidedById: only === 'decided_by_id' ? person.id : null,
            decidedAt: only === 'decided_at' ? new Date() : null,
          }),
        ),
      ).rejects.toMatchObject({
        cause: { code: '23514', constraint: 'leave_requests_decider_check' },
      });
    }),
  );

  it('rejects a duplicate holiday date', () =>
    withRollback(async (tx) => {
      // Years past anything the seed generates, so this never meets a seeded holiday.
      await tx.insert(holidays).values({ date: '2031-07-04', name: 'Independence Day' });
      await expect(
        inSavepoint(tx, (sp) =>
          sp.insert(holidays).values({ date: '2031-07-04', name: 'Another holiday' }),
        ),
      ).rejects.toMatchObject({ cause: { code: '23505', constraint: 'holidays_date_unique' } });
    }));

  it('allows one allowance per person, type and year, and none below zero', () =>
    withRollback(async (tx) => {
      const person = await insertPerson(tx);
      const allowance = {
        employeeId: person.id,
        leaveType: 'VACATION' as const,
        year: 2027,
        allowanceHalfDays: 40,
      };
      await tx.insert(leaveAllowances).values(allowance);
      await tx.insert(leaveAllowances).values({ ...allowance, leaveType: 'SICK' });
      await expect(
        inSavepoint(tx, (sp) => sp.insert(leaveAllowances).values(allowance)),
      ).rejects.toMatchObject({
        cause: { code: '23505', constraint: 'leave_allowances_employee_type_year_key' },
      });
      await expect(
        inSavepoint(tx, (sp) =>
          sp
            .insert(leaveAllowances)
            .values({ ...allowance, leaveType: 'PERSONAL', allowanceHalfDays: -1 }),
        ),
      ).rejects.toMatchObject({
        cause: { code: '23514', constraint: 'leave_allowances_allowance_check' },
      });
    }));

  it('deleting an employee deletes their allowances and requests', () =>
    withRollback(async (tx) => {
      const person = await insertPerson(tx);
      await tx.insert(leaveAllowances).values({
        employeeId: person.id,
        leaveType: 'VACATION',
        year: 2027,
        allowanceHalfDays: 40,
      });
      await tx.insert(leaveRequests).values(request(person.id, '2027-03-01', '2027-03-02'));
      await tx.execute(sql`delete from employees where id = ${person.id}`);
      const left = await tx.execute<{ n: number }>(
        sql`select (select count(*) from leave_allowances where employee_id = ${person.id})
                 + (select count(*) from leave_requests where employee_id = ${person.id}) as n`,
      );
      expect(Number(left.rows[0]?.n)).toBe(0);
    }));
});
