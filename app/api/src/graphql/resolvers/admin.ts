// Admin (2.5): the employee list and record, the editor's options and the manager picker. Every
// query checks the viewer is an admin first; the rules live in admin/.
import { z } from 'zod';
import { requireAdmin } from '../../admin/access';
import {
  adminListArgsSchema,
  countAdminEmployees,
  countAdminEmployeesByStatus,
  findAdminEmployees,
  findManagerCandidates,
  getAdminFormOptions,
  managerCandidatesArgsSchema,
} from '../../admin/employee-list';
import {
  deactivateEmployee,
  deactivationImpact,
  reactivateEmployee,
} from '../../admin/employee-status';
import { createEmployee, updateEmployee } from '../../admin/employee-writes';
import { canChangeRole, canDeactivate, hasLogin } from '../../admin/org-rules';
import { today } from '../../time-off/company-date';
import type { Resolvers } from '../../generated/resolvers-types';
import { parseInput } from '../errors';

/** Any UUID-shaped ID. Checked before querying, so Postgres never sees (and rejects) a bad UUID. */
const idSchema = z.guid();

export const adminResolvers = {
  Query: {
    adminEmployees: async (_parent, args, ctx) => {
      requireAdmin(ctx.viewer);
      const { first, after, filter } = parseInput(adminListArgsSchema, args);
      const page = await findAdminEmployees(ctx.db, filter, { first, after });
      // Each row is the record's employee too: prime them, so `employee` costs no query.
      for (const { node } of page.edges) ctx.loaders.anyEmployeeById.prime(node.id, node);
      return page;
    },

    // Active or not. An ID that isn't a UUID can't belong to anyone: null, like any unknown ID.
    adminEmployee: (_parent, { id }, ctx) => {
      requireAdmin(ctx.viewer);
      return idSchema.safeParse(id).success ? ctx.loaders.anyEmployeeById.load(id) : null;
    },

    adminEmployeeFormOptions: (_parent, _args, ctx) => {
      requireAdmin(ctx.viewer);
      return getAdminFormOptions(ctx.db);
    },

    managerCandidates: async (_parent, args, ctx) => {
      requireAdmin(ctx.viewer);
      const rows = await findManagerCandidates(
        ctx.db,
        parseInput(managerCandidatesArgsSchema, args),
      );
      for (const row of rows) ctx.loaders.employeeById.prime(row.id, row);
      return rows;
    },

    deactivationImpact: async (_parent, { id }, ctx) => {
      requireAdmin(ctx.viewer);
      const impact = await deactivationImpact(ctx.db, id, today());
      for (const row of impact.activeDirectReports) ctx.loaders.employeeById.prime(row.id, row);
      return impact;
    },
  },

  Mutation: {
    // requireAdmin before anything else: AdminEmployee's own fields don't check the role.
    createEmployee: (_parent, { input }, ctx) => {
      requireAdmin(ctx.viewer);
      return createEmployee(ctx.db, ctx.viewer, input, today());
    },
    updateEmployee: (_parent, { id, input }, ctx) => {
      requireAdmin(ctx.viewer);
      return updateEmployee(ctx.db, ctx.viewer, id, input, today());
    },
    deactivateEmployee: (_parent, { id, reassignReportsTo }, ctx) => {
      requireAdmin(ctx.viewer);
      return deactivateEmployee(ctx.db, ctx.viewer, id, reassignReportsTo);
    },
    reactivateEmployee: (_parent, { id, managerId }, ctx) => {
      requireAdmin(ctx.viewer);
      return reactivateEmployee(ctx.db, id, managerId, today());
    },
  },

  // Only reachable through the admin queries and mutations above, which have already checked
  // the viewer.
  AdminEmployeeConnection: {
    // Only when asked for: a client that just pages doesn't pay for the counts.
    totalCount: (page, _args, ctx) => countAdminEmployees(ctx.db, page.filter),
    statusCounts: (page, _args, ctx) => countAdminEmployeesByStatus(ctx.db, page.filter),
  },

  AdminEmployee: {
    id: (employee) => employee.id,
    employee: (employee) => employee,
    // Active or not, unlike Employee.manager: admins need to see who someone reported to.
    manager: (employee, _args, ctx) =>
      employee.managerId ? ctx.loaders.anyEmployeeById.load(employee.managerId) : null,
    status: (employee) => (employee.isActive ? 'ACTIVE' : 'DEACTIVATED'),
    deactivatedAt: (employee) => employee.deactivatedAt?.toISOString() ?? null,
    hasLogin: (employee) => hasLogin(employee),
    // The same batched loader as Employee.directReports: one query for a whole page.
    activeDirectReportCount: async (employee, _args, ctx) =>
      (await ctx.loaders.directReportsByManagerId.load(employee.id)).length,
    canDeactivate: (employee, _args, ctx) => canDeactivate(employee, ctx.viewer),
    canChangeRole: (employee, _args, ctx) => canChangeRole(employee, ctx.viewer),
  },
} satisfies Resolvers;
