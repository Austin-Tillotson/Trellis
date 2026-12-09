// AUTH_MODE=local: the local server signs its own tokens, so sign-in works offline with no AWS.
// The tokens mimic the Cognito claims the API relies on (`username`, `token_use`), so the rest of
// the code doesn't care which mode issued them.
import { jwtVerify, SignJWT } from 'jose';
import type { DemoSession } from './types';

// A fixed key is fine here: config refuses AUTH_MODE=local in production, so these tokens are only
// ever accepted by a server on a developer's machine.
const DEV_KEY = new TextEncoder().encode('trellis-local-development-signing-key');
const ISSUER = 'trellis-local';
const CLIENT_ID = 'trellis-local';
/** Same lifetime as Cognito's access tokens. */
const LIFETIME_SECONDS = 8 * 60 * 60;

/**
 * Signs an access token for a demo user, as Cognito would.
 *
 * @param username - The demo username, e.g. `demo-manager`.
 * @param now - Current time in milliseconds; tests pass a fixed one.
 * @returns The session the sign-in endpoint returns.
 */
export async function signLocalSession(
  username: string,
  now: number = Date.now(),
): Promise<DemoSession> {
  const issuedAt = Math.floor(now / 1000);
  const expiresAt = issuedAt + LIFETIME_SECONDS;
  const accessToken = await new SignJWT({ token_use: 'access', client_id: CLIENT_ID, username })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setSubject(username)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(DEV_KEY);
  return { accessToken, expiresAt: new Date(expiresAt * 1000).toISOString() };
}

/**
 * Verifies an access token from {@link signLocalSession} and returns its username.
 * Used by the local server in `AUTH_MODE=local`. Checks what API Gateway's JWT authorizer checks
 * in AWS: signature, issuer, expiry, and that the token was issued for our client.
 *
 * @param token - The bearer token.
 * @throws If the signature, issuer, expiry or client is wrong, or it isn't an access token.
 */
export async function verifyLocalAccessToken(token: string): Promise<{ username: string }> {
  const { payload } = await jwtVerify(token, DEV_KEY, { issuer: ISSUER, algorithms: ['HS256'] });
  if (
    payload.token_use !== 'access' ||
    payload.client_id !== CLIENT_ID ||
    typeof payload.username !== 'string'
  ) {
    throw new Error('Not a local access token');
  }
  return { username: payload.username };
}
