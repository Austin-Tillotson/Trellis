import { useState } from 'react';
import type { Role } from '../../gql/graphql';
import { type Session, toSession } from './session';
import { useAuth } from './useAuth';

/**
 * Asks the API to sign in as the demo user for `role`.
 *
 * @throws If the request fails, the API answers with an error status, or the response isn't a
 *   valid session.
 */
async function requestDemoSession(role: Role): Promise<Session> {
  const res = await fetch('/api/auth/demo', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) throw new Error(`Demo sign-in failed with status ${res.status}`);
  const session = toSession(await res.json());
  if (!session) throw new Error('Demo sign-in returned an invalid session');
  return session;
}

export type DemoSignIn = {
  /** Signs in as the demo user for `role`. Ignored while another sign-in is in progress. */
  signInAs: (role: Role) => void;
  /** The role being signed in, while the request is in flight. */
  pendingRole: Role | null;
  /** The role whose sign-in last failed, so the page can offer to try it again. */
  failedRole: Role | null;
};

/**
 * Demo sign-in for the login page. On success the session is stored, and the login route's guard
 * moves the visitor to `/`.
 */
export function useDemoSignIn(): DemoSignIn {
  const { signIn } = useAuth();
  const [pendingRole, setPendingRole] = useState<Role | null>(null);
  const [failedRole, setFailedRole] = useState<Role | null>(null);

  function signInAs(role: Role) {
    if (pendingRole) return;
    setPendingRole(role);
    setFailedRole(null);
    void requestDemoSession(role)
      .then(signIn)
      .catch(() => setFailedRole(role))
      .finally(() => setPendingRole(null));
  }

  return { signInAs, pendingRole, failedRole };
}
