// The yearly leave allowances everyone gets, in one place: the seed gives them to the demo
// company, and Admin (2.5) gives them to the people it adds. Prorating is V1 (features 8.4).
import type { leaveAllowances } from '../db/schema';
import { LEAVE_TYPES, type LeaveTypeName } from './request-input';

/** Days a year for every employee, by type. */
export const DEFAULT_ALLOWANCE_DAYS: Readonly<Record<LeaveTypeName, number>> = {
  VACATION: 20,
  SICK: 8,
  PERSONAL: 4,
};

/** One allowance row, ready to insert. The caller picks the ID (the seed uses stable ones). */
export type AllowanceRow = Pick<
  typeof leaveAllowances.$inferInsert,
  'employeeId' | 'leaveType' | 'year' | 'allowanceHalfDays'
>;

/**
 * The default allowance rows for one employee: one per leave type for each year, in half-days
 * ({@link DEFAULT_ALLOWANCE_DAYS} × 2), in the order of `years` and then {@link LEAVE_TYPES}.
 *
 * @param employeeId - Whose allowances they are.
 * @param years - The calendar years to cover.
 */
export function allowanceRowsFor(employeeId: string, years: readonly number[]): AllowanceRow[] {
  return years.flatMap((year) =>
    LEAVE_TYPES.map((leaveType) => ({
      employeeId,
      leaveType,
      year,
      allowanceHalfDays: DEFAULT_ALLOWANCE_DAYS[leaveType] * 2,
    })),
  );
}
