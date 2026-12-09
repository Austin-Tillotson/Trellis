import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { parseConfig } from '../config';
import { signLocalSession, verifyLocalAccessToken } from './local-jwt';
import { claimsFromHeader, createTokenVerifier } from './verify-token';

describe('claimsFromHeader', () => {
  it('verifies a Bearer token', async () => {
    const { accessToken } = await signLocalSession('demo-manager');
    expect(await claimsFromHeader(`Bearer ${accessToken}`, verifyLocalAccessToken)).toEqual({
      username: 'demo-manager',
    });
  });

  it('gives null for a missing, malformed or invalid token', async () => {
    const { accessToken } = await signLocalSession('demo-manager');
    const verify = verifyLocalAccessToken;
    expect(await claimsFromHeader(undefined, verify)).toBeNull();
    expect(await claimsFromHeader(accessToken, verify)).toBeNull(); // no "Bearer"
    expect(await claimsFromHeader(`Bearer ${accessToken}x`, verify)).toBeNull();
  });
});

describe('createTokenVerifier', () => {
  it('uses the local dev key in AUTH_MODE=local', async () => {
    const { accessToken } = await signLocalSession('demo-employee');
    expect(await createTokenVerifier(parseConfig({}))(accessToken)).toEqual({
      username: 'demo-employee',
    });
  });

  it('needs the pool and client IDs in AUTH_MODE=cognito', () => {
    expect(() => createTokenVerifier(parseConfig({ AUTH_MODE: 'cognito' }))).toThrow(
      'COGNITO_USER_POOL_ID must be set',
    );
  });
});

describe('verifyLocalAccessToken', () => {
  it('rejects a token for another client, as the Cognito authorizer would', async () => {
    const otherClient = await new SignJWT({
      token_use: 'access',
      client_id: 'some-other-client',
      username: 'demo-admin',
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('trellis-local')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('trellis-local-development-signing-key'));
    await expect(verifyLocalAccessToken(otherClient)).rejects.toThrow();
  });
});
