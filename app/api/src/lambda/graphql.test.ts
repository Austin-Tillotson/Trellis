import type { APIGatewayProxyEventV2, Context } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { handler } from './graphql';

/**
 * Minimal API Gateway HTTP API (payload v2) event. `username` adds the claims API Gateway's JWT
 * authorizer passes on after verifying a token.
 */
function httpEvent(
  method: string,
  path: string,
  body?: unknown,
  username?: string,
): APIGatewayProxyEventV2 {
  const authorizer = username
    ? { authorizer: { jwt: { claims: { username }, scopes: null } } }
    : {};
  return {
    version: '2.0',
    routeKey: `${method} ${path}`,
    rawPath: path,
    rawQueryString: '',
    headers: { 'content-type': 'application/json' },
    requestContext: {
      accountId: '123456789012',
      apiId: 'test',
      domainName: 'test.execute-api.local',
      domainPrefix: 'test',
      http: { method, path, protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: 'vitest' },
      requestId: 'req-1',
      routeKey: `${method} ${path}`,
      stage: '$default',
      time: '04/Dec/2026:00:00:00 +0000',
      timeEpoch: 0,
      ...authorizer,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    isBase64Encoded: false,
  };
}

const lambdaContext = {} as Context;

describe('GraphQL Lambda handler', () => {
  it('serves GET /api/health', async () => {
    const res = await handler(httpEvent('GET', '/api/health'), lambdaContext);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '')).toMatchObject({ status: 'ok' });
  });

  it('answers 401 to POST /api/graphql without verified claims', async () => {
    const res = await handler(
      httpEvent('POST', '/api/graphql', { query: '{ health { status } }' }),
      lambdaContext,
    );
    expect(res.statusCode).toBe(401);
    expect(res.body).toContain('UNAUTHENTICATED');
  });

  it.runIf(config.DATABASE_URL)('serves POST /api/graphql for a signed-in employee', async () => {
    const res = await handler(
      httpEvent('POST', '/api/graphql', { query: '{ me { displayName } } ' }, 'demo-employee'),
      lambdaContext,
    );
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '')).toEqual({ data: { me: { displayName: 'Sam Chen' } } });
  });
});
