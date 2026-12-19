// An employee's own time off requests: checking a request (the preview and the mutation share
// `evaluateRequest`, so they always agree), submitting it, cancelling it and listing them.
// Every function takes the employee's ID from the caller (the resolver passes the viewer's), so
// there is no way to act for someone else.
import { and, asc, desc, eq, gte, inArray, lt, lte } from 'drizzle-orm';
import { z } from 'zod';
import { lockOrgShared } from '../admin/org-lock';
import type { Db } from '../db/client';
import {
  employees,
  leaveAllowances,
  leaveRequests,
  type HolidayRow,
  type LeaveRequestRow,
} from '../db/schema';
import { badUserInput, conflict, notFound, type FieldErrors } from '../graphql/errors';
import { balancesFor } from './balances';
import { yearOf } from './company-date';
import { isOverlapViolation } from './errors';
import {
  costProblems,
  dateProblems,
  datesUsable,
  noteProblems,
  OVERLAP_PROBLEM,
  type Overlap,
  type RequestInput,
} from './request-input';
import { countHalfDays } from './working-days';

/** The database or a transaction: everything here runs in either. */
type Executor = Pick<Db, 'select' | 'execute'>;

/** Company holidays from `from` to `to`, inclusive. The resolvers pass the request's loader. */
export type LoadHolidays = (from: string, to: string) => Promise<HolidayRow[]>;

/** What a request would cost and whether it's allowed. */
export type RequestEvaluation = {
  /** Working half-days; 0 when the dates are too wrong to count. */
  halfDays: number;
  /** The holidays inside the range, which aren't counted. */
  holidays: HolidayRow[];
  /** Half-days of this type left in the year the request starts in, after this request. */
  remainingAfterHalfDays: number;
  /** Every rule the request breaks, as field → message. Empty means it can be submitted. */
  problems: FieldErrors;
};

/**
 * A preview: the evaluation, the manager it would wait on (`null`: approved automatically), and
 * the range to look up teammates' absences in (`null` when the dates are invalid).
 */
export type RequestPreview = RequestEvaluation & {
  approverId: string | null;
  range: { from: string; to: string } | null;
};

/**
 * The earliest of an employee's pending or approved requests that shares a day with the range.
 * Compared by whole day, as the exclusion constraint compares them: two halves of one day
 * overlap.
 */
async function findOverlap(
  db: Executor,
  employeeId: string,
  input: RequestInput,
): Promise<Overlap | null> {
  const [row] = await db
    .select({
      startDate: leaveRequests.startDate,
      endDate: leaveRequests.endDate,
      type: leaveRequests.leaveType,
      status: leaveRequests.status,
    })
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.employeeId, employeeId),
        inArray(leaveRequests.status, ['PENDING', 'APPROVED']),
        lte(leaveRequests.startDate, input.endDate),
        gte(leaveRequests.endDate, input.startDate),
      ),
    )
    .orderBy(asc(leaveRequests.startDate))
    .limit(1);
  return row ?? null;
}

/**
 * Checks a request against every rule: the dates (order, how early and late, length, midday
 * flags) and the note first; then, if the dates are usable, the cost, overlaps with the
 * employee's own leave, and the balance for the year it starts in. A field shows at most one
 * problem, and the rules that depend on the dates are skipped when the dates are wrong, so a bad
 * date gives one problem rather than a cascade.
 *
 * @param db - The database, or the submit transaction (which has locked the allowance row).
 * @param employeeId - Whose request it is.
 * @param input - From `requestInputSchema`.
 * @param today - The company date.
 * @param loadHolidays - Loads the holidays the range covers; only called when the dates are usable.
 */
export async function evaluateRequest(
  db: Executor,
  employeeId: string,
  input: RequestInput,
  today: string,
  loadHolidays: LoadHolidays,
): Promise<RequestEvaluation> {
  const problems: FieldErrors = { ...dateProblems(input, today), ...noteProblems(input) };
  const balances = await balancesFor(db, employeeId, yearOf(input.startDate));
  const remaining = (balances.find((b) => b.type === input.type)?.remaining ?? 0) * 2;

  if (!datesUsable(problems)) {
    return { halfDays: 0, holidays: [], remainingAfterHalfDays: remaining, problems };
  }

  const holidays = await loadHolidays(input.startDate, input.endDate);
  const { halfDays } = countHalfDays(input, new Set(holidays.map((h) => h.date)));
  const overlap = await findOverlap(db, employeeId, input);
  Object.assign(
    problems,
    costProblems(input, { halfDays, overlap, remainingHalfDays: remaining }, today),
  );
  return { halfDays, holidays, remainingAfterHalfDays: remaining - halfDays, problems };
}

/** The `BAD_USER_INPUT` error for a request's problems: the first one is the message. */
function problemsError(problems: FieldErrors) {
  return badUserInput(Object.values(problems)[0] ?? 'Check the request.', problems);
}

