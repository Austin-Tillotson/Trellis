import { asc, eq } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import { departments, employees, type EmployeeRow } from '../../db/schema';
import type { Resolvers } from '../../generated/resolvers-types';

const MAX_PAGE_SIZE = 100;

type NameParts = Pick<EmployeeRow, 'firstName' | 'lastName' | 'preferredName'>;

/** The name to show: preferred name if set, otherwise first name, then last name. */
export function getDisplayName(e: NameParts): string {
  return `${e.preferredName ?? e.firstName} ${e.lastName}`;
}

/**
 * Two capital letters for the avatar: the first letter of the shown first name and of the last
 * name. `Array.from` splits by character, so names starting with an accented or non-Latin letter
 * still give a whole letter.
 */
export function getInitials(e: NameParts): string {
  const first = Array.from(e.preferredName ?? e.firstName)[0] ?? '';
  const last = Array.from(e.lastName)[0] ?? '';
  return `${first}${last}`.toUpperCase();
}

export const employeeResolvers = {
  Query: {
    // Temporary Stage A query; Phase 2 replaces it with the paginated directory query.
    // Read ctx.db only after validating, so bad input never opens a connection.
    employees: (_parent, { first }, ctx) => {
      const limit = first ?? 10;
      if (limit < 1 || limit > MAX_PAGE_SIZE) {
        throw new GraphQLError(`"first" must be between 1 and ${MAX_PAGE_SIZE}.`, {
          extensions: { code: 'BAD_USER_INPUT' },
        });
      }
      return ctx.db
        .select()
        .from(employees)
        .where(eq(employees.isActive, true))
        .orderBy(asc(employees.lastName), asc(employees.firstName))
        .limit(limit);
    },
  },

  Employee: {
    displayName: (employee) => getDisplayName(employee),
    initials: (employee) => getInitials(employee),
    // One query per employee for now. 1.10 batches these with a DataLoader.
    department: async (employee, _args, ctx) => {
      const [department] = await ctx.db
        .select()
        .from(departments)
        .where(eq(departments.id, employee.departmentId));
      if (!department) {
        throw new Error(`Department ${employee.departmentId} not found`);
      }
      return department;
    },
  },
} satisfies Resolvers;
