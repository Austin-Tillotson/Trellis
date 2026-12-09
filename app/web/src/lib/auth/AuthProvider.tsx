import { type ReactNode, useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  clearSession,
  discardStaleSession,
  readSession,
  saveSession,
  subscribeToSession,
} from './session';
import { AuthContext, type AuthContextValue } from './useAuth';

/**
 * Makes the session available to the app through {@link useAuth}.
 *
 * The session lives in localStorage (see `session.ts`), so it survives refreshes and stays in step
 * across tabs. Anything that changes it, such as the Apollo error link signing out on a 401,
 * re-renders the app, and the route guards redirect as needed.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(subscribeToSession, readSession);

  useEffect(discardStaleSession, []);

  const value = useMemo<AuthContextValue>(
    () => ({ session, signIn: saveSession, signOut: clearSession }),
    [session],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}
