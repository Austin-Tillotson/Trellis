import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, timestamps } from './columns';
import { employees } from './employees';

/** The kinds of leave. Names and colours live in the web app. */
export const leaveType = pgEnum('leave_type', ['VACATION', 'SICK', 'PERSONAL']);

/** Where a request stands. Only PENDING and APPROVED requests take up days. */
export const leaveStatus = pgEnum('leave_status', ['PENDING', 'APPROVED', 'DENIED', 'CANCELLED']);

/**
 * How many days of each type an employee may take in a year, in whole half-days (20 days = 40).
 * Used and pending days aren't stored: they're worked out from the requests.
 */
export const leaveAllowances = pgTable(
  'leave_allowances',
  {
    id: id(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    leaveType: leaveType('leave_type').notNull(),
    year: smallint('year').notNull(),
    allowanceHalfDays: integer('allowance_half_days').notNull(),
    ...timestamps,
  },
  (table) => [
    unique('leave_allowances_employee_type_year_key').on(
      table.employeeId,
      table.leaveType,
      table.year,
    ),
    check('leave_allowances_allowance_check', sql`${table.allowanceHalfDays} >= 0`),
  ],
);

/**
 * A request for time off, from `start_date` to `end_date` inclusive. A whole request counts
 * against the year it starts in.
 *
 * Not expressible in Drizzle, so written by hand in migration `0004_time_off`:
 * - `leave_requests_no_overlap`: an exclusion constraint (needs `btree_gist`) that stops one
 *   employee having two PENDING or APPROVED requests whose dates overlap, even when two
 *   submissions race. Overlap is by whole day: a morning-only and an afternoon-only request on
 *   the same day overlap (book one full day instead).
 * - `leave_requests_dates_idx`: a GiST index on the approved date ranges, for "who's out".
 */
export const leaveRequests = pgTable(
  'leave_requests',
  {
    id: id(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    leaveType: leaveType('leave_type').notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    startsMidday: boolean('starts_midday').notNull().default(false), // first day: afternoon only
    endsMidday: boolean('ends_midday').notNull().default(false), // last day: morning only
    halfDays: integer('half_days').notNull(), // working half-days, worked out at submit time
    note: text('note'),
    status: leaveStatus('status').notNull().default('PENDING'),
    // The requester's manager at submit time. Null when it was approved automatically (the CEO).
    approverId: uuid('approver_id').references(() => employees.id),
    decidedById: uuid('decided_by_id').references(() => employees.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNote: text('decision_note'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index('leave_requests_employee_start_idx').on(table.employeeId, table.startDate),
    // The approvals queue and the nav badge: pending requests waiting on one approver.
    index('leave_requests_approver_pending_idx')
      .on(table.approverId)
      .where(sql`${table.status} = 'PENDING'`),
    check('leave_requests_half_days_check', sql`${table.halfDays} > 0`),
    check('leave_requests_dates_check', sql`${table.endDate} >= ${table.startDate}`),
    // A single day that starts and ends at midday would be no time at all.
    check(
      'leave_requests_midday_check',
      sql`NOT (${table.startDate} = ${table.endDate} AND ${table.startsMidday} AND ${table.endsMidday})`,
    ),
    // Who decided and when are set together or not at all...
    check(
      'leave_requests_decider_check',
      sql`(${table.decidedAt} IS NULL) = (${table.decidedById} IS NULL)`,
    ),
    // ...and approved and denied requests always have them; nothing else does.
    check(
      'leave_requests_decision_check',
      sql`(${table.status} IN ('APPROVED', 'DENIED')) = (${table.decidedAt} IS NOT NULL AND ${table.decidedById} IS NOT NULL)`,
    ),
    check(
      'leave_requests_cancelled_check',
      sql`(${table.status} = 'CANCELLED') = (${table.cancelledAt} IS NOT NULL)`,
    ),
  ],
);

/** Company holidays: days that aren't counted when working out what a request costs. */
export const holidays = pgTable('holidays', {
  id: id(),
  date: date('date').notNull().unique(),
  name: text('name').notNull(),
  ...timestamps,
});

export type LeaveAllowanceRow = typeof leaveAllowances.$inferSelect;
export type LeaveRequestRow = typeof leaveRequests.$inferSelect;
export type HolidayRow = typeof holidays.$inferSelect;
