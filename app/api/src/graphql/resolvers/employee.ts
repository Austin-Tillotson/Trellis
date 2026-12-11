import { asc, eq } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import { z } from 'zod';
import { employees, type EmployeeRow } from '../../db/schema';
import type { Resolvers } from '../../generated/resolvers-types';

const MAX_PAGE_SIZE = 100;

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

    // Temporary Stage A query; Phase 2 replaces it with the paginated directory query.
    // Read ctx.db only after validating, so bad input never opens a connection.
    employees: async (_parent, { first }, ctx) => {
      const limit = first ?? 10;
      if (limit < 1 || limit > MAX_PAGE_SIZE) {
        throw new GraphQLError(`"first" must be between 1 and ${MAX_PAGE_SIZE}.`, {
          extensions: { code: 'BAD_USER_INPUT' },
        });
      }
      // Awaited here: a Drizzle query is a lazy "thenable" that runs again each time something
      // calls .then() on it, and returning it unawaited made this query run twice.
      return await ctx.db
        .select()
        .from(employees)
        .where(eq(employees.isActive, true))
        .orderBy(asc(employees.lastName), asc(employees.firstName))
        .limit(limit);
    },
  },

  Employee: {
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
    skills: (employee, _args, ctx) => ctx.loaders.skillsByEmployeeId.load(employee.id),
    isViewer: (employee, _args, ctx) => employee.id === ctx.viewer.id,
  },
} satisfies Resolvers;
