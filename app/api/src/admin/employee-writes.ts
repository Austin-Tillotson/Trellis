// Creating and updating employees. No GraphQL types here; the resolvers check the viewer is an
// admin, then pass the arguments as sent.
//
// Checks run in the design's order: the employee exists (NOT_FOUND), then the input
// (BAD_USER_INPUT, each problem on its field), then the org rules (BAD_USER_INPUT on the field
// they name). The writes run in one transaction under the org lock (org-lock.ts), and the org
// rules are checked inside it, so they hold for what is committed.
//
// The manager rule is also checked before the lock, against what was committed when the request
// started. If it passed then and fails under the lock, another admin changed the reporting line
// in between: that's CONFLICT ("Reload and try again"), not a problem with this admin's choice.
import { randomUUID } from 'node:crypto';
import { and, asc, count, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import {
  departments,
  employees,
  leaveAllowances,
  leaveRequests,
  type EmployeeRow,
} from '../db/schema';
import { badUserInput, conflict, notFound, parseInput } from '../graphql/errors';
import { selfAndEveryoneBelow } from '../employees/reporting-chain';
import { allowanceRowsFor } from '../time-off/allowances';
import { yearOf } from '../time-off/company-date';
import { formatRuleDate } from '../time-off/request-input';
import { avatarColorFor } from './avatar-color';
import { employeeInputSchema, type EmployeeInput } from './employee-input';
import { lockOrg, type Tx } from './org-lock';
import { EMAIL_TAKEN, managerProblem, orgProblems, type OrgFacts } from './org-rules';

export const EMPLOYEE_NOT_FOUND = "We couldn't find that employee.";
export const ORG_CHANGED =
  'The reporting line changed while you were editing. Reload and try again.';

type Reader = Db | Tx;

/** Postgres's unique violation on the email, for the race the check above it can't see. */
export function isEmailTaken(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string; constraint?: string } }).cause;
  return cause?.code === '23505' && cause.constraint === 'employees_email_unique';
}

/** Loads an employee, active or not; with `forUpdate`, locks the row too. */
async function loadEmployee(db: Reader, id: string, forUpdate = false) {
  const query = db.select().from(employees).where(eq(employees.id, id));
  const [row] = forUpdate ? await query.for('update') : await query;
  return row ?? null;
}

/**
 * Everything the org rules need to know about a write, read through `db` (the write's
 * transaction, or the database outside it for the pre-lock manager check).
 *
 * @param existing - The employee as stored, or `null` when creating.
 */
async function loadOrgFacts(
  db: Reader,
  existing: EmployeeRow | null,
  input: EmployeeInput,
): Promise<OrgFacts> {
  const managerQuery = input.managerId
    ? db
        .select({ isActive: employees.isActive, role: employees.role })
        .from(employees)
        .where(eq(employees.id, input.managerId))
    : Promise.resolve([]);
  const inTeamQuery =
    existing && input.managerId
      ? db.execute<{ in_team: boolean }>(
          sql`select ${input.managerId}::uuid in ${selfAndEveryoneBelow(existing.id)} as in_team`,
        )
      : Promise.resolve(null);
  const reportsQuery = existing
    ? db
        .select({ n: count() })
        .from(employees)
        .where(and(eq(employees.managerId, existing.id), eq(employees.isActive, true)))
    : Promise.resolve([{ n: 0 }]);
  const leaveQuery = existing
    ? db
        .select({ start: leaveRequests.startDate })
        .from(leaveRequests)
        .where(
          and(
            eq(leaveRequests.employeeId, existing.id),
            inArray(leaveRequests.status, ['PENDING', 'APPROVED']),
          ),
        )
        .orderBy(asc(leaveRequests.startDate))
        .limit(1)
    : Promise.resolve([]);
  const departmentQuery = db
    .select({ id: departments.id })
    .from(departments)
    .where(eq(departments.id, input.departmentId));
  const emailQuery = db
    .select({ id: employees.id })
    .from(employees)
    .where(
      and(eq(employees.email, input.email), existing ? ne(employees.id, existing.id) : undefined),
    );

  const [manager, inTeam, reports, leave, department, email] = await Promise.all([
    managerQuery,
    inTeamQuery,
    reportsQuery,
    leaveQuery,
    departmentQuery,
    emailQuery,
  ]);
  return {
    existing,
    manager: manager[0] ?? null,
    managerInTeam: inTeam?.rows[0]?.in_team ?? false,
    activeReportCount: reports[0]?.n ?? 0,
    earliestLeaveStart: leave[0]?.start ?? null,
    departmentExists: department.length > 0,
    emailTaken: email.length > 0,
  };
}

/**
 * Checks the org rules inside the write's transaction, after the lock.
 *
 * @param managerOkBefore - Whether the manager rule passed before the lock.
 * @throws `CONFLICT` ({@link ORG_CHANGED}) if the manager rule passed before the lock but fails
 *   now; otherwise `BAD_USER_INPUT` with every org problem, if there are any.
 */
async function checkOrgRules(
  tx: Tx,
  existing: EmployeeRow | null,
  input: EmployeeInput,
  viewer: Pick<EmployeeRow, 'id'>,
  today: string,
  managerOkBefore: boolean,
): Promise<void> {
  const facts = await loadOrgFacts(tx, existing, input);
  const problems = orgProblems(input, facts, viewer, (iso) => formatRuleDate(iso, today));
  if (problems['managerId'] && managerOkBefore) throw conflict(ORG_CHANGED);
  const first = Object.values(problems)[0];
  if (first) throw badUserInput(first, problems);
}

