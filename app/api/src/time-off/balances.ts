// Leave balances: what someone is allowed, has used and has pending, per type and year. Used and
// pending are never stored; they're summed from the requests each time, so a balance can't drift
// from the requests behind it.
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { leaveAllowances, leaveRequests, leaveType } from '../db/schema';
import type { LeaveType } from '../generated/resolvers-types';
import { today, yearOf } from './company-date';

/** The earliest and latest years anyone may ask about; well beyond any allowance. */
export const MIN_BALANCE_YEAR = 2000;
export const MAX_BALANCE_YEAR = 2100;

/** `myLeaveBalances` arguments. A missing or null year means this (company) year. */
export const balancesArgsSchema = z.object({
  year: z
    .number()
    .int()
    .min(MIN_BALANCE_YEAR, `Pick a year from ${MIN_BALANCE_YEAR} to ${MAX_BALANCE_YEAR}.`)
    .max(MAX_BALANCE_YEAR, `Pick a year from ${MIN_BALANCE_YEAR} to ${MAX_BALANCE_YEAR}.`)
    .nullish()
    .transform((year) => year ?? yearOf(today())),
});

/** One type's balance for one year, in days (steps of 0.5). */
export type LeaveBalance = {
  type: LeaveType;
  year: number;
  allowance: number;
  used: number;
  pending: number;
  /** `allowance - used - pending`: what a new request may spend. */
  remaining: number;
};

/**
 * An employee's balance for each leave type in `year`, in the enum's order (VACATION, SICK,
 * PERSONAL). One query: every type, joined to its allowance, with the pending and approved
 * half-days of requests starting that year (a request counts against the year it starts in).
 * Denied and cancelled requests don't count.
 *
 * A type with no allowance row reports 0 for everything. Requests can't exist without one: the
 * request rules (2.3.4) check the balance first.
 *
 * @param db - The database, or a transaction.
 * @param employeeId - Whose balances.
 * @param year - Which year, e.g. 2026.
 */
export async function balancesFor(
  db: Pick<Db, 'execute'>,
  employeeId: string,
  year: number,
): Promise<LeaveBalance[]> {
  const result = await db.execute<{
    type: LeaveType;
    allowance: number | null;
    used: number;
    pending: number;
  }>(sql`
    select t.type,
           a.allowance_half_days as allowance,
           coalesce(sum(r.half_days) filter (where r.status = 'APPROVED'), 0)::int as used,
           coalesce(sum(r.half_days) filter (where r.status = 'PENDING'), 0)::int as pending
    from unnest(enum_range(null::${leaveType})) with ordinality as t(type, position)
    left join ${leaveAllowances} a
      on a.employee_id = ${employeeId} and a.leave_type = t.type and a.year = ${year}
    left join ${leaveRequests} r
      on r.employee_id = ${employeeId}
     and r.leave_type = t.type
     and r.status in ('PENDING', 'APPROVED')
     and r.start_date >= make_date(${year}, 1, 1)
     and r.start_date < make_date(${year} + 1, 1, 1)
    group by t.type, t.position, a.allowance_half_days
    order by t.position`);

  return result.rows.map((row) => {
    if (row.allowance === null) {
      return { type: row.type, year, allowance: 0, used: 0, pending: 0, remaining: 0 };
    }
    return {
      type: row.type,
      year,
      allowance: row.allowance / 2,
      used: row.used / 2,
      pending: row.pending / 2,
      remaining: (row.allowance - row.used - row.pending) / 2,
    };
  });
}
