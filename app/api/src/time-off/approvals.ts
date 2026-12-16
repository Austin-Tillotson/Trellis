// Deciding time off: the approver's queue, their recent decisions, and approving or denying.
// Only a request's approver may decide it; every function takes the approver's ID from the
// caller (the resolver passes the viewer's), so there is no way to decide for someone else.
import { and, asc, desc, eq, inArray, isNotNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { employees, leaveAllowances, leaveRequests, type LeaveRequestRow } from '../db/schema';
import { conflict, notFound } from '../graphql/errors';
import { balancesFor } from './balances';
import { yearOf } from './company-date';
import { MAX_NOTE_LENGTH } from './request-input';

/** The most `recentDecisions` returns at once. */
export const MAX_RECENT_DECISIONS = 50;

/** `recentDecisions` arguments. */
export const recentDecisionsArgsSchema = z.object({
  first: z
    .number()
    .int()
    .min(1, `Pick a number from 1 to ${MAX_RECENT_DECISIONS}.`)
    .max(MAX_RECENT_DECISIONS, `Pick a number from 1 to ${MAX_RECENT_DECISIONS}.`)
    .nullish()
    .transform((first) => first ?? 10),
});

/** Trimmed text; blank becomes `null`. */
const trimmed = z
  .string()
  .nullish()
  .transform((value) => {
    const text = value?.trim() ?? '';
    return text === '' ? null : text;
  });

/** `approveTimeOffRequest` arguments: the note is optional, up to 500 characters. */
export const approveArgsSchema = z.object({
  id: z.string(),
  note: trimmed.refine((note) => note === null || note.length <= MAX_NOTE_LENGTH, {
    message: `Keep the note under ${MAX_NOTE_LENGTH} characters.`,
  }),
});

/** `denyTimeOffRequest` arguments: a reason is required, 1 to 500 characters. */
export const denyArgsSchema = z.object({
  id: z.string(),
  reason: trimmed
    .refine((reason) => reason !== null, { message: 'Give a reason.' })
    .refine((reason) => reason === null || reason.length <= MAX_NOTE_LENGTH, {
      message: `Keep the reason under ${MAX_NOTE_LENGTH} characters.`,
    }),
});

export type Decision = { kind: 'APPROVE'; note: string | null } | { kind: 'DENY'; reason: string };

/** Pending requests waiting on `approverId`, oldest first (by when they were submitted). */
export function listApprovalQueue(db: Db, approverId: string): Promise<LeaveRequestRow[]> {
  return db
    .select()
    .from(leaveRequests)
    .where(and(eq(leaveRequests.approverId, approverId), eq(leaveRequests.status, 'PENDING')))
    .orderBy(asc(leaveRequests.createdAt), asc(leaveRequests.id));
}

/**
 * Requests `deciderId` approved or denied, newest decision first. Requests approved
 * automatically (decided by the requester themself) aren't decisions, so they're left out.
 */
export function listRecentDecisions(
  db: Db,
  deciderId: string,
  first: number,
): Promise<LeaveRequestRow[]> {
  return db
    .select()
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.decidedById, deciderId),
        ne(leaveRequests.employeeId, deciderId),
        inArray(leaveRequests.status, ['APPROVED', 'DENIED']),
        isNotNull(leaveRequests.decidedAt),
      ),
    )
    .orderBy(desc(leaveRequests.decidedAt), desc(leaveRequests.id))
    .limit(first);
}

const requestIdSchema = z.guid();
const missing = () => notFound("We couldn't find that request.");

/**
 * The error for a request the approver may decide but that is no longer pending. Reads its
 * current status; `NOT_FOUND` if it isn't theirs after all.
 */
async function noLongerPending(db: Pick<Db, 'select'>, approverId: string, id: string) {
  const [current] = await db
    .select({ status: leaveRequests.status })
    .from(leaveRequests)
    .where(and(eq(leaveRequests.id, id), eq(leaveRequests.approverId, approverId)));
  if (!current) return missing();
  return conflict(
    current.status === 'CANCELLED'
      ? 'This request has already been cancelled.'
      : 'This request has already been decided.',
  );
}

