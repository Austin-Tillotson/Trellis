import { Outlet } from 'react-router';
import { AppShell } from '../components/shell/AppShell';
import { useAuth } from '../lib/auth/useAuth';

/**
 * Wraps every page except the login page. Signed in, that's the app shell (sidebar, top bar and
 * the signed-in person). Signed out, only the 404 page is reachable here (everything else
 * redirects to /login), so it gets a plain page instead.
 */
export function RootLayout() {
  const { session } = useAuth();
  if (session) return <AppShell />;
  return (
    <main className="app-main">
      <Outlet />
    </main>
  );
}
