// Builds the Express app used for local development. Kept separate from local.ts so tests can
// exercise the routes without opening a port.
import type { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@as-integrations/express5';
import express, { type RequestHandler } from 'express';
import type { Claims } from '../auth/claims';
import { claimsFromHeader, createTokenVerifier, type VerifyToken } from '../auth/verify-token';
import {
  handleDemoSignIn,
  parseJsonBody,
  type SignInAs,
  signInForMode,
} from '../auth/demo-sign-in';
import { buildContext, type GraphQLContext } from '../graphql/context';
import { getHealth } from '../health';

/** What the routes in {@link createApp} use for sign-in. Each defaults to the configured mode. */
export type AppAuth = {
  /** How demo sign-in works. */
  readonly signInAs?: SignInAs;
  /** How GraphQL requests' tokens are checked. */
  readonly verifyToken?: VerifyToken;
};

/**
 * Rejects GraphQL requests without a valid access token with `401 { "message": "Unauthorized" }`,
 * the same answer API Gateway's JWT authorizer gives in AWS, and passes the claims on in
 * `res.locals.claims`.
 *
 * A `GET` with no query string is let through: that's the browser opening Apollo Sandbox, which
 * runs no operation. Sandbox's own requests then need an `Authorization` header (DEVELOPMENT.md).
 */
function requireSignIn(verify: VerifyToken): RequestHandler {
  return async (req, res, next) => {
    if (req.method === 'GET' && !req.originalUrl.includes('?')) return next();
    const claims = await claimsFromHeader(req.headers.authorization, verify);
    if (!claims) {
      res.status(401).json({ message: 'Unauthorized' });
      return;
    }
    (res.locals as { claims?: Claims }).claims = claims;
    next();
  };
}

/**
 * Builds the Express app with the API's routes, without starting to listen.
 *
 * Routes:
 * - `GET /api/health`: JSON health check.
 * - `POST /api/auth/demo`: demo sign-in, `{ "role": "MANAGER" }` in, tokens out.
 * - `/api/graphql`: GraphQL endpoint, signed-in only (`401` without a valid token). `POST` runs
 *   operations; `GET` in a browser opens Apollo Sandbox (outside production).
 *
 * @param apollo - An Apollo Server that has already been started (`await apollo.start()`);
 *   the GraphQL middleware throws otherwise.
 * @param auth - How sign-in and token checks work. Both default to the configured `AUTH_MODE`;
 *   tests pass their own.
 * @returns The configured Express app. Call `.listen()` on it, or pass it to Supertest in tests.
 */
export function createApp(
  apollo: ApolloServer<GraphQLContext>,
  { signInAs = signInForMode(), verifyToken = createTokenVerifier() }: AppAuth = {},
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
    requireSignIn(verifyToken),
    express.json(),
    expressMiddleware(apollo, {
      context: ({ res }) => buildContext((res.locals as { claims?: Claims }).claims ?? null),
    }),
  );

  return app;
}
