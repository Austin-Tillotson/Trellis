import { balancesArgsSchema, balancesFor } from '../../time-off/balances';
import { holidayRangeSchema, listHolidays } from '../../time-off/holidays';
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
  },
} satisfies Resolvers;
