import { Outlet } from 'react-router';

/** Wraps every page except the login page. 1.12 puts the app shell (sidebar, top bar) here. */
export function RootLayout() {
  return (
    <main className="app-main">
      <Outlet />
    </main>
  );
}
