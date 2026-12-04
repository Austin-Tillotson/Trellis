import { Outlet } from 'react-router';

/** Wraps every page. 1.12 puts the app shell (sidebar, top bar) here for signed-in pages. */
export function RootLayout() {
  return (
    <main>
      <Outlet />
    </main>
  );
}
