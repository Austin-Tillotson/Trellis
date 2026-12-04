// Lambda entry point behind API Gateway (HTTP API, payload v2). Serves the same routes as the local
// Express server: GET /api/health and POST /api/graphql.
import { handlers, startServerAndCreateLambdaHandler } from '@as-integrations/aws-lambda';
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda';
import { buildContext } from '../graphql/context';
import { createApolloServer } from '../graphql/server';
import { getHealth } from '../health';

// Created once per cold start and reused by every invocation of this Lambda instance.
const graphqlHandler = startServerAndCreateLambdaHandler(
  createApolloServer(),
  handlers.createAPIGatewayProxyEventV2RequestHandler(),
  { context: () => buildContext() },
);

/**
 * Lambda entry point for API Gateway HTTP API (payload format 2.0) requests.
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
