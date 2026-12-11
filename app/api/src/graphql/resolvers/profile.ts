import { profileInputSchema } from '../../employees/profile-input';
import { updateProfile } from '../../employees/profile';
import type { Resolvers } from '../../generated/resolvers-types';
import { parseInput } from '../errors';

export const profileResolvers = {
  Mutation: {
    // Always the viewer's own row: the mutation has no ID to pass anything else.
    updateMyProfile: async (_parent, { input }, ctx) => {
      const update = parseInput(profileInputSchema, input);
      const row = await updateProfile(ctx.db, ctx.viewer.id, update);
      // Later fields in this response (skills, a report's manager) must see the new data.
      ctx.loaders.employeeById.clear(row.id).prime(row.id, row);
      ctx.loaders.skillsByEmployeeId.clear(row.id);
      return row;
    },
  },
} satisfies Resolvers;
