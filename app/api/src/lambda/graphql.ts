// Lambda entry point behind API Gateway (HTTP API, payload v2). Serves the same routes as the local
// Express server: GET /api/health and POST /api/graphql.
import { handlers, startServerAndCreateLambdaHandler } from '@as-integrations/aws-lambda';
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda';
import { claimsFromEvent } from '../auth/claims';
import { initDb } from '../db/client';
import { buildContext } from '../graphql/context';
import { createApolloServer } from '../graphql/server';
import { getHealth } from '../health';

// Created once per cold start and reused by every invocation of this Lambda instance. API
// Gateway's JWT authorizer has already rejected requests without a valid token, so the claims
// are there; buildContext still refuses a request without them.
const graphqlHandler = startServerAndCreateLambdaHandler(
  createApolloServer(),
  handlers.createAPIGatewayProxyEventV2RequestHandler(),
  { context: ({ event }) => buildContext(claimsFromEvent(event)) },
);

/**
 * Lambda entry point for API Gateway HTTP API (payload format 2.0) requests.
 *
 * The database URL is loaded from SSM first (once per cold start). If that fails, the request still
 * goes ahead: the health check reports `db: 'error'` and GraphQL queries that need the database
 * return an error, so a database problem never takes down the whole API.
 *
 * `GET /api/health` is answered directly with the JSON health check. Every other request is
 * passed to Apollo Server as a GraphQL request.
 *
 * @param event - The API Gateway request event.
 * @param context - The Lambda invocation context, passed through to Apollo.
 * @returns The HTTP response for API Gateway to send back.
 * @throws Error if the Apollo integration returns no response (not expected in practice).
 */
export async function handler(
  event: APIGatewayProxyEventV2,
  context: Context,
): Promise<APIGatewayProxyStructuredResultV2> {
  await initDb().catch((err: unknown) => {
    console.error('Database setup failed:', err instanceof Error ? err.message : err);
  });

  if (event.requestContext.http.method === 'GET' && event.rawPath === '/api/health') {
    return {
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(await getHealth()),
    };
  }

  const result = await graphqlHandler(event, context, () => undefined);
  if (!result) {
    throw new Error('GraphQL handler returned no response');
  }
  return result;
}
