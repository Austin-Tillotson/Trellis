// Builds the Express app used for local development. Kept separate from local.ts so tests can
// exercise the routes without opening a port.
import type { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@as-integrations/express5';
import express from 'express';
import { buildContext, type GraphQLContext } from '../graphql/context';
import { getHealth } from '../health';

/**
 * Builds the Express app with the API's routes, without starting to listen.
 *
 * Routes:
 * - `GET /api/health`: JSON health check.
 * - `/api/graphql`: GraphQL endpoint. `POST` runs operations; `GET` in a browser opens Apollo
 *   Sandbox (outside production).
 *
 * @param apollo - An Apollo Server that has already been started (`await apollo.start()`);
 *   the GraphQL middleware throws otherwise.
 * @returns The configured Express app. Call `.listen()` on it, or pass it to Supertest in tests.
 */
export function createApp(apollo: ApolloServer<GraphQLContext>): express.Express {
  const app = express();

  app.get('/api/health', async (_req, res) => {
    res.json(await getHealth());
  });

  app.use(
    '/api/graphql',
    express.json(),
    expressMiddleware(apollo, { context: () => buildContext() }),
  );

  return app;
}
