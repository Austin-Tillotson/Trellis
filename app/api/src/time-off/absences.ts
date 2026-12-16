// Absences: someone's approved time away, without the leave type, which is private to the
// employee, their approver and admins. The queries here select only the columns an `Absence` has,
// so the type can't leak through it. 2.3.6 adds who's out and the current absence.
import { and, asc, eq, gte, lte, ne } from 'drizzle-orm';
import type { Db } from '../db/client';
import { employees, leaveRequests } from '../db/schema';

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
