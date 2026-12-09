import type { Resolvers } from '../../generated/resolvers-types';

export const meResolvers = {
  Query: {
    // Already loaded while building the context, so this costs no extra query.
    me: (_parent, _args, ctx) => ctx.viewer,
  },
} satisfies Resolvers;
