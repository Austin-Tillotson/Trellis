// balancesFor against Postgres. The seeded leave is placed relative to the day the tests run
// (global setup seeds with today's date), so expected numbers are worked out here from the same
// seed builders for today, never written as fixed dates. Writes happen in rolled-back transactions.
import assert from 'node:assert';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { config } from '../config';
import { getDb, type Db } from '../db/client';
import { leaveAllowances, leaveRequests } from '../db/schema';
import {
  buildAllowanceRows,
  buildHolidayRows,
  buildLeaveRequestRows,
  seedId,
  seedYears,
} from '../db/seed/build';
import { seedEmployees } from '../db/seed/data/employees';
import { seedHolidayRules } from '../db/seed/data/holidays';
import { seedLeaveStories } from '../db/seed/data/time-off';
import { balancesFor, balancesArgsSchema } from './balances';
import { today, yearOf } from './company-date';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function withRollback(body: (tx: Tx) => Promise<void>): Promise<void> {
  await expect(
    getDb().transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

/** The seeded requests for today, as the seed built them. */
function seededRequests() {
  const day = today();
  const years = seedYears(day);
  const holidays = buildHolidayRows(seedHolidayRules, years);
  return buildLeaveRequestRows(seedLeaveStories, seedEmployees, {
    today: day,
    holidayDates: new Set(holidays.map((row) => row.date)),
    allowances: buildAllowanceRows(seedEmployees, years),
  });
}

/** Days of `status` in `type` for one employee, from requests starting in `year`. */
function seededDays(employee: string, type: string, status: string, year: number): number {
  const halfDays = seededRequests()
    .filter(
      (row) =>
        row.employeeId === seedId('employee', employee) &&
        row.leaveType === type &&
        row.status === status &&
        yearOf(row.startDate) === year,
    )
    .reduce((sum, row) => sum + row.halfDays, 0);
  return halfDays / 2;
}

const sam = seedId('employee', 'sam');

describe.runIf(config.DATABASE_URL)('balancesFor (integration)', () => {
  it.each(seedYears(today()))("gives Sam's balances for %i, matching the seed", async (year) => {
    const balances = await balancesFor(getDb(), sam, year);
    expect(balances.map((b) => b.type)).toEqual(['VACATION', 'SICK', 'PERSONAL']);
    const allowances = { VACATION: 20, SICK: 8, PERSONAL: 4 };
    for (const balance of balances) {
      expect(balance).toEqual({
        type: balance.type,
        year,
        allowance: allowances[balance.type],
        used: seededDays('sam', balance.type, 'APPROVED', year),
        pending: seededDays('sam', balance.type, 'PENDING', year),
        remaining: balance.allowance - balance.used - balance.pending,
      });
    }
  });

  it('counts approved as used and pending as pending, in half days, by the year a request starts', () =>
    withRollback(async (tx) => {
      // A year with no seeded leave, so only these rows count.
      const year = yearOf(today()) - 1;
      await tx.delete(leaveRequests).where(eq(leaveRequests.employeeId, sam));
      const base = { employeeId: sam, leaveType: 'PERSONAL' as const, halfDays: 3 };
      const decided = { decidedById: sam, decidedAt: new Date() };
      await tx.insert(leaveRequests).values([
        {
          ...base,
          startDate: `${year}-03-01`,
          endDate: `${year}-03-02`,
          status: 'APPROVED',
          ...decided,
        },
        { ...base, startDate: `${year}-04-01`, endDate: `${year}-04-02`, halfDays: 1 },
        // Doesn't count: denied, cancelled, or starting in another year.
        {
          ...base,
          startDate: `${year}-05-01`,
          endDate: `${year}-05-02`,
          status: 'DENIED',
          ...decided,
        },
        {
          ...base,
          startDate: `${year}-06-01`,
          endDate: `${year}-06-02`,
          status: 'CANCELLED',
          cancelledAt: new Date(),
        },
        { ...base, startDate: `${year - 1}-12-31`, endDate: `${year}-01-04` },
      ]);
      // Starts on Dec 31 this year and ends next year: it counts against this year only.
      await tx.insert(leaveRequests).values({
        ...base,
        leaveType: 'SICK',
        startDate: `${year}-12-31`,
        endDate: `${year + 1}-01-04`,
        halfDays: 4,
      });

      const balances = await balancesFor(tx, sam, year);
      expect(balances).toEqual([
        { type: 'VACATION', year, allowance: 20, used: 0, pending: 0, remaining: 20 },
        { type: 'SICK', year, allowance: 8, used: 0, pending: 2, remaining: 6 },
        { type: 'PERSONAL', year, allowance: 4, used: 1.5, pending: 0.5, remaining: 2 },
      ]);
      const next = await balancesFor(tx, sam, year + 1);
      expect(next.find((b) => b.type === 'SICK')?.pending).toBe(0);
    }));

  it('reports 0 for everything when a type has no allowance', () =>
    withRollback(async (tx) => {
      const year = yearOf(today());
      await tx
        .delete(leaveAllowances)
        .where(
          and(
            eq(leaveAllowances.employeeId, sam),
            eq(leaveAllowances.year, year),
            eq(leaveAllowances.leaveType, 'VACATION'),
          ),
        );
      const [vacation] = await balancesFor(tx, sam, year);
      expect(vacation).toEqual({
        type: 'VACATION',
        year,
        allowance: 0,
        used: 0,
        pending: 0,
        remaining: 0,
      });
    }));

  it('reports zeros for a year with no allowances at all', async () => {
    const balances = await balancesFor(getDb(), sam, 2090);
    expect(balances.every((b) => b.allowance === 0 && b.remaining === 0)).toBe(true);
  });

  it('is one query', async () => {
    const db = getDb();
    const execute = vi.spyOn(db, 'execute');
    try {
      await balancesFor(db, sam, yearOf(today()));
      expect(execute).toHaveBeenCalledTimes(1);
    } finally {
      execute.mockRestore();
    }
  });
});

describe('balancesArgsSchema', () => {
  it('defaults to this company year', () => {
    expect(balancesArgsSchema.parse({})).toEqual({ year: yearOf(today()) });
    expect(balancesArgsSchema.parse({ year: null })).toEqual({ year: yearOf(today()) });
    expect(balancesArgsSchema.parse({ year: 2027 })).toEqual({ year: 2027 });
  });

  it.each([1999, 2101])('rejects the year %i', (year) => {
    const result = balancesArgsSchema.safeParse({ year });
    assert(!result.success);
    expect(result.error.issues[0]?.message).toBe('Pick a year from 2000 to 2100.');
  });
});
