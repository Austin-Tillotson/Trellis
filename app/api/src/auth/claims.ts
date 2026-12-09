// Who is making a GraphQL request. In AWS, API Gateway's JWT authorizer has already verified the
// access token and passes its claims along with the request; this module only reads them. Locally
// there's no API Gateway, so the Express server verifies the token itself (verify-token.ts) and
// produces the same `Claims`. This module imports nothing but types, so the GraphQL Lambda never
// bundles any token-verification code.
import type { APIGatewayProxyEventV2 } from 'aws-lambda';

/** The verified claims the API uses. `username` links to `employees.auth_username`. */
export type Claims = { username: string };

/** The part of an API Gateway event that carries the JWT authorizer's verified claims. */
type JwtAuthorizerContext = { authorizer?: { jwt?: { claims?: Record<string, unknown> } } };

/**
 * Reads the claims API Gateway's JWT authorizer verified for this request.
 *
 * @param event - The API Gateway HTTP API (payload 2.0) event.
 * @returns The claims, or `null` if the event has none (no authorizer on the route).
 */
export function claimsFromEvent(event: APIGatewayProxyEventV2): Claims | null {
  const { authorizer } = event.requestContext as JwtAuthorizerContext;
  const username = authorizer?.jwt?.claims?.username;
  return typeof username === 'string' ? { username } : null;
}
