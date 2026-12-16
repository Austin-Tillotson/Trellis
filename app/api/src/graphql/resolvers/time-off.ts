import { teammateAbsences } from '../../time-off/absences';
import { balancesArgsSchema, balancesFor } from '../../time-off/balances';
import { today } from '../../time-off/company-date';
import { holidayRangeSchema, listHolidays } from '../../time-off/holidays';
import { datesUsable, requestInputSchema } from '../../time-off/request-input';
import {
  cancelRequest,
  evaluateRequest,
  listRequests,
  submitRequest,
} from '../../time-off/requests';
import type { Resolvers } from '../../generated/resolvers-types';
import { parseInput } from '../errors';

export const timeOffResolvers = {
  Query: {
    // Always the viewer's own: there's no employee argument. Approvers see a requester's balance
    // through the approval impact (2.3.5).
    myLeaveBalances: (_parent, args, ctx) => {
      const { year } = parseInput(balancesArgsSchema, args);
      return balancesFor(ctx.db, ctx.viewer.id, year);
    },
    // Validated before ctx.db is read, so a bad range never opens a connection.
    holidays: (_parent, args, ctx) => {
      const { from, to } = parseInput(holidayRangeSchema, args);
      return listHolidays(ctx.db, from, to);
    },
    myLeaveRequests: (_parent, args, ctx) =>
      listRequests(ctx.db, ctx.viewer.id, args.when ?? 'UPCOMING', today()),
    // The same evaluation requestTimeOff runs, reported instead of thrown.
    leaveRequestPreview: async (_parent, args, ctx) => {
      const input = parseInput(requestInputSchema, args.input);
      const evaluation = await evaluateRequest(
        ctx.db,
        ctx.viewer.id,
        input,
        today(),
        ctx.loaders.holidaysForRequest,
      );
      return {
        ...evaluation,
        approverId: ctx.viewer.managerId,
        range: datesUsable(evaluation.problems)
          ? { from: input.startDate, to: input.endDate }
          : null,
      };
    },
  },
  Mutation: {
    requestTimeOff: (_parent, args, ctx) =>
      submitRequest(
        ctx.db,
        ctx.viewer.id,
        parseInput(requestInputSchema, args.input),
        today(),
        ctx.loaders.holidaysForRequest,
      ),
    cancelTimeOffRequest: (_parent, args, ctx) => cancelRequest(ctx.db, ctx.viewer.id, args.id),
  },
  LeaveRequest: {
    // Every request a query reaches in 2.3.4 is the viewer's own. 2.3.5 adds the guard for
    // approvers and admins.
    type: (row) => row.leaveType,
    days: (row) => row.halfDays / 2,
    employee: async (row, _args, ctx) => {
      const employee = await ctx.loaders.employeeById.load(row.employeeId);
      if (!employee) throw new Error(`Employee ${row.employeeId} not found`);
      return employee;
    },
    approver: (row, _args, ctx) =>
      row.approverId ? ctx.loaders.employeeById.load(row.approverId) : null,
    decidedBy: (row, _args, ctx) =>
      row.decidedById ? ctx.loaders.employeeById.load(row.decidedById) : null,
    decidedAt: (row) => row.decidedAt?.toISOString() ?? null,
    submittedAt: (row) => row.createdAt.toISOString(),
    canCancel: (row, _args, ctx) => row.employeeId === ctx.viewer.id && row.status === 'PENDING',
  },
  LeaveRequestPreview: {
    days: (preview) => preview.halfDays / 2,
    remainingAfter: (preview) => preview.remainingAfterHalfDays / 2,
    approver: (preview, _args, ctx) =>
      preview.approverId ? ctx.loaders.employeeById.load(preview.approverId) : null,
    // Only queried when asked for.
    teammatesOut: (preview, _args, ctx) =>
      preview.range
        ? teammateAbsences(ctx.db, ctx.viewer, preview.range.from, preview.range.to)
        : [],
    problems: (preview) =>
      Object.entries(preview.problems).map(([field, message]) => ({ field, message })),
  },
  Absence: {
    employee: async (absence, _args, ctx) => {
      const employee = await ctx.loaders.employeeById.load(absence.employeeId);
      if (!employee) throw new Error(`Employee ${absence.employeeId} not found`);
      return employee;
    },
  },
} satisfies Resolvers;
