import { readFileSync } from 'node:fs';
import { ApolloServer } from '@apollo/server';
import { config } from '../config';
import type { GraphQLContext } from './context';
import { resolvers } from './resolvers';

// Read relative to this module. In the Lambda bundle (1.7) the file is copied next to the bundle.
export const typeDefs = readFileSync(new URL('./schema.graphql', import.meta.url), 'utf8');

/**
 * Creates the Apollo Server shared by every entry point (local Express server, Lambda, tests).
 *
 * The server is returned unstarted. The Express integration needs `await server.start()` before
 * use. The Lambda integration and `executeOperation` (used in tests) start it themselves.
 *
 * @returns A new, unstarted Apollo Server with the Trellis schema and resolvers.
 */
export function createApolloServer(): ApolloServer<GraphQLContext> {
  return new ApolloServer<GraphQLContext>({
    typeDefs,
    resolvers,
    // Stack traces help locally but would expose code paths to visitors in production.
    includeStacktraceInErrorResponses: config.NODE_ENV !== 'production',
  });
}
