import { teammateAbsences, whosOut, whosOutArgsSchema } from '../../time-off/absences';
import {
  approveArgsSchema,
  canSeeRequestDetails,
  countPendingApprovals,
  decideRequest,
  denyArgsSchema,
  listApprovalQueue,
  listRecentDecisions,
  recentDecisionsArgsSchema,
} from '../../time-off/approvals';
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
import { forbidden, parseInput } from '../errors';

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
    approvalQueue: (_parent, _args, ctx) => listApprovalQueue(ctx.db, ctx.viewer.id),
    pendingApprovalCount: (_parent, _args, ctx) => countPendingApprovals(ctx.db, ctx.viewer.id),
    whosOut: (_parent, args, ctx) => {
      const { from, to, scope } = parseInput(whosOutArgsSchema, args);
      return whosOut(ctx.db, ctx.viewer, from, to, scope);
    },
    recentDecisions: (_parent, args, ctx) => {
      const { first } = parseInput(recentDecisionsArgsSchema, args);
      return listRecentDecisions(ctx.db, ctx.viewer.id, first);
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
    approveTimeOffRequest: (_parent, args, ctx) => {
      const { id, note } = parseInput(approveArgsSchema, args);
      return decideRequest(ctx.db, ctx.viewer.id, id, { kind: 'APPROVE', note });
    },
    denyTimeOffRequest: (_parent, args, ctx) => {
      const { id, reason } = parseInput(denyArgsSchema, args);
      return decideRequest(ctx.db, ctx.viewer.id, id, { kind: 'DENY', reason });
    },
  },
  LeaveRequest: {
    // Private to the requester, the approver and admins. No query reaches anyone else's request
    // today; the guards make a future leak fail loudly (type is non-null, so it throws) or
    // quietly empty (note).
    type: (row, _args, ctx) => {
      if (!canSeeRequestDetails(row, ctx.viewer)) {
        throw forbidden("You can't see the type of this request.");
      }
      return row.leaveType;
    },
    note: (row, _args, ctx) => (canSeeRequestDetails(row, ctx.viewer) ? row.note : null),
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
    cancelledAt: (row) => row.cancelledAt?.toISOString() ?? null,
    submittedAt: (row) => row.createdAt.toISOString(),
    canCancel: (row, _args, ctx) => row.employeeId === ctx.viewer.id && row.status === 'PENDING',
    // Only the approver, only while pending. Batched: the whole queue loads it together.
    impact: async (row, _args, ctx) => {
      if (row.approverId !== ctx.viewer.id || row.status !== 'PENDING') return null;
      const impact = await ctx.loaders.approvalImpactByRequest.load(row);
      return {
        remainingAfter: impact.remainingAfterHalfDays / 2,
        allowance: impact.allowanceHalfDays / 2,
        busiestDate: impact.busiestDate,
        teamIn: impact.teamIn,
        teamSize: impact.teamSize,
        overlapsYourLeave: impact.overlapsYourLeave,
      };
    },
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
