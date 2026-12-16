// Absences: someone's approved time away, without the leave type, which is private to the
// employee, their approver and admins. The queries here select only the columns an `Absence` has,
// so the type can't leak through it.
import { and, asc, eq, gt, gte, inArray, lte, ne, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { employees, leaveRequests, type EmployeeRow } from '../db/schema';
import { daysBetween } from './company-date';

/** An approved request, as coworkers may see it: when, but not why. */
export type AbsenceRow = {
  id: string;
  employeeId: string;
  startDate: string;
  endDate: string;
  startsMidday: boolean;
  endsMidday: boolean;
};

/** The columns of an absence. Never add `leaveType` or `note`. */
const absenceColumns = {
  id: leaveRequests.id,
  employeeId: leaveRequests.employeeId,
  startDate: leaveRequests.startDate,
  endDate: leaveRequests.endDate,
  startsMidday: leaveRequests.startsMidday,
  endsMidday: leaveRequests.endsMidday,
};

/**
 * Approved absences of an employee's teammates (active people with the same manager, not the
 * employee) that share a day with the range, sorted by start date, then last and first name.
 * Someone with no manager (the CEO) has no teammates.
 *
 * @param db - The database.
 * @param employee - Whose teammates: their ID and manager.
 * @param from - ISO date of the range's first day.
 * @param to - ISO date of its last day, on or after `from`.
 */
export async function teammateAbsences(
  db: Db,
  employee: { id: string; managerId: string | null },
  from: string,
  to: string,
): Promise<AbsenceRow[]> {
  if (employee.managerId === null) return [];
  return db
    .select(absenceColumns)
    .from(leaveRequests)
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .where(
      and(
        eq(employees.managerId, employee.managerId),
        eq(employees.isActive, true),
        ne(employees.id, employee.id),
        eq(leaveRequests.status, 'APPROVED'),
        lte(leaveRequests.startDate, to),
        gte(leaveRequests.endDate, from),
      ),
    )
    .orderBy(
      asc(leaveRequests.startDate),
      asc(employees.lastName),
      asc(employees.firstName),
      asc(leaveRequests.id),
    );
}

/** The longest range `whosOut` answers, in days. */
export const MAX_WHOS_OUT_DAYS = 62;

export type AbsenceScope = 'MY_TEAM' | 'DEPARTMENT' | 'COMPANY';

/** `whosOut` arguments: the `Date` scalar checked the dates; this checks the range, on `to`. */
export const whosOutArgsSchema = z
  .object({
    from: z.string(),
    to: z.string(),
    scope: z
      .enum(['MY_TEAM', 'DEPARTMENT', 'COMPANY'])
      .nullish()
      .transform((scope) => scope ?? 'COMPANY'),
  })
  .superRefine(({ from, to }, ctx) => {
    const days = daysBetween(from, to);
    if (days < 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: "The end date can't be before the start date.",
      });
    } else if (days > MAX_WHOS_OUT_DAYS) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: `Ask for at most ${MAX_WHOS_OUT_DAYS} days at a time.`,
      });
    }
  });

/**
 * Who a scope covers, as a condition on `employees`. The viewer is in every scope.
 *
 * - `MY_TEAM`: the viewer, everyone with the viewer's manager, and the viewer's own reports.
 * - `DEPARTMENT`: the viewer's department.
 * - `COMPANY`: everyone.
 */
function scopeCondition(
  viewer: Pick<EmployeeRow, 'id' | 'managerId' | 'departmentId'>,
  scope: AbsenceScope,
): SQL | undefined {
  if (scope === 'DEPARTMENT') return eq(employees.departmentId, viewer.departmentId);
  if (scope === 'COMPANY') return undefined;
  return or(
    eq(employees.id, viewer.id),
    eq(employees.managerId, viewer.id),
    ...(viewer.managerId ? [eq(employees.managerId, viewer.managerId)] : []),
  );
}

/**
 * Approved absences of active employees in a scope that share a day with the range, sorted by
 * start date, then last and first name. Pending requests never appear.
 *
 * @param db - The database.
 * @param viewer - Who is asking; the scope is relative to them.
 * @param from - ISO date of the first day.
 * @param to - ISO date of the last day.
 * @param scope - Whose absences.
 */
export function whosOut(
  db: Db,
  viewer: Pick<EmployeeRow, 'id' | 'managerId' | 'departmentId'>,
  from: string,
  to: string,
  scope: AbsenceScope,
): Promise<AbsenceRow[]> {
  return db
    .select(absenceColumns)
    .from(leaveRequests)
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .where(
      and(
        eq(employees.isActive, true),
        eq(leaveRequests.status, 'APPROVED'),
        lte(leaveRequests.startDate, to),
        gte(leaveRequests.endDate, from),
        scopeCondition(viewer, scope),
      ),
    )
    .orderBy(
      asc(leaveRequests.startDate),
      asc(employees.lastName),
      asc(employees.firstName),
      asc(leaveRequests.id),
    );
}

/**
 * Each employee's approved absence covering `today`, or `null`; in the order of `employeeIds`.
 * One query for all of them. Approved leave can't overlap, so there's at most one each.
 */
export async function currentAbsences(
  db: Db,
  employeeIds: readonly string[],
  today: string,
): Promise<(AbsenceRow | null)[]> {
  const rows = await db
    .select(absenceColumns)
    .from(leaveRequests)
    .where(
      and(
        inArray(leaveRequests.employeeId, [...employeeIds]),
        eq(leaveRequests.status, 'APPROVED'),
        lte(leaveRequests.startDate, today),
        gte(leaveRequests.endDate, today),
      ),
    );
  const byEmployee = new Map(rows.map((row) => [row.employeeId, row]));
  return employeeIds.map((id) => byEmployee.get(id) ?? null);
}

/**
 * Each employee's next approved absence starting after `today` (the earliest), or `null`; in the
 * order of `employeeIds`. One query for all of them (`DISTINCT ON` the employee).
 */
export async function nextAbsences(
  db: Db,
  employeeIds: readonly string[],
  today: string,
): Promise<(AbsenceRow | null)[]> {
  const rows = await db
    .selectDistinctOn([leaveRequests.employeeId], absenceColumns)
    .from(leaveRequests)
    .where(
      and(
        inArray(leaveRequests.employeeId, [...employeeIds]),
        eq(leaveRequests.status, 'APPROVED'),
        gt(leaveRequests.startDate, today),
      ),
    )
    .orderBy(leaveRequests.employeeId, asc(leaveRequests.startDate));
  const byEmployee = new Map(rows.map((row) => [row.employeeId, row]));
  return employeeIds.map((id) => byEmployee.get(id) ?? null);
}
