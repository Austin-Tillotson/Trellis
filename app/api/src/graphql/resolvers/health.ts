import type { Resolvers } from '../../generated/resolvers-types';
import { getHealth } from '../../health';

export const healthResolvers = {
  Query: {
    health: () => getHealth(),
  },
} satisfies Resolvers;
