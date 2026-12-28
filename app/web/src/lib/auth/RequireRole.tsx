import type { ReactNode } from 'react';
import { Outlet } from 'react-router';
import { isVisibleTo } from '../../features/viewer/roles';
import { ViewerPending } from '../../features/viewer/ViewerPending';
import { useViewer } from '../../features/viewer/useViewer';
import type { Role } from '../../gql/graphql';
import { NotAllowedPage } from '../../pages/NotAllowedPage';

type RequireRoleProps = {
  /** The roles that may see the page. */
  roles: readonly Role[];
  /** What to show them; without it, the child routes. */
  children?: ReactNode;
};

/**
 * Route guard by role: the page for `roles`, the not-allowed page for everyone else, at the same
 * URL. The page isn't mounted until the viewer's role is known, so a page for admins (and its
 * queries) never runs for anyone else; meanwhile a placeholder shows, or an error with Retry. The
 * API checks the role itself; this only keeps people away from pages that would refuse them.
 */
export function RequireRole({ roles, children }: RequireRoleProps) {
  const viewerState = useViewer();
  const { viewer } = viewerState;
  if (!viewer) return <ViewerPending viewerState={viewerState} />;
  if (!isVisibleTo(roles, viewer.role)) return <NotAllowedPage />;
  return children ?? <Outlet />;
}
