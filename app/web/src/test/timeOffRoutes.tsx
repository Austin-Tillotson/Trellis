// The Time off routes as the app nests them, without lazy loading, for tests that mount the page
// in a memory router.
import type { RouteObject } from 'react-router';
import { ApprovalsView } from '../features/time-off/ApprovalsView';
import { MyTimeOffView } from '../features/time-off/MyTimeOffView';
import { ReviewersOnly } from '../features/time-off/ReviewersOnly';
import { TimeOffLayout } from '../features/time-off/TimeOffLayout';

export const timeOffRoutes: RouteObject[] = [
  {
    path: '/time-off',
    element: <TimeOffLayout />,
    children: [
      { index: true, element: <MyTimeOffView /> },
      { element: <ReviewersOnly />, children: [{ path: 'approvals', element: <ApprovalsView /> }] },
    ],
  },
];