/**
 * Approves or denies a request, as its approver.
 *
 * The decision is one atomic update (`... WHERE id AND approver_id = approver AND status =
 * 'PENDING' RETURNING *`), so it can't race a cancellation or a second decision: whichever lands
 * first wins, and the other gets `CONFLICT`.
 *
 * Approving first locks the requester's allowance row for the type and year, then checks that
 * the balance still covers the request (allowances can change). The request already counts as
 * pending, so it fits when the remaining balance is 0 or more.
 *
 * @param db - The database.
 * @param approverId - Who is deciding. Always the signed-in employee's ID.
 * @param id - The request's ID, as the client sent it.
 * @param decision - Approve with an optional note, or deny with a reason.
 * @returns The decided request's row.
 * @throws `NOT_FOUND` if it isn't the approver's to decide (or doesn't exist), so the error
 *   doesn't reveal that it exists; `CONFLICT` if it's no longer pending, or approving would go
 *   over the requester's balance.
 */
export async function decideRequest(
  db: Db,
  approverId: string,
  id: string,
  decision: Decision,
): Promise<LeaveRequestRow> {
  // Not a UUID: Postgres would reject the query, and no request can have that ID anyway.
  if (!requestIdSchema.safeParse(id).success) throw missing();

  return db.transaction(async (tx) => {
    const mine = and(eq(leaveRequests.id, id), eq(leaveRequests.approverId, approverId));

    if (decision.kind === 'APPROVE') {
      const [request] = await tx
        .select({
          employeeId: leaveRequests.employeeId,
          leaveType: leaveRequests.leaveType,
          startDate: leaveRequests.startDate,
          status: leaveRequests.status,
          firstName: employees.firstName,
          preferredName: employees.preferredName,
        })
        .from(leaveRequests)
        .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
        .where(mine);
      if (!request) throw missing();

      if (request.status === 'PENDING') {
        const year = yearOf(request.startDate);
        await tx
          .select({ id: leaveAllowances.id })
          .from(leaveAllowances)
          .where(
            and(
              eq(leaveAllowances.employeeId, request.employeeId),
              eq(leaveAllowances.leaveType, request.leaveType),
              eq(leaveAllowances.year, year),
            ),
          )
          .for('update');
        const balance = (await balancesFor(tx, request.employeeId, year)).find(
          (b) => b.type === request.leaveType,
        );
        if (!balance || balance.allowance === 0 || balance.remaining < 0) {
          const name = request.preferredName ?? request.firstName;
          throw conflict(
            `Approving this would take ${name} over their ${request.leaveType.toLowerCase()} balance.`,
          );
        }
      }
    }

    const now = new Date();
    const [row] = await tx
      .update(leaveRequests)
      .set({
        status: decision.kind === 'APPROVE' ? 'APPROVED' : 'DENIED',
        decidedById: approverId,
        decidedAt: now,
        decisionNote: decision.kind === 'APPROVE' ? decision.note : decision.reason,
        updatedAt: now,
      })
      .where(and(mine, eq(leaveRequests.status, 'PENDING')))
      .returning();
    if (row) return row;
    throw await noLongerPending(tx, approverId, id);
  });
}

/** Whether `viewer` may see a request's leave type and note: its requester, approver or an admin. */
export function canSeeRequestDetails(
  row: Pick<LeaveRequestRow, 'employeeId' | 'approverId'>,
  viewer: { id: string; role: string },
): boolean {
  return row.employeeId === viewer.id || row.approverId === viewer.id || viewer.role === 'ADMIN';
}

/** How many pending requests are waiting on `approverId`. For the nav badge. */
export function countPendingApprovals(db: Db, approverId: string): Promise<number> {
  return db.$count(
    leaveRequests,
    and(eq(leaveRequests.approverId, approverId), eq(leaveRequests.status, 'PENDING')),
  );
}
