// Combines each feature's resolvers into the single map Apollo Server needs.
// Add a feature by importing its resolvers and spreading them into the matching root type.
import type { Resolvers } from '../../generated/resolvers-types';
import { healthResolvers } from './health';

export const resolvers: Resolvers = {
  Query: {
    ...healthResolvers.Query,
  },
};
