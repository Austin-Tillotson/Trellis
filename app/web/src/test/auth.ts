// Session helpers for web tests.
import { type Session, saveSession } from '../lib/auth/session';

const ONE_HOUR_MS = 60 * 60 * 1000;

/** A session that is valid for the next hour. */
export function validSession(accessToken = 'token'): Session {
  return { accessToken, expiresAt: new Date(Date.now() + ONE_HOUR_MS).toISOString() };
}

/** Stores a valid session, as signing in does. */
export function signInForTest(accessToken = 'token'): Session {
  const session = validSession(accessToken);
  saveSession(session);
  return session;
}