/** Whether the manager rule passes against what's committed now, outside any lock. */
async function managerOkNow(db: Db, existing: EmployeeRow | null, input: EmployeeInput) {
  return managerProblem(input, await loadOrgFacts(db, existing, input)) === null;
}

/**
 * Adds the default allowances the employee doesn't have yet, for each year from their hire year
 * to next year. Never changes or deletes a row: an existing allowance (maybe adjusted) stays.
 */
export async function addMissingAllowances(
  tx: Tx,
  employeeId: string,
  hireDate: string,
  today: string,
) {
  const years: number[] = [];
  for (let year = yearOf(hireDate); year <= yearOf(today) + 1; year++) years.push(year);
  const rows = allowanceRowsFor(employeeId, years);
  if (rows.length > 0) await tx.insert(leaveAllowances).values(rows).onConflictDoNothing();
}

/** The columns an `EmployeeInput` sets. */
function columnsFor(input: EmployeeInput) {
  return {
    firstName: input.firstName,
    lastName: input.lastName,
    preferredName: input.preferredName,
    pronouns: input.pronouns,
    email: input.email,
    jobTitle: input.jobTitle,
    role: input.role,
    departmentId: input.departmentId,
    managerId: input.managerId,
    location: input.location,
    hireDate: input.hireDate,
    phone: input.phone,
  };
}

/** Runs a write, turning the email's unique violation into the same field error as the check. */
async function mappingEmailTaken<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isEmailTaken(error)) throw badUserInput(EMAIL_TAKEN, { email: EMAIL_TAKEN });
    throw error;
  }
}

/**
 * Adds an employee: a new ID, an avatar colour from the palette, no login, active, and the
 * default allowances from their hire year to next year.
 *
 * @param db - The database.
 * @param viewer - The admin adding them (already checked).
 * @param rawInput - `EmployeeInput` as the client sent it.
 * @param today - The company date, for the hire date's limit and the allowance years.
 * @returns The new employee's row.
 * @throws `BAD_USER_INPUT` for the input or org rules; `CONFLICT` if the reporting line changed
 *   under the request.
 */
export async function createEmployee(
  db: Db,
  viewer: Pick<EmployeeRow, 'id'>,
  rawInput: unknown,
  today: string,
): Promise<EmployeeRow> {
  const input = parseInput(employeeInputSchema(today), rawInput);
  const managerOkBefore = await managerOkNow(db, null, input);

  return mappingEmailTaken(() =>
    db.transaction(async (tx) => {
      await lockOrg(tx);
      await checkOrgRules(tx, null, input, viewer, today, managerOkBefore);
      const id = randomUUID();
      const [row] = await tx
        .insert(employees)
        .values({ id, ...columnsFor(input), avatarColor: avatarColorFor(id), authUsername: null })
        .returning();
      await addMissingAllowances(tx, id, input.hireDate, today);
      return row!;
    }),
  );
}

const idSchema = z.guid();

/**
 * Replaces an employee's company-owned fields with `rawInput`. A new manager takes over the
 * employee's pending requests (decided ones keep their approver). An earlier hire year adds the
 * missing allowances; none are ever deleted. Bio and skills stay the employee's own (2.1.5).
 *
 * @param db - The database.
 * @param viewer - The admin making the change (already checked).
 * @param id - The employee's ID, as the client sent it.
 * @param rawInput - `EmployeeInput` as the client sent it.
 * @param today - The company date.
 * @returns The updated row.
 * @throws `NOT_FOUND` if there's no such employee; then `BAD_USER_INPUT` for the input or the org
 *   rules; `CONFLICT` if the reporting line changed under the request.
 */
export async function updateEmployee(
  db: Db,
  viewer: Pick<EmployeeRow, 'id'>,
  id: string,
  rawInput: unknown,
  today: string,
): Promise<EmployeeRow> {
  const before = idSchema.safeParse(id).success ? await loadEmployee(db, id) : null;
  if (!before) throw notFound(EMPLOYEE_NOT_FOUND);
  const input = parseInput(employeeInputSchema(today), rawInput);
  const managerOkBefore = await managerOkNow(db, before, input);

  return mappingEmailTaken(() =>
    db.transaction(async (tx) => {
      await lockOrg(tx);
      const existing = await loadEmployee(tx, id, true);
      if (!existing) throw notFound(EMPLOYEE_NOT_FOUND);
      await checkOrgRules(tx, existing, input, viewer, today, managerOkBefore);

      const [row] = await tx
        .update(employees)
        .set(columnsFor(input))
        .where(eq(employees.id, id))
        .returning();
      if (input.managerId !== existing.managerId && input.managerId !== null) {
        // Only pending requests follow: decided ones keep who decided them, and why.
        await tx
          .update(leaveRequests)
          .set({ approverId: input.managerId })
          .where(and(eq(leaveRequests.employeeId, id), eq(leaveRequests.status, 'PENDING')));
      }
      // An earlier hire year can need allowances they never had. A later one changes nothing.
      if (yearOf(input.hireDate) < yearOf(existing.hireDate)) {
        await addMissingAllowances(tx, id, input.hireDate, today);
      }
      return row!;
    }),
  );
}
