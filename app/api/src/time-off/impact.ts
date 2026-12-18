// What approving a request would mean: the requester's balance afterwards, the day their team is
// thinnest, and whether it clashes with the approver's own leave. Worked out for a whole batch of
// requests (the approvals queue) in a fixed number of queries, however many there are.
import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import {
  leaveAllowances,
  leaveRequests,
  type EmployeeRow,
  type HolidayRow,
  type LeaveRequestRow,
} from '../db/schema';
import { addDays, daysBetween, yearOf } from './company-date';
import { isWorkingDay } from './working-days';

export type ApprovalImpact = {
  /** Half-days of the type left if approved (the request already counts as pending). */
  remainingAfterHalfDays: number;
  allowanceHalfDays: number;
  /** The working day in the range with the fewest of the team in; earliest on a tie. */
  busiestDate: string | null;
  teamIn: number;
  teamSize: number;
  /** The request shares a day with the approver's own pending or approved leave. */
  overlapsYourLeave: boolean;
};

/** An absence, as the team-day count needs it. */
type Away = { employeeId: string; startDate: string; endDate: string };

/**
 * The working day in a request's range with the fewest of the team in, and how many that is.
 * The requester counts as out on every working day of the request (it's "if approved"), and
 * anyone away for any part of a day (a half day included) counts as out that day. On a tie, the
 * earliest day wins. `null` only if the range has no working days.
 *
 * @param request - The requester and the range.
 * @param teamIds - Everyone with the same manager, the requester included.
 * @param away - Approved absences that may overlap the range (others are ignored).
 * @param holidays - Company holiday dates.
 */
export function busiestTeamDay(
  request: { employeeId: string; startDate: string; endDate: string },
  teamIds: readonly string[],
  away: readonly Away[],
  holidays: ReadonlySet<string>,
): { busiestDate: string | null; teamIn: number } {
  const team = new Set(teamIds);
  team.add(request.employeeId);
  let best: { busiestDate: string | null; teamIn: number } = {
    busiestDate: null,
    teamIn: team.size,
  };
  for (let offset = 0; offset <= daysBetween(request.startDate, request.endDate); offset++) {
    const day = addDays(request.startDate, offset);
    if (!isWorkingDay(day, holidays)) continue;
    const out = new Set([request.employeeId]);
    for (const absence of away) {
      if (team.has(absence.employeeId) && absence.startDate <= day && absence.endDate >= day) {
        out.add(absence.employeeId);
      }
    }
    const teamIn = team.size - out.size;
    if (best.busiestDate === null || teamIn < best.teamIn) best = { busiestDate: day, teamIn };
  }
  return best;
}

/** What `computeImpacts` reads through the request's loaders. */
export type ImpactSources = {
  /** Active employees by ID (`null` when deactivated). */
  employees: (ids: string[]) => Promise<(EmployeeRow | null)[]>;
  /** Active direct reports of each manager. */
  reports: (managerIds: string[]) => Promise<EmployeeRow[][]>;
  /** Company holidays from `from` to `to`, inclusive. */
  holidays: (from: string, to: string) => Promise<HolidayRow[]>;
};

/** Each requester's allowance and booked (pending + approved) half-days per type and year. */
async function allowances(db: Db, rows: readonly LeaveRequestRow[]) {
  const employeeIds = [...new Set(rows.map((row) => row.employeeId))];
  const years = [...new Set(rows.map((row) => yearOf(row.startDate)))];
  const result = await db
    .select({
      employeeId: leaveAllowances.employeeId,
      leaveType: leaveAllowances.leaveType,
      year: leaveAllowances.year,
      allowance: leaveAllowances.allowanceHalfDays,
      booked: sql<number>`coalesce(sum(${leaveRequests.halfDays}), 0)::int`,
    })
    .from(leaveAllowances)
    .leftJoin(
      leaveRequests,
      and(
        eq(leaveRequests.employeeId, leaveAllowances.employeeId),
        eq(leaveRequests.leaveType, leaveAllowances.leaveType),
        inArray(leaveRequests.status, ['PENDING', 'APPROVED']),
        sql`extract(year from ${leaveRequests.startDate})::int = ${leaveAllowances.year}`,
      ),
    )
    .where(
      and(inArray(leaveAllowances.employeeId, employeeIds), inArray(leaveAllowances.year, years)),
    )
    .groupBy(
      leaveAllowances.employeeId,
      leaveAllowances.leaveType,
      leaveAllowances.year,
      leaveAllowances.allowanceHalfDays,
    );
  return new Map(result.map((row) => [`${row.employeeId}:${row.leaveType}:${row.year}`, row]));
}

