// Builds the Express app used for local development. Kept separate from local.ts so tests can
// exercise the routes without opening a port.
import type { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@as-integrations/express5';
import express from 'express';
import {
  handleDemoSignIn,
  parseJsonBody,
  type SignInAs,
  signInForMode,
} from '../auth/demo-sign-in';
import { buildContext, type GraphQLContext } from '../graphql/context';
import { getHealth } from '../health';

/**
 * Builds the Express app with the API's routes, without starting to listen.
 *
 * Routes:
 * - `GET /api/health`: JSON health check.
 * - `POST /api/auth/demo`: demo sign-in, `{ "role": "MANAGER" }` in, tokens out.
 * - `/api/graphql`: GraphQL endpoint. `POST` runs operations; `GET` in a browser opens Apollo
 *   Sandbox (outside production).
 *
 * @param apollo - An Apollo Server that has already been started (`await apollo.start()`);
 *   the GraphQL middleware throws otherwise.
 * @param signInAs - How demo sign-in works. Defaults to the configured `AUTH_MODE`; tests pass
 *   their own.
 * @returns The configured Express app. Call `.listen()` on it, or pass it to Supertest in tests.
 */
export function createApp(
  apollo: ApolloServer<GraphQLContext>,
  signInAs: SignInAs = signInForMode(),
): express.Express {
  const app = express();

  app.get('/api/health', async (_req, res) => {
    res.json(await getHealth());
  });

  // Read as text and parsed by the shared helper, not express.json(), so an invalid body gets the
  // same JSON 400 as from the Lambda instead of Express's HTML error page.
  app.post('/api/auth/demo', express.text({ type: () => true }), async (req, res) => {
    const text = typeof req.body === 'string' ? req.body : undefined;
    const { status, body } = await handleDemoSignIn(parseJsonBody(text), signInAs);
    res.status(status).set('Cache-Control', 'no-store').json(body);
  });

  app.use(
    '/api/graphql',
    express.json(),
    expressMiddleware(apollo, { context: () => buildContext() }),
  );

  return app;
}
