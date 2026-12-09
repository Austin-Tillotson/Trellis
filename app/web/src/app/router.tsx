import { createBrowserRouter, type RouteObject } from 'react-router';
import { LoginPage } from '../features/auth/LoginPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { RedirectIfSignedIn, RequireAuth } from '../lib/auth/RequireAuth';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RootLayout } from './RootLayout';

/** The route table. Exported separately so tests can mount it in a memory router. */
export const routes: RouteObject[] = [
  // The login page has its own full-screen layout.
  { element: <RedirectIfSignedIn />, children: [{ path: 'login', element: <LoginPage /> }] },
  {
    element: <RootLayout />,
    children: [
      { element: <RequireAuth />, children: [{ index: true, element: <DashboardPage /> }] },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
