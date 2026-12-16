// The Employees routes as the app nests them, without lazy loading, for tests that mount the
// directory in a memory router.
import type { RouteObject } from 'react-router';
import { DirectoryView } from '../features/employees/DirectoryView';
import { EmployeesLayout } from '../features/employees/EmployeesLayout';
import { OrgChartView } from '../features/employees/org/OrgChartView';

export const employeesRoutes: RouteObject[] = [
  {
    path: '/employees',
    element: <EmployeesLayout />,
    children: [
      { path: ':employeeId?', element: <DirectoryView /> },
      { path: 'org/:employeeId?', element: <OrgChartView /> },
    ],
  },
];
