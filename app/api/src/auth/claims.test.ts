import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { claimsFromEvent } from './claims';

/** An API Gateway event as the JWT authorizer passes it on. */
const eventWith = (claims?: Record<string, unknown>) =>
  ({
    requestContext: claims ? { authorizer: { jwt: { claims, scopes: null } } } : {},
  }) as unknown as APIGatewayProxyEventV2;

describe('claimsFromEvent', () => {
  it('reads the username API Gateway verified', () => {
    expect(claimsFromEvent(eventWith({ username: 'demo-admin' }))).toEqual({
      username: 'demo-admin',
    });
  });

  it('gives null when there are no claims or no username', () => {
    expect(claimsFromEvent(eventWith())).toBeNull();
    expect(claimsFromEvent(eventWith({ sub: 'abc' }))).toBeNull();
  });
});
