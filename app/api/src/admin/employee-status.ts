// Deactivating and reactivating employees, and the preview of what deactivating changes (2.5.4).
// No GraphQL types here; the resolvers check the viewer is an admin, then pass the arguments as
// sent.
//
// Checks run in the design's order: the employee exists (NOT_FOUND), then who they are
// (FORBIDDEN: yourself, a demo account, the head of the company), then their status (CONFLICT),
// then the chosen manager (BAD_USER_INPUT). The writes run in one transaction under the org lock
// (org-lock.ts), and the status and manager are checked again inside it, on the locked row.
//
// The preview and the mutation share the queries below, so the dialog's numbers are what happens.
import { and, asc, count, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { employees, leaveRequests, type EmployeeRow } from '../db/schema';
import { badUserInput, conflict, forbidden, notFound } from '../graphql/errors';
import { selfAndEveryoneBelow } from '../employees/reporting-chain';
import { addMissingAllowances, EMPLOYEE_NOT_FOUND, ORG_CHANGED } from './employee-writes';
import { lockOrg, type Tx } from './org-lock';
import { MANAGER_OUTSIDE_TEAM } from './org-rules';
import {
  canManage,
  CHOOSE_REASSIGN_TARGET,
  deactivationRefusal,
  reactivationManagerProblem,
  reactivationRefusal,
  type Refusal,
} from './status-rules';

type Reader = Db | Tx;

const idSchema = z.guid();

/** The employee, active or not, or NOT_FOUND (a malformed ID is just not found). */
async function findEmployee(db: Reader, id: string, forUpdate = false): Promise<EmployeeRow> {
  if (!idSchema.safeParse(id).success) throw notFound(EMPLOYEE_NOT_FOUND);
  const query = db.select().from(employees).where(eq(employees.id, id));
  const [row] = forUpdate ? await query.for('update') : await query;
  if (!row) throw notFound(EMPLOYEE_NOT_FOUND);
  return row;
}

function refuse(refusal: Refusal | null): void {
  if (refusal?.code === 'FORBIDDEN') throw forbidden(refusal.message);
  if (refusal) throw conflict(refusal.message);
}

// ── The shared queries ──────────────────────────────────────────────────────────────────────

/** The employee's active direct reports, in directory order. */
function activeDirectReports(db: Reader, employeeId: string) {
  return db
    .select()
    .from(employees)
    .where(and(eq(employees.managerId, employeeId), eq(employees.isActive, true)))
    .orderBy(asc(employees.lastName), asc(employees.firstName), asc(employees.id));
}

/** The employee's own pending requests: deactivating cancels them. */
const ownPending = (employeeId: string) =>
  and(eq(leaveRequests.employeeId, employeeId), eq(leaveRequests.status, 'PENDING'));

/**
 * Every pending request waiting on the employee: they move to each requester's manager. After
 * 2.5.3 these are their reports' requests; any stray one is covered too.
 */
const waitingOn = (employeeId: string) =>
  and(eq(leaveRequests.approverId, employeeId), eq(leaveRequests.status, 'PENDING'));

/** The employee's approved time off starting after today: it stays. */
const upcomingApproved = (employeeId: string, today: string) =>
  and(
    eq(leaveRequests.employeeId, employeeId),
    eq(leaveRequests.status, 'APPROVED'),
    gt(leaveRequests.startDate, today),
  );

async function countRequests(db: Reader, where: ReturnType<typeof and>): Promise<number> {
  const [row] = await db.select({ n: count() }).from(leaveRequests).where(where);
  return row?.n ?? 0;
}

/** What deactivating someone would change, as `DeactivationImpact` shows it. */
export type DeactivationImpactRow = {
  activeDirectReports: EmployeeRow[];
  pendingRequestCount: number;
  waitingOnThemCount: number;
  upcomingApprovedCount: number;
};

/**
 * What deactivating the employee would change, from the same queries the mutation runs.
 *
 * @param db - The database.
 * @param id - The employee's ID, as the client sent it.
 * @param today - The company date, for "after today".
 * @throws `NOT_FOUND` if there's no such employee.
 */
export async function deactivationImpact(
  db: Db,
  id: string,
  today: string,
): Promise<DeactivationImpactRow> {
  const employee = await findEmployee(db, id);
  const [reports, pending, waiting, upcoming] = await Promise.all([
    activeDirectReports(db, employee.id),
    countRequests(db, ownPending(employee.id)),
    countRequests(db, waitingOn(employee.id)),
    countRequests(db, upcomingApproved(employee.id, today)),
  ]);
  return {
    activeDirectReports: reports,
    pendingRequestCount: pending,
    waitingOnThemCount: waiting,
    upcomingApprovedCount: upcoming,
  };
}

// ── The chosen manager ──────────────────────────────────────────────────────────────────────

/**
 * What the 2.5.3 manager rule needs to know about `managerId` taking people from `employeeId`'s
 * position: the manager as stored, and whether they're the employee or anyone below them.
 */
async function managerFacts(db: Reader, employeeId: string, managerId: string) {
  if (!idSchema.safeParse(managerId).success) return { manager: null, inTeam: false };
  const [manager, inTeam] = await Promise.all([
    db
      .select({ isActive: employees.isActive, role: employees.role })
      .from(employees)
      .where(eq(employees.id, managerId)),
    db.execute<{ in_team: boolean }>(
      sql`select ${managerId}::uuid in ${selfAndEveryoneBelow(employeeId)} as in_team`,
    ),
  ]);
  return { manager: manager[0] ?? null, inTeam: inTeam.rows[0]?.in_team ?? false };
}

/**
 * Checks a chosen manager under the lock, as 2.5.3 does: `CONFLICT` if it passed before the lock
 * (`okBefore`) and fails now, otherwise `BAD_USER_INPUT` on `field` if it fails.
 */
function checkUnderLock(problem: string | null, okBefore: boolean, field: string): void {
  if (problem === null) return;
  if (okBefore) throw conflict(ORG_CHANGED);
  throw badUserInput(problem, { [field]: problem });
}

// ── Deactivate ──────────────────────────────────────────────────────────────────────────────

/**
 * The problem with `targetId` as the new manager of `employeeId`'s reports, or `null` if it's
 * fine: present, and an active manager or admin outside the employee's team.
 */
async function reassignProblem(
  db: Reader,
  employeeId: string,
  targetId: string | null,
): Promise<string | null> {
  if (targetId === null) return CHOOSE_REASSIGN_TARGET;
  const { manager, inTeam } = await managerFacts(db, employeeId, targetId);
  return canManage(manager, inTeam) ? null : MANAGER_OUTSIDE_TEAM;
}

/**
 * Deactivates an employee, in one transaction under the org lock: their active direct reports
 * move to `reassignReportsTo`, every pending request waiting on them moves to its requester's
 * (new) manager, their own pending requests are cancelled, and they're marked inactive. Approved
 * leave, allowances and posts stay.
 *
 * @param db - The database.
 * @param viewer - The admin (already checked).
 * @param id - The employee's ID, as the client sent it.
 * @param reassignReportsTo - Who takes their reports; ignored when they have none.
 * @returns The deactivated employee's row.
 * @throws `NOT_FOUND`; `FORBIDDEN` for yourself, a demo account or the head of the company;
 *   `CONFLICT` if they're already deactivated, or the reporting line changed under the request;
 *   `BAD_USER_INPUT` (`fieldErrors.reassignReportsTo`) for a missing or unsuitable new manager.
 */
export async function deactivateEmployee(
  db: Db,
  viewer: Pick<EmployeeRow, 'id'>,
  id: string,
  reassignReportsTo: string | null | undefined,
): Promise<EmployeeRow> {
  refuse(deactivationRefusal(await findEmployee(db, id), viewer));
  const target = reassignReportsTo ?? null;
  // Against what's committed now: tells a race apart from a bad choice (2.5.3). With no reports
  // yet, no target is needed, so it passes: reports gained before the lock are then a CONFLICT.
  const hadReports = (await activeDirectReports(db, id)).length > 0;
  const okBefore = !hadReports || (await reassignProblem(db, id, target)) === null;

  return db.transaction(async (tx) => {
    await lockOrg(tx);
    const employee = await findEmployee(tx, id, true);
    refuse(deactivationRefusal(employee, viewer));

    const reports = await activeDirectReports(tx, employee.id);
    if (reports.length > 0) {
      checkUnderLock(await reassignProblem(tx, employee.id, target), okBefore, 'reassignReportsTo');
      await tx
        .update(employees)
        .set({ managerId: target })
        .where(
          inArray(
            employees.id,
            reports.map((report) => report.id),
          ),
        );
    }
    // To each requester's manager as it is now, after the move above.
    await tx
      .update(leaveRequests)
      .set({
        approverId: sql`(select ${employees.managerId} from ${employees} where ${employees.id} = ${leaveRequests.employeeId})`,
      })
      .where(waitingOn(employee.id));

    const now = new Date();
    await tx
      .update(leaveRequests)
      .set({ status: 'CANCELLED', cancelledAt: now, updatedAt: now })
      .where(ownPending(employee.id));
    const [row] = await tx
      .update(employees)
      .set({ isActive: false, deactivatedAt: now })
      .where(eq(employees.id, employee.id))
      .returning();
    return row!;
  });
}

// ── Reactivate ──────────────────────────────────────────────────────────────────────────────

/** The manager a reactivation would use, and the problem with them (`null` if none). */
async function reactivationManager(db: Reader, employee: EmployeeRow, managerId: string | null) {
  const chosen = managerId ?? employee.managerId;
  const facts = chosen ? await managerFacts(db, employee.id, chosen) : null;
  return {
    managerId: chosen,
    problem: reactivationManagerProblem(managerId !== null, facts),
  };
}

/**
 * Reactivates an employee, in one transaction under the org lock: active again, under
 * `managerId` if given, otherwise their old manager, with any missing allowances added (hire
 * year to next year). Cancelled requests stay cancelled and moved reports stay moved.
 *
 * @param db - The database.
 * @param id - The employee's ID, as the client sent it.
 * @param managerId - Their new manager; required when the old one can't take them back.
 * @param today - The company date, for the allowance years.
 * @returns The reactivated employee's row.
 * @throws `NOT_FOUND`; `CONFLICT` if they're already active, or the chosen manager passed before
 *   the lock but not after; `BAD_USER_INPUT` (`fieldErrors.managerId`) for an unsuitable manager.
 */
export async function reactivateEmployee(
  db: Db,
  id: string,
  managerId: string | null | undefined,
  today: string,
): Promise<EmployeeRow> {
  const given = managerId ?? null;
  const before = await findEmployee(db, id);
  refuse(reactivationRefusal(before));
  // Only a chosen manager can race: the old one failing is news to pass on, not a conflict.
  const okBefore =
    given !== null && (await reactivationManager(db, before, given)).problem === null;

  return db.transaction(async (tx) => {
    await lockOrg(tx);
    const employee = await findEmployee(tx, id, true);
    refuse(reactivationRefusal(employee));
    const manager = await reactivationManager(tx, employee, given);
    checkUnderLock(manager.problem, okBefore, 'managerId');

    const [row] = await tx
      .update(employees)
      .set({ isActive: true, deactivatedAt: null, managerId: manager.managerId })
      .where(eq(employees.id, employee.id))
      .returning();
    await addMissingAllowances(tx, employee.id, employee.hireDate, today);
    return row!;
  });
}
