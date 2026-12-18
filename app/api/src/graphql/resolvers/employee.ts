import { z } from 'zod';
import type { EmployeeRow } from '../../db/schema';
import { countEmployees, directoryArgsSchema, findEmployees } from '../../employees/directory';
import { getFilterOptions } from '../../employees/filter-options';
import { listOrgChart } from '../../employees/org-chart';
import type { Resolvers } from '../../generated/resolvers-types';
import { parseInput } from '../errors';

/** Any UUID-shaped ID. Checked before querying, so Postgres never sees (and rejects) a bad UUID. */
const idSchema = z.guid();

type NameParts = Pick<EmployeeRow, 'firstName' | 'lastName' | 'preferredName'>;

/** The first name someone goes by: their preferred name if set, otherwise their first name. */
export function getPreferredFirstName(e: NameParts): string {
  return e.preferredName ?? e.firstName;
}

/** The name to show: preferred name if set, otherwise first name, then last name. */
export function getDisplayName(e: NameParts): string {
  return `${getPreferredFirstName(e)} ${e.lastName}`;
}

/**
 * Two capital letters for the avatar: the first letter of the shown first name and of the last
 * name. `Array.from` splits by character, so names starting with an accented or non-Latin letter
 * still give a whole letter.
 */
export function getInitials(e: NameParts): string {
  const first = Array.from(getPreferredFirstName(e))[0] ?? '';
  const last = Array.from(e.lastName)[0] ?? '';
  return `${first}${last}`.toUpperCase();
}

export const employeeResolvers = {
  Query: {
    // An ID that isn't a UUID can't belong to anyone: null, like any unknown ID.
    employee: (_parent, { id }, ctx) =>
      idSchema.safeParse(id).success ? ctx.loaders.employeeById.load(id) : null,

    // Validated before ctx.db is read, so bad input never opens a connection.
    employees: (_parent, args, ctx) => {
      const { first, after, filter } = parseInput(directoryArgsSchema, args);
      return findEmployees(ctx.db, filter, { first, after });
    },
    employeeFilterOptions: (_parent, _args, ctx) => getFilterOptions(ctx.db),
    orgChart: async (_parent, _args, ctx) => {
      const chart = await listOrgChart(ctx.db);
      // Every active employee is now loaded: prime them, so managers and reporting chains asked
      // for alongside the chart don't fetch the same rows again.
      for (const employee of chart) ctx.loaders.employeeById.prime(employee.id, employee);
      return chart;
    },
  },

  EmployeeConnection: {
    // Only when asked for: a client that just pages doesn't pay for the count query.
    totalCount: (page, _args, ctx) => countEmployees(ctx.db, page.filter),
  },

  Employee: {
    // Absences, never the leave type: anyone may see that someone is out, and when.
    currentAbsence: (employee, _args, ctx) =>
      ctx.loaders.currentAbsenceByEmployeeId.load(employee.id),
    nextAbsence: (employee, _args, ctx) => ctx.loaders.nextAbsenceByEmployeeId.load(employee.id),
    preferredFirstName: (employee) => getPreferredFirstName(employee),
    displayName: (employee) => getDisplayName(employee),
    initials: (employee) => getInitials(employee),
    // Batched: one query for all the departments a request needs.
    department: (employee, _args, ctx) => ctx.loaders.departmentById.load(employee.departmentId),
    // The relationships below are batched the same way, so a list of employees costs one query
    // per relationship, not one per employee.
    manager: (employee, _args, ctx) =>
      employee.managerId ? ctx.loaders.employeeById.load(employee.managerId) : null,
    directReports: (employee, _args, ctx) => ctx.loaders.directReportsByManagerId.load(employee.id),
    // Same batch and cache as directReports: asking for both costs one query.
    directReportCount: async (employee, _args, ctx) =>
      (await ctx.loaders.directReportsByManagerId.load(employee.id)).length,
    // Their manager's reports, from the same loader: in one request, a manager's reports and
    // one of them's peers share a single query.
    peers: async (employee, _args, ctx) => {
      if (!employee.managerId) return [];
      const team = await ctx.loaders.directReportsByManagerId.load(employee.managerId);
      return team.filter((member) => member.id !== employee.id);
    },
    // Recursive, batched: one query walks up (or down) from every employee in the request.
    reportingChain: (employee, _args, ctx) =>
      ctx.loaders.reportingChainByEmployeeId.load(employee.id),
    teamSize: (employee, _args, ctx) => ctx.loaders.teamSizeByEmployeeId.load(employee.id),
    skills: (employee, _args, ctx) => ctx.loaders.skillsByEmployeeId.load(employee.id),
    isViewer: (employee, _args, ctx) => employee.id === ctx.viewer.id,
  },
} satisfies Resolvers;
