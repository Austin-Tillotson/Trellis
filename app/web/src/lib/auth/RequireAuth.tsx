import { Navigate, Outlet } from 'react-router';
import { useAuth } from './useAuth';

/** Route guard for signed-in pages: without a session, redirects to `/login`. */
export function RequireAuth() {
  const { session } = useAuth();
  return session ? <Outlet /> : <Navigate to="/login" replace />;
}

/** Route guard for the login page: once signed in, redirects to `/`. */
export function RedirectIfSignedIn() {
  const { session } = useAuth();
  return session ? <Navigate to="/" replace /> : <Outlet />;
}
