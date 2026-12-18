// DataLoaders batch the lookups resolvers make during one request. Without them, listing 50
// employees with their departments runs 50 department queries; with them it runs one.
import DataLoader from 'dataloader';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import {
  announcementReads,
  departments,
  employeeSkills,
  employees,
  skills,
  type DepartmentRow,
  type EmployeeRow,
  type HolidayRow,
  type LeaveRequestRow,
  type SkillRow,
} from '../db/schema';
import { countTeamSizes, findReportingChains } from '../employees/reporting-chain';
import { currentAbsences, nextAbsences, type AbsenceRow } from '../time-off/absences';
import { today, yearOf } from '../time-off/company-date';
import { holidaysInYears } from '../time-off/holidays';
import { computeImpacts, type ApprovalImpact } from '../time-off/impact';

/** Groups rows into one list per key, in the order of `keys`; a key with no rows gets `[]`. */
function groupBy<T>(keys: readonly string[], rows: readonly T[], keyOf: (row: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return keys.map((key) => groups.get(key) ?? []);
}

/**
 * Creates a fresh set of loaders. Make one set per request, so cached rows never leak between
 * requests or users.
 *
 * @param db - The database to load from.
 * @param viewerId - The signed-in employee, for loaders that answer for them (what they've read).
 */
export function createLoaders(db: Db, viewerId: string) {
  /**
   * Active employees by ID. A missing or deactivated ID gives `null`, not an error, so
   * `employee(id)` and `manager` can return `null` cleanly. IDs must be valid UUIDs: callers
   * taking user input check that first, or Postgres rejects the whole batch.
   */
  const employeeById = new DataLoader<string, EmployeeRow | null>(async (ids) => {
    const rows = await db
      .select()
      .from(employees)
      .where(and(inArray(employees.id, [...ids]), eq(employees.isActive, true)));
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.map((id) => byId.get(id) ?? null);
  });

  /**
   * Employees by ID, deactivated ones included, for records that outlive someone leaving (an
   * announcement's author). A missing ID gives `null`. IDs must be valid UUIDs.
   */
  const anyEmployeeById = new DataLoader<string, EmployeeRow | null>(async (ids) => {
    const rows = await db
      .select()
      .from(employees)
      .where(inArray(employees.id, [...ids]));
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.map((id) => byId.get(id) ?? null);
  });

  const holidaysByYear = new DataLoader<number, HolidayRow[]>((years) =>
    holidaysInYears(db, years),
  );

  const loaders = {
    /** Departments by ID. Fails the lookup (not the whole batch) for an ID that doesn't exist. */
    departmentById: new DataLoader<string, DepartmentRow>(async (ids) => {
      const rows = await db
        .select()
        .from(departments)
        .where(inArray(departments.id, [...ids]));
      const byId = new Map(rows.map((row) => [row.id, row]));
      return ids.map((id) => byId.get(id) ?? new Error(`Department ${id} not found`));
    }),

    employeeById,

    anyEmployeeById,

    /**
     * Whether the viewer has a read row for each announcement ID: one query for every post a
     * request lists. Their own posts count as read without one (see `Announcement.isRead`).
     */
    readAnnouncementIdsForViewer: new DataLoader<string, boolean>(async (announcementIds) => {
      const rows = await db
        .select({ id: announcementReads.announcementId })
        .from(announcementReads)
        .where(
          and(
            eq(announcementReads.employeeId, viewerId),
            inArray(announcementReads.announcementId, [...announcementIds]),
          ),
        );
      const read = new Set(rows.map((row) => row.id));
      return announcementIds.map((id) => read.has(id));
    }),

    /** Each manager's active direct reports, sorted by last name, first name, then ID. */
    directReportsByManagerId: new DataLoader<string, EmployeeRow[]>(async (managerIds) => {
      const rows = await db
        .select()
        .from(employees)
        .where(and(inArray(employees.managerId, [...managerIds]), eq(employees.isActive, true)))
        .orderBy(asc(employees.lastName), asc(employees.firstName), asc(employees.id));
      return groupBy(managerIds, rows, (row) => row.managerId!);
    }),

    /** Each employee's skills, in the order the employee chose. */
    skillsByEmployeeId: new DataLoader<string, SkillRow[]>(async (employeeIds) => {
      const rows = await db
        .select({ employeeId: employeeSkills.employeeId, skill: skills })
        .from(employeeSkills)
        .innerJoin(skills, eq(skills.id, employeeSkills.skillId))
        .where(inArray(employeeSkills.employeeId, [...employeeIds]))
        .orderBy(asc(employeeSkills.position));
      return groupBy(employeeIds, rows, (row) => row.employeeId).map((group) =>
        group.map((row) => row.skill),
      );
    }),

    /**
     * Each employee's active managers, nearest first, up to the CEO: one recursive query for the
     * whole batch, then the rows through `employeeById` (one more query at most, none for rows
     * already loaded). A manager deactivated between the two queries is left out.
     */
    reportingChainByEmployeeId: new DataLoader<string, EmployeeRow[]>(async (ids) => {
      const chains = await findReportingChains(db, ids);
      const rows = await employeeById.loadMany([...new Set(chains.flat())]);
      const byId = new Map(
        rows.flatMap((row) => (row && !(row instanceof Error) ? [[row.id, row] as const] : [])),
      );
      return chains.map((chain) => chain.flatMap((id) => byId.get(id) ?? []));
    }),

    /** How many active people are below each employee, directly or not: one recursive query. */
    teamSizeByEmployeeId: new DataLoader<string, number>((ids) => countTeamSizes(db, ids)),

    /** Company holidays per calendar year (of the observed date), sorted by date. */
    holidaysByYear,

    /**
     * The holidays from `from` to `to`, inclusive: the years the range touches, through
     * `holidaysByYear`, so a request (or a preview and its submit) loads each year once.
     */
    holidaysForRequest: async (from: string, to: string): Promise<HolidayRow[]> => {
      const years: number[] = [];
      for (let year = yearOf(from); year <= yearOf(to); year++) years.push(year);
      const lists = await holidaysByYear.loadMany(years);
      return lists
        .flatMap((list) => {
          if (list instanceof Error) throw list;
          return list;
        })
        .filter((row) => row.date >= from && row.date <= to);
    },
  };

  return {
    ...loaders,

    /** Each employee's approved absence covering today (company date), or `null`. One query. */
    currentAbsenceByEmployeeId: new DataLoader<string, AbsenceRow | null>((ids) =>
      currentAbsences(db, ids, today()),
    ),

    /** Each employee's next approved absence starting after today, or `null`. One query. */
    nextAbsenceByEmployeeId: new DataLoader<string, AbsenceRow | null>((ids) =>
      nextAbsences(db, ids, today()),
    ),

    /**
     * What approving each pending request would mean, for its approver (`computeImpacts`). The
     * queue asks for every request's impact at once, so it costs a fixed number of queries.
     */
    approvalImpactByRequest: new DataLoader<LeaveRequestRow, ApprovalImpact, string>(
      async (rows) =>
        computeImpacts(db, rows, {
          employees: async (ids) =>
            (await employeeById.loadMany(ids)).map((row) => {
              if (row instanceof Error) throw row;
              return row;
            }),
          reports: async (managerIds) =>
            (await loaders.directReportsByManagerId.loadMany(managerIds)).map((rows) => {
              if (rows instanceof Error) throw rows;
              return rows;
            }),
          holidays: loaders.holidaysForRequest,
        }),
      { cacheKeyFn: (row) => row.id },
    ),
  };
}

export type Loaders = ReturnType<typeof createLoaders>;
