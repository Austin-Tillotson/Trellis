import { Outlet } from 'react-router';
import { isVisibleTo } from '../viewer/roles';
import { useViewer } from '../viewer/useViewer';
import { NotFoundPage } from '../../pages/NotFoundPage';
import { REVIEWER_ROLES } from './timeOffFormat';

/**
 * Shows its child routes only to managers and admins, and the not-found page to everyone else,
 * as if the page didn't exist. The API checks every approval itself; this only keeps employees
 * away from a page with nothing for them. Shows nothing while the viewer is loading.
 */
export function ReviewersOnly() {
  const { viewer } = useViewer();
  if (!viewer) return null;
  return isVisibleTo(REVIEWER_ROLES, viewer.role) ? <Outlet /> : <NotFoundPage />;
}
