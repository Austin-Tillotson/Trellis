import { createBrowserRouter, type RouteObject } from 'react-router';
import { LoginPage } from '../features/auth/LoginPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { RedirectIfSignedIn, RequireAuth } from '../lib/auth/RequireAuth';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RootLayout } from './RootLayout';

/**
 * Pages that exist only in development (`npm run dev`). `import.meta.env.DEV` is `false` in a
 * production build, so the build leaves these out entirely, imports included.
 */
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: 'dev/ui',
        lazy: async () => ({ Component: (await import('../features/dev/UiSandbox')).UiSandbox }),
      },
    ]
  : [];

/** The route table. Exported separately so tests can mount it in a memory router. */
export const routes: RouteObject[] = [
  // The login page has its own full-screen layout.
  { element: <RedirectIfSignedIn />, children: [{ path: 'login', element: <LoginPage /> }] },
  ...devRoutes,
  // Signed-in pages go inside RequireAuth; RootLayout adds the app shell around them.
  {
    element: <RootLayout />,
    children: [
      {
        element: <RequireAuth />,
        children: [
          { index: true, element: <DashboardPage /> },
          // One route with an optional segment, so opening a profile doesn't remount the page.
          // Loaded on first visit, so the dashboard's bundle doesn't carry it.
          {
            path: 'employees/:employeeId?',
            lazy: async () => ({
              Component: (await import('../features/employees/EmployeesPage')).EmployeesPage,
            }),
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