/**
 * The impact of approving each request, in order. All the requests' data is loaded together:
 * the requesters and their teams through the loaders, then one query each for the team's
 * approved absences, the approvers' own leave and the balances, over the span of every request.
 * Call it for pending requests, as their approver.
 *
 * @param db - The database.
 * @param rows - Pending requests.
 * @param sources - The request's loaders.
 */
export async function computeImpacts(
  db: Db,
  rows: readonly LeaveRequestRow[],
  sources: ImpactSources,
): Promise<ApprovalImpact[]> {
  if (rows.length === 0) return [];
  const from = rows.map((row) => row.startDate).reduce((a, b) => (a < b ? a : b));
  const to = rows.map((row) => row.endDate).reduce((a, b) => (a > b ? a : b));

  const requesters = await sources.employees([...new Set(rows.map((row) => row.employeeId))]);
  const managerOf = new Map(requesters.flatMap((e) => (e ? [[e.id, e.managerId] as const] : [])));
  const managerIds = [
    ...new Set([...managerOf.values()].filter((id): id is string => id !== null)),
  ];
  const teams = new Map(
    (await sources.reports(managerIds)).map((reports, i) => [managerIds[i]!, reports]),
  );
  const teamOf = (employeeId: string): string[] => {
    const managerId = managerOf.get(employeeId);
    const team = managerId ? (teams.get(managerId) ?? []).map((e) => e.id) : [];
    return team.includes(employeeId) ? team : [...team, employeeId];
  };
  const everyone = [...new Set(rows.flatMap((row) => teamOf(row.employeeId)))];
  const approverIds = [...new Set(rows.flatMap((row) => (row.approverId ? [row.approverId] : [])))];
  const overlapping = and(lte(leaveRequests.startDate, to), gte(leaveRequests.endDate, from));
  const span = {
    employeeId: leaveRequests.employeeId,
    startDate: leaveRequests.startDate,
    endDate: leaveRequests.endDate,
  };

  const [holidayRows, away, approverLeave, balances] = await Promise.all([
    sources.holidays(from, to),
    db
      .select(span)
      .from(leaveRequests)
      .where(
        and(
          inArray(leaveRequests.employeeId, everyone),
          eq(leaveRequests.status, 'APPROVED'),
          overlapping,
        ),
      ),
    approverIds.length === 0
      ? Promise.resolve([])
      : db
          .select(span)
          .from(leaveRequests)
          .where(
            and(
              inArray(leaveRequests.employeeId, approverIds),
              inArray(leaveRequests.status, ['PENDING', 'APPROVED']),
              overlapping,
            ),
          ),
    allowances(db, rows),
  ]);
  const holidays = new Set(holidayRows.map((row) => row.date));

  return rows.map((row) => {
    const team = teamOf(row.employeeId);
    const { busiestDate, teamIn } = busiestTeamDay(row, team, away, holidays);
    const balance = balances.get(`${row.employeeId}:${row.leaveType}:${yearOf(row.startDate)}`);
    const allowanceHalfDays = balance?.allowance ?? 0;
    return {
      allowanceHalfDays,
      // With no allowance row nothing is summed; the request alone is what's booked.
      remainingAfterHalfDays: balance ? balance.allowance - balance.booked : -row.halfDays,
      busiestDate,
      teamIn,
      teamSize: team.length,
      overlapsYourLeave: approverLeave.some(
        (leave) =>
          leave.employeeId === row.approverId &&
          leave.startDate <= row.endDate &&
          leave.endDate >= row.startDate,
      ),
    };
  });
}
