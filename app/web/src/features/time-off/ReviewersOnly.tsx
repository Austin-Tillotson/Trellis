import { Outlet } from 'react-router';
import { isVisibleTo, REVIEWER_ROLES } from '../viewer/roles';
import { useViewer } from '../viewer/useViewer';
import { ViewerPending } from '../viewer/ViewerPending';
import { NotFoundPage } from '../../pages/NotFoundPage';

/**
 * Shows its child routes only to managers and admins, and the not-found page to everyone else,
 * as if the page didn't exist. The API checks every approval itself; this only keeps employees
 * away from a page with nothing for them. Until the viewer's role is known, a placeholder
 * shows, or an error with Retry. Its title is an `h2`, under the Time off header's `h1`.
 */
export function ReviewersOnly() {
  const viewerState = useViewer();
  const { viewer } = viewerState;
  if (!viewer) return <ViewerPending viewerState={viewerState} headingLevel={2} />;
  return isVisibleTo(REVIEWER_ROLES, viewer.role) ? <Outlet /> : <NotFoundPage />;
}