/**
 * Submits a request, in one transaction:
 *
 * 1. Locks the employee's allowance row for this type and year (`SELECT ... FOR UPDATE`), so two
 *    submissions charging the same balance run one after the other, and the second sees the
 *    first. (With no allowance row there is nothing to charge, and the balance rule fails.)
 * 2. Checks every rule again, with {@link evaluateRequest}.
 * 3. Inserts the request with its half-days, waiting on the employee's current manager.
 * 4. With no manager (the CEO), inserts it as approved, decided by the employee, now.
 *
 * Two submissions of different types don't share a lock; if they overlap, the exclusion
 * constraint keeps the first and the second gets the overlap field error.
 *
 * @param db - The database.
 * @param employeeId - Whose request. Always the signed-in employee's ID.
 * @param input - From `requestInputSchema`.
 * @param today - The company date.
 * @param loadHolidays - Loads the holidays the range covers.
 * @returns The new request's row.
 * @throws `BAD_USER_INPUT` with `fieldErrors` when a rule fails; nothing is saved.
 */
export async function submitRequest(
  db: Db,
  employeeId: string,
  input: RequestInput,
  today: string,
  loadHolidays: LoadHolidays,
): Promise<LeaveRequestRow> {
  try {
    return await db.transaction(async (tx) => {
      // Shared with other submits; waits only for an admin's org change (2.5.3), so the approver
      // read below is the manager before or after that change, never in between.
      await lockOrgShared(tx);
      await tx
        .select({ id: leaveAllowances.id })
        .from(leaveAllowances)
        .where(
          and(
            eq(leaveAllowances.employeeId, employeeId),
            eq(leaveAllowances.leaveType, input.type),
            eq(leaveAllowances.year, yearOf(input.startDate)),
          ),
        )
        .for('update');

      const { halfDays, problems } = await evaluateRequest(
        tx,
        employeeId,
        input,
        today,
        loadHolidays,
      );
      if (Object.keys(problems).length > 0) throw problemsError(problems);

      const [employee] = await tx
        .select({ managerId: employees.managerId })
        .from(employees)
        .where(eq(employees.id, employeeId));
      if (!employee) throw new Error(`Employee ${employeeId} not found`);
      const automatic = employee.managerId === null;
      const now = new Date();

      const [row] = await tx
        .insert(leaveRequests)
        .values({
          employeeId,
          leaveType: input.type,
          startDate: input.startDate,
          endDate: input.endDate,
          startsMidday: input.startsMidday,
          endsMidday: input.endsMidday,
          halfDays,
          note: input.note,
          approverId: employee.managerId,
          ...(automatic
            ? { status: 'APPROVED' as const, decidedById: employeeId, decidedAt: now }
            : {}),
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return row!;
    });
  } catch (error) {
    if (isOverlapViolation(error)) throw problemsError(OVERLAP_PROBLEM);
    throw error;
  }
}

const requestIdSchema = z.guid();

/**
 * Cancels one of the employee's own pending requests, in one atomic update, so it can't race a
 * decision: whichever lands first wins, and the other finds the request no longer pending.
 *
 * @param db - The database.
 * @param employeeId - Whose request. Always the signed-in employee's ID.
 * @param id - The request's ID, as the client sent it.
 * @returns The cancelled request's row.
 * @throws `NOT_FOUND` if there's no such request of the employee's (someone else's request is
 *   "not found" too, so the error doesn't reveal it exists); `CONFLICT` if it's no longer pending.
 */
export async function cancelRequest(
  db: Db,
  employeeId: string,
  id: string,
): Promise<LeaveRequestRow> {
  const missing = () => notFound("We couldn't find that request.");
  // Not a UUID: Postgres would reject the query, and no request can have that ID anyway.
  if (!requestIdSchema.safeParse(id).success) throw missing();

  const mine = and(eq(leaveRequests.id, id), eq(leaveRequests.employeeId, employeeId));
  const now = new Date();
  const [row] = await db
    .update(leaveRequests)
    .set({ status: 'CANCELLED', cancelledAt: now, updatedAt: now })
    .where(and(mine, eq(leaveRequests.status, 'PENDING')))
    .returning();
  if (row) return row;

  const [current] = await db
    .select({ status: leaveRequests.status })
    .from(leaveRequests)
    .where(mine);
  if (!current) throw missing();
  throw conflict(
    current.status === 'CANCELLED'
      ? 'This request has already been cancelled.'
      : 'This request has already been decided.',
  );
}

export type RequestsWhen = 'UPCOMING' | 'PAST' | 'ALL';

/**
 * The employee's requests, in every status.
 *
 * - `UPCOMING`: ending today or later, soonest first.
 * - `PAST`: ended before today, newest first.
 * - `ALL`: newest first.
 *
 * Ties are broken by when they were submitted, then ID, so the order is stable.
 */
export function listRequests(
  db: Db,
  employeeId: string,
  when: RequestsWhen,
  today: string,
): Promise<LeaveRequestRow[]> {
  const own = eq(leaveRequests.employeeId, employeeId);
  const query = db.select().from(leaveRequests);
  if (when === 'UPCOMING') {
    return query
      .where(and(own, gte(leaveRequests.endDate, today)))
      .orderBy(asc(leaveRequests.startDate), asc(leaveRequests.createdAt), asc(leaveRequests.id));
  }
  return query
    .where(when === 'PAST' ? and(own, lt(leaveRequests.endDate, today)) : own)
    .orderBy(desc(leaveRequests.startDate), desc(leaveRequests.createdAt), desc(leaveRequests.id));
}
