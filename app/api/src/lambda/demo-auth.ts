// Lambda behind POST /api/auth/demo. Only signs visitors in as demo users: it may call Cognito and
// read the demo-password parameter, and has no database access.
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { handleDemoSignIn, parseJsonBody, signInForMode } from '../auth/demo-sign-in';

// Created once per cold start; the password it loads is cached with it.
const signInAs = signInForMode();

/** The request body as text. API Gateway may base64-encode it. */
function bodyText(event: APIGatewayProxyEventV2): string | undefined {
  if (!event.body || !event.isBase64Encoded) return event.body;
  return Buffer.from(event.body, 'base64').toString('utf8');
}

/**
 * Signs the visitor in as the demo user for the requested role and returns its tokens.
 *
 * @param event - API Gateway HTTP API (payload 2.0) request, body `{ "role": "MANAGER" }`.
 * @returns `200` with `{ accessToken, expiresAt }`, `400` for a bad role, or `502` if
 *   Cognito sign-in fails. Never cached.
 */
export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const { status, body } = await handleDemoSignIn(parseJsonBody(bodyText(event)), signInAs);
  return {
    statusCode: status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    body: JSON.stringify(body),
  };
}
