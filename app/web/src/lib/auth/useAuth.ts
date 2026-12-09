import { createContext, useContext } from 'react';
import type { Session } from './session';

export type AuthContextValue = {
  /** The current session, or `null` when signed out. */
  session: Session | null;
  /** Stores a session returned by the sign-in endpoint. */
  signIn: (session: Session) => void;
  /** Forgets the session. */
  signOut: () => void;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * The signed-in session and the sign-in/sign-out actions.
 *
 * @throws If used outside `<AuthProvider>`.
 */
export function useAuth(): AuthContextValue {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>');
  return auth;
}
