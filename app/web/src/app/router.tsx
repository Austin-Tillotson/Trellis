import { type ComponentType, lazy, Suspense } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { LoginPage } from '../features/auth/LoginPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { RedirectIfSignedIn, RequireAuth } from '../lib/auth/RequireAuth';
import { RequireRole } from '../lib/auth/RequireRole';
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

/**
 * A page loaded on first render, not when its route matches. A route's own `lazy()` runs while
 * the router matches the URL, before any element renders, so a guard above it can't stop the
 * download; this one runs only when the guard renders its outlet. Shows nothing while loading.
 */
function lazyPage(load: () => Promise<ComponentType>) {
  const Page = lazy(async () => ({ default: await load() }));
  return (
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  );
}

const ADMIN_EMPLOYEES_PAGE = lazyPage(
  async () => (await import('../features/admin/AdminEmployeesPage')).AdminEmployeesPage,
);
const ADMIN_EMPLOYEE_EDITOR = lazyPage(
  async () => (await import('../features/admin/EmployeeEditorPage')).EmployeeEditorPage,
);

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
          // The header and tabs stay mounted; each tab's view is loaded on its first visit, so
          // the dashboard's bundle carries neither and the directory's doesn't carry the chart.
          {
            path: 'employees',
            lazy: async () => ({
              Component: (await import('../features/employees/EmployeesLayout')).EmployeesLayout,
            }),
            children: [
              // Optional segments, so opening a profile or selecting a person doesn't remount the
              // view. The static "org" outranks ":employeeId", so /employees/org is never a
              // profile (and employee IDs are UUIDs, so none is called "org").
              {
                path: ':employeeId?',
                lazy: async () => ({
                  Component: (await import('../features/employees/DirectoryView')).DirectoryView,
                }),
              },
              {
                path: 'org/:employeeId?',
                lazy: async () => ({
                  Component: (await import('../features/employees/org/OrgChartView')).OrgChartView,
                }),
              },
            ],
          },
          // My time off, and Approvals for managers and admins (others get the not-found page).
          {
            path: 'time-off',
            lazy: async () => ({
              Component: (await import('../features/time-off/TimeOffLayout')).TimeOffLayout,
            }),
            children: [
              {
                index: true,
                lazy: async () => ({
                  Component: (await import('../features/time-off/MyTimeOffView')).MyTimeOffView,
                }),
              },
              {
                lazy: async () => ({
                  Component: (await import('../features/time-off/ReviewersOnly')).ReviewersOnly,
                }),
                children: [
                  {
                    path: 'approvals',
                    lazy: async () => ({
                      Component: (await import('../features/time-off/ApprovalsView')).ApprovalsView,
                    }),
                  },
                ],
              },
            ],
          },
          // The feed, and the open post beside it (or on its own on a phone). One optional
          // segment, so opening another post doesn't remount the page or its feed.
          {
            path: 'announcements/:announcementId?',
            lazy: async () => ({
              Component: (await import('../features/announcements/AnnouncementsPage'))
                .AnnouncementsPage,
            }),
          },
          // Admin (2.5): admins only. Anyone else gets the not-allowed page at the same URL. The
          // pages load from inside RequireRole (see lazyPage), so non-admins never download
          // their code, let alone send their queries.
          {
            path: 'admin',
            element: <RequireRole roles={['ADMIN']} />,
            children: [
              { path: 'employees', element: ADMIN_EMPLOYEES_PAGE },
              // Both editor routes share one page, which stays mounted from "Add employee" to
              // the page of the person just added (see EmployeeEditorPage).
              {
                element: ADMIN_EMPLOYEE_EDITOR,
                children: [{ path: 'employees/new' }, { path: 'employees/:employeeId' }],
              },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
